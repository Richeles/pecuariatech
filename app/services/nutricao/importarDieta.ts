import type { SupabaseClient } from "@supabase/supabase-js";
import { dataPlanilha, dosePlanilha } from "@/app/lib/importacao-operacional";
import { idRegistroImportado, LinhaPlanilhaInvalida, linhasPlanilha, lotesDeBusca, textoDaPlanilha } from "@/app/services/importacao/registroPlanilha";

const UNIDADES = ["kg", "g", "dose", "saco", "l", "ml"];

function resolverReferencia(registros: { id: string; nome: string }[], nome: string, campo: string) {
  const matches = registros.filter(registro => registro.nome === nome);
  if (matches.length !== 1) throw new LinhaPlanilhaInvalida(`${campo} informado não encontrado ou ambíguo.`);
  return matches[0].id;
}

export async function importarDieta(db: SupabaseClient, userId: string, input: unknown) {
  const linhas = linhasPlanilha(input).map((row, index) => {
    try {
      const item = textoDaPlanilha(row.item, 240);
      const brinco = textoDaPlanilha(row.brinco, 160);
      const piquete = textoDaPlanilha(row.piquete, 240);
      const dose = dosePlanilha(row.dose_dia);
      const unidade = textoDaPlanilha(row.unidade_dose, 10).toLowerCase();
      const inicio = dataPlanilha(row.data_inicio);
      const fim = row.data_fim ? dataPlanilha(row.data_fim) : inicio;
      const observacao = textoDaPlanilha(row.observacao, 1000) || null;
      if (!item || Boolean(brinco) === Boolean(piquete)) {
        throw new LinhaPlanilhaInvalida("Informe um item e exatamente um alvo: brinco ou piquete.");
      }
      if (dose === null || !UNIDADES.includes(unidade)) {
        throw new LinhaPlanilhaInvalida("Informe uma dose positiva e unidade kg, g, dose, saco, l ou ml.");
      }
      if (!inicio || !fim || fim < inicio) throw new LinhaPlanilhaInvalida("Vigência inválida.");
      return { item, brinco, piquete, dose, unidade, inicio, fim, observacao };
    } catch (error) {
      if (error instanceof LinhaPlanilhaInvalida) throw new LinhaPlanilhaInvalida(`Registro ${index + 1}: ${error.message}`);
      throw error;
    }
  });

  const nomesItens = [...new Set(linhas.map(row => row.item))];
  const brincos = [...new Set(linhas.map(row => row.brinco).filter(Boolean))];
  const nomesPiquetes = [...new Set(linhas.map(row => row.piquete).filter(Boolean))];
  const [gruposItens, gruposAnimais, gruposPiquetes] = await Promise.all([
    Promise.all(lotesDeBusca(nomesItens).map(grupo =>
      db.from("nutricao_itens").select("id,nome").eq("owner_id", userId).eq("ativo", true).in("nome", grupo),
    )),
    Promise.all(lotesDeBusca(brincos).map(grupo =>
      db.from("animais").select("id,brinco").eq("user_id", userId).in("brinco", grupo),
    )),
    Promise.all(lotesDeBusca(nomesPiquetes).map(grupo =>
      db.from("piquetes").select("id,nome,pastagem_id").eq("user_id", userId).in("nome", grupo),
    )),
  ]);
  if ([...gruposItens, ...gruposAnimais, ...gruposPiquetes].some(grupo => grupo.error)) {
    throw new Error("referencias_dieta_indisponiveis");
  }

  const itens = gruposItens.flatMap(grupo => grupo.data ?? []);
  const animais = gruposAnimais.flatMap(grupo => grupo.data ?? []);
  const piquetes = gruposPiquetes.flatMap(grupo => grupo.data ?? []);
  const pastagemIds = [...new Set(piquetes.map(row => row.pastagem_id).filter(Boolean))];
  const gruposPastagens = await Promise.all(lotesDeBusca(pastagemIds).map(grupo =>
    db.from("pastagem").select("id").eq("user_id", userId).in("id", grupo),
  ));
  if (gruposPastagens.some(grupo => grupo.error)) throw new Error("referencias_pastagem_indisponiveis");

  const animaisPorNome = animais.map(row => ({ id: row.id, nome: row.brinco }));
  const pastagensValidas = new Set(gruposPastagens.flatMap(grupo => grupo.data ?? []).map(row => row.id));
  const piquetesValidos = piquetes.filter(row => !row.pastagem_id || pastagensValidas.has(row.pastagem_id));

  const payload = linhas.map((row, index) => {
    try {
      const item = resolverReferencia(itens, row.item, "Item");
      const animal = row.brinco ? resolverReferencia(animaisPorNome, row.brinco, "Brinco") : null;
      const piquete = row.piquete ? resolverReferencia(piquetesValidos, row.piquete, "Piquete") : null;
      return {
        id: idRegistroImportado("dieta", userId, [item, animal, piquete, row.dose, row.unidade, row.inicio, row.fim]),
        owner_id: userId,
        item_id: item,
        animal_id: animal,
        piquete_id: piquete,
        dose_dia: row.dose,
        unidade_dose: row.unidade,
        data_inicio: row.inicio,
        data_fim: row.fim,
        observacao: row.observacao,
        ativo: true,
      };
    } catch (error) {
      if (error instanceof LinhaPlanilhaInvalida) throw new LinhaPlanilhaInvalida(`Registro ${index + 1}: ${error.message}`);
      throw error;
    }
  });

  const registros = [...new Map(payload.map(row => [row.id, row])).values()];
  const { data, error } = await db.from("nutricao_aplicacoes")
    .upsert(registros, { onConflict: "id", ignoreDuplicates: true }).select("id");
  if (error) throw new Error("persistencia_dieta_indisponivel");
  return { inseridos: data.length, reutilizados: linhas.length - data.length };
}
