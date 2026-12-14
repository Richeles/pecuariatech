import type { SupabaseClient } from "@supabase/supabase-js";
import { serieGmd } from "@/app/services/engorda/serieGmd";
import { LinhaPlanilhaInvalida, lotesDeBusca } from "@/app/services/importacao/registroPlanilha";

const LIMITE_ASSOCIACOES = 300;
const LIMITE_REGISTROS = 1000;

function conferirResultados<T>(resultados: { data: T[] | null; error: unknown; count: number | null }[]): T[] {
  if (resultados.some(resultado => resultado.error || resultado.count === null)) {
    throw new Error("historico_indisponivel");
  }
  const total = resultados.reduce((soma, resultado) => soma + (resultado.count ?? 0), 0);
  const registros = resultados.flatMap(resultado => resultado.data ?? []);
  if (total > LIMITE_REGISTROS || total !== registros.length) {
    throw new LinhaPlanilhaInvalida("Reduza o período para consultar todos os registros do lote.");
  }
  return registros;
}

const formatoLocal = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function dataPesagem(instante: string): string {
  const partes = Object.fromEntries(formatoLocal.formatToParts(new Date(`${instante}Z`)).map(parte => [parte.type, parte.value]));
  return `${partes.year}-${partes.month}-${partes.day}`;
}

export async function acompanharDietaLote(db: SupabaseClient, userId: string, loteId: string, inicio: string, fim: string) {
  const lote = await db.from("engorda").select("id").eq("user_id", userId).eq("id", loteId).maybeSingle();
  if (lote.error) throw new Error("lote_indisponivel");
  if (!lote.data) return null;

  const associacoes = await db.from("engorda_animais")
    .select("animal_id,data_entrada,data_saida,peso_entrada_kg,peso_saida_kg", { count: "exact" })
    .eq("user_id", userId).eq("engorda_id", loteId)
    .lte("data_entrada", fim).or(`data_saida.is.null,data_saida.gte.${inicio}`)
    .limit(LIMITE_ASSOCIACOES);
  if (associacoes.error || associacoes.count === null) throw new Error("associacoes_indisponiveis");
  if (associacoes.count > (associacoes.data ?? []).length) {
    throw new LinhaPlanilhaInvalida("Reduza o período para consultar todas as associações do lote.");
  }

  const historico = associacoes.data ?? [];
  const animalIds = [...new Set(historico.map(row => row.animal_id))];

  const gruposAnimais = lotesDeBusca(animalIds);
  const [telemetria, localizacoes] = await Promise.all([
    Promise.all(gruposAnimais.map(grupo => db.from("animal_dados")
      .select("animal_id,leitura_em,valor_numero", { count: "exact" })
      .in("animal_id", grupo)
      .eq("tipo", "peso").eq("unidade", "kg").eq("qualidade_dado", 1)
      .gt("valor_numero", 0)
      .gte("leitura_em", `${inicio}T00:00:00`).lt("leitura_em", new Date(Date.parse(fim) + 2 * 86_400_000).toISOString().slice(0, -1))
      .order("leitura_em").order("id").limit(LIMITE_REGISTROS))),
    Promise.all(gruposAnimais.map(grupo => db.from("animal_piquete_historico")
      .select("animal_id,piquete_id,data_entrada,data_saida", { count: "exact" })
      .eq("user_id", userId).in("animal_id", grupo)
      .lte("data_entrada", fim).or(`data_saida.is.null,data_saida.gt.${inicio}`)
      .limit(LIMITE_REGISTROS))),
  ]);

  const pesos = conferirResultados(telemetria);
  const locais = conferirResultados(localizacoes);
  const pesagens = pesos.flatMap(row => {
    const peso = Number(row.valor_numero);
    return row.leitura_em && Number.isFinite(Date.parse(`${row.leitura_em}Z`)) && peso > 0 && Number.isFinite(peso)
      ? [{ animal_id: row.animal_id, data: dataPesagem(row.leitura_em), peso_kg: peso }]
      : [];
  });
  const serie = serieGmd(historico, pesagens, inicio, fim);
  if (!animalIds.length) {
    return { ...serie, animais_vinculados: 0, dias: serie.dias.map(dia => ({ ...dia, aplicacoes_planejadas: 0 })) };
  }

  const gruposPiquetes = lotesDeBusca([...new Set(locais.map(row => row.piquete_id))]);
  const buscarAplicacoes = (campo: "animal_id" | "piquete_id", grupo: string[]) =>
    db.from("nutricao_aplicacoes")
      .select("animal_id,piquete_id,data_inicio,data_fim", { count: "exact" })
      .eq("owner_id", userId).eq("ativo", true).in(campo, grupo)
      .lte("data_inicio", fim).or(`data_fim.is.null,data_fim.gte.${inicio}`)
      .limit(LIMITE_REGISTROS);
  const aplicacoes = conferirResultados(await Promise.all([
    ...gruposAnimais.map(grupo => buscarAplicacoes("animal_id", grupo)),
    ...gruposPiquetes.map(grupo => buscarAplicacoes("piquete_id", grupo)),
  ]));

  return {
    ...serie,
    animais_vinculados: animalIds.length,
    dias: serie.dias.map(dia => {
      const animais = new Set(historico.filter(row =>
        row.data_entrada <= dia.data && (!row.data_saida || row.data_saida > dia.data),
      ).map(row => row.animal_id));
      const piquetes = new Set(locais.filter(row => animais.has(row.animal_id) &&
        row.data_entrada <= dia.data && (!row.data_saida || row.data_saida > dia.data),
      ).map(row => row.piquete_id));

      return {
        ...dia,
        aplicacoes_planejadas: aplicacoes.filter(row =>
          row.data_inicio <= dia.data && (!row.data_fim || row.data_fim >= dia.data) &&
          (animais.has(row.animal_id) || piquetes.has(row.piquete_id)),
        ).length,
      };
    }),
  };
}
