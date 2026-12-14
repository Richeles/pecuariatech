import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { gmdFromAssociation, numericOrNull } from "./gmdFromAssociation";

const LIMITE_ASSOCIACOES = 500;

type EvidenciaGmd =
  | { status: "disponivel"; kg_dia: number; pesagens_validas: number }
  | { status: "sem_pesagens_validas" | "limite_consulta" | "indisponivel" };

export type ResultadoFinanceiroLote = {
  receitas_rs: string | null;
  custos_despesas_rs: string | null;
  resultado_rs: string | null;
  margem_pct: string | null;
};

type LancamentoClassificado = { tipo: "receita" | "despesa"; valor: string };

export type EvidenciaFinanceira =
  | { status: "sem_beneficio" | "indisponivel" }
  | { status: "sem_eventos" | "classificacao_pendente" | "limite_consulta"; eventos_vinculados: number }
  | {
      status: "disponivel" | "calculo_indisponivel";
      eventos_vinculados: number;
      eventos_excluidos: number;
      periodo: { inicio: string; fim: string };
      resumo: ResultadoFinanceiroLote | null;
    };

export type ContextoNuraLote = {
  engorda_id: string;
  gmd_medido: EvidenciaGmd;
  custo_alimentar_dia_informado: number | null;
  financeiro: EvidenciaFinanceira;
};

const LIMITE_EVENTOS = 500;
const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;
const VALOR_OPERACIONAL = /^\d{1,12}(?:\.\d{1,2})?$/;

async function consultarGmd(db: SupabaseClient, userId: string, loteId: string): Promise<EvidenciaGmd> {
  const { data, count, error } = await db.from("engorda_animais")
    .select("data_entrada,data_saida,peso_entrada_kg,peso_saida_kg", { count: "exact" })
    .eq("user_id", userId)
    .eq("engorda_id", loteId)
    .not("data_saida", "is", null)
    .gt("peso_entrada_kg", 0)
    .gt("peso_saida_kg", 0)
    .order("id")
    .limit(LIMITE_ASSOCIACOES);

  if (error || count === null || !data) return { status: "indisponivel" };
  if (count > data.length) return { status: "limite_consulta" };

  let somaGmd = 0;
  let pesagensValidas = 0;
  for (const associacao of data) {
    const gmd = gmdFromAssociation(associacao);
    if (gmd === null) continue;
    somaGmd += gmd;
    pesagensValidas += 1;
  }

  return pesagensValidas
    ? { status: "disponivel", kg_dia: somaGmd / pesagensValidas, pesagens_validas: pesagensValidas }
    : { status: "sem_pesagens_validas" };
}

async function consultarFinanceiro(
  supabase: SupabaseClient,
  userId: string,
  loteId: string,
  temBeneficio: boolean,
): Promise<{ evidencia: EvidenciaFinanceira; lancamentos: LancamentoClassificado[] }> {
  if (!temBeneficio) return { evidencia: { status: "sem_beneficio" }, lancamentos: [] };

  const { data, count, error } = await supabase.from("eventos_financeiros")
    .select("valor_texto:valor::text,data_evento,conta:plano_contas_biofinanceiro!fk_evento_conta(tipo)", { count: "exact" })
    .eq("user_id", userId)
    .eq("lote_id", loteId)
    .order("data_evento", { ascending: true })
    .order("id")
    .limit(LIMITE_EVENTOS);

  if (error || count === null || !data) return { evidencia: { status: "indisponivel" }, lancamentos: [] };
  if (count === 0) return { evidencia: { status: "sem_eventos", eventos_vinculados: 0 }, lancamentos: [] };
  if (count !== data.length) {
    return { evidencia: { status: "limite_consulta", eventos_vinculados: count }, lancamentos: [] };
  }

  const lancamentos: LancamentoClassificado[] = [];
  let periodoInicio: string | null = null;
  let periodoFim: string | null = null;
  let excluidos = 0;

  for (const evento of data) {
    const conta = Array.isArray(evento.conta) ? evento.conta[0] : evento.conta;
    const tipo = conta?.tipo;
    if (tipo === "investimento" || tipo === "ajuste") {
      excluidos += 1;
      continue;
    }
    if (
      (tipo !== "receita" && tipo !== "custo" && tipo !== "despesa") ||
      typeof evento.valor_texto !== "string" || !VALOR_OPERACIONAL.test(evento.valor_texto) ||
      Number(evento.valor_texto) <= 0 || !DATA_ISO.test(evento.data_evento ?? "")
    ) {
      return { evidencia: { status: "classificacao_pendente", eventos_vinculados: count }, lancamentos: [] };
    }

    lancamentos.push({ tipo: tipo === "receita" ? "receita" : "despesa", valor: evento.valor_texto });
    periodoInicio ??= evento.data_evento;
    periodoFim = evento.data_evento;
  }

  if (!periodoInicio || !periodoFim) {
    return { evidencia: { status: "classificacao_pendente", eventos_vinculados: count }, lancamentos: [] };
  }

  return {
    evidencia: {
      status: "calculo_indisponivel",
      eventos_vinculados: count,
      eventos_excluidos: excluidos,
      periodo: { inicio: periodoInicio, fim: periodoFim },
      resumo: null,
    },
    lancamentos,
  };
}

export async function getContextoNuraLote(
  supabase: SupabaseClient,
  userId: string,
  loteId: string,
  temFinanceiro: boolean,
): Promise<{ contexto: ContextoNuraLote; lancamentos: LancamentoClassificado[] } | "lote_inexistente" | "indisponivel"> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) return "indisponivel";

  // As tabelas da Engorda usam o cliente administrativo com escopo de titular.
  const db = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  const { data: lote, error } = await db.from("engorda")
    .select("id,custo_alimentar_dia")
    .eq("user_id", userId)
    .eq("id", loteId)
    .maybeSingle();

  if (error) return "indisponivel";
  if (!lote) return "lote_inexistente";

  const [gmd, financeiro] = await Promise.all([
    consultarGmd(db, userId, lote.id),
    consultarFinanceiro(supabase, userId, lote.id, temFinanceiro),
  ]);

  return {
    contexto: {
      engorda_id: lote.id,
      gmd_medido: gmd,
      custo_alimentar_dia_informado: numericOrNull(lote.custo_alimentar_dia),
      financeiro: financeiro.evidencia,
    },
    lancamentos: financeiro.lancamentos,
  };
}
