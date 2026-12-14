import type { SupabaseClient } from "@supabase/supabase-js";
import { cabecalhoPlanilha, dataPlanilha } from "@/app/lib/importacao-operacional";
import { idRegistroImportado, LinhaPlanilhaInvalida, linhasPlanilha, lotesDeBusca, textoDaPlanilha } from "@/app/services/importacao/registroPlanilha";

const OCORRENCIAS = ["vermifugacao", "exame", "tratamento", "mortalidade"];

export async function importarHistoricoSanitario(
  db: SupabaseClient,
  userId: string,
  hoje: string,
  vacinacao: boolean,
  input: unknown,
) {
  const linhas = linhasPlanilha(input).map((row, index) => {
    try {
      const brinco = textoDaPlanilha(row.brinco, 160);
      const data = dataPlanilha(vacinacao ? row.data_aplicacao : row.data_evento);
      const descricao = textoDaPlanilha(row.descricao, 500);
      if (!brinco || !data || data > hoje) throw new LinhaPlanilhaInvalida("Informe o brinco e uma data válida já ocorrida.");
      if (vacinacao) {
        const imunogeno = textoDaPlanilha(row.imunogeno, 180);
        const proximaDose = row.proxima_dose ? dataPlanilha(row.proxima_dose) : null;
        if (!imunogeno) throw new LinhaPlanilhaInvalida("Informe a vacina ou imunógeno aplicado.");
        if (row.proxima_dose && (!proximaDose || proximaDose < data)) {
          throw new LinhaPlanilhaInvalida("Data da próxima dose inválida.");
        }
        return {
          brinco,
          registro: {
            tipo: "vacina",
            descricao: descricao || `Aplicação de ${imunogeno}`,
            data_aplicacao: data,
            imunogeno,
            lote_imunogeno: textoDaPlanilha(row.lote_imunogeno, 120) || null,
            responsavel_tecnico: textoDaPlanilha(row.responsavel_tecnico, 180) || null,
            proxima_dose: proximaDose,
          },
        };
      }

      const tipo = cabecalhoPlanilha(row.tipo);
      if (!descricao || !OCORRENCIAS.includes(tipo)) {
        throw new LinhaPlanilhaInvalida("Informe a descrição e um tipo válido: vermifugação, exame, tratamento ou mortalidade.");
      }
      return { brinco, registro: { tipo, descricao, data_evento: data } };
    } catch (error) {
      if (error instanceof LinhaPlanilhaInvalida) throw new LinhaPlanilhaInvalida(`Registro ${index + 1}: ${error.message}`);
      throw error;
    }
  });

  const brincos = [...new Set(linhas.map(row => row.brinco))];
  const gruposAnimais = await Promise.all(lotesDeBusca(brincos).map(grupo =>
    db.from("animais").select("id,brinco").eq("user_id", userId).in("brinco", grupo),
  ));
  if (gruposAnimais.some(grupo => grupo.error)) throw new Error("referencias_animais_indisponiveis");
  const animais = gruposAnimais.flatMap(grupo => grupo.data ?? []);

  const tabela = vacinacao ? "animal_tratamentos" : "eventos_sanitarios";
  const payload = linhas.map(({ brinco, registro }, index) => {
    const matches = animais.filter(animal => animal.brinco === brinco);
    if (matches.length !== 1) {
      throw new LinhaPlanilhaInvalida(`Registro ${index + 1}: brinco não encontrado ou ambíguo na fazenda.`);
    }
    const animal = matches[0].id;
    return {
      ...registro,
      id: idRegistroImportado(tabela, userId, [animal, registro]),
      animal_id: animal,
    };
  });

  const registros = [...new Map(payload.map(row => [row.id, row])).values()];
  const { data, error } = await db.from(tabela)
    .upsert(registros, { onConflict: "id", ignoreDuplicates: true }).select("id");
  if (error) throw new Error("persistencia_sanitaria_indisponivel");
  return { inseridos: data.length, reutilizados: linhas.length - data.length };
}
