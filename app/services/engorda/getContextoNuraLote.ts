import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { gmdFromAssociation, numericOrNull } from "./gmdFromAssociation";

const LIMITE_ASSOCIACOES = 500;

type EvidenciaGmd =
  | { status: "disponivel"; kg_dia: number; pesagens_validas: number }
  | { status: "sem_pesagens_validas" | "limite_consulta" | "indisponivel" };

type EvidenciaFinanceira =
  | { status: "sem_beneficio" | "indisponivel" }
  | { status: "sem_eventos" | "classificacao_pendente"; eventos_vinculados: number };

export type ContextoNuraLote = {
  engorda_id: string;
  gmd_medido: EvidenciaGmd;
  custo_alimentar_dia_informado: number | null;
  financeiro: EvidenciaFinanceira;
};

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
): Promise<EvidenciaFinanceira> {
  if (!temBeneficio) return { status: "sem_beneficio" };

  const { count, error } = await supabase.from("eventos_financeiros")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("lote_id", loteId);

  if (error || count === null) return { status: "indisponivel" };
  return {
    status: count === 0 ? "sem_eventos" : "classificacao_pendente",
    eventos_vinculados: count,
  };
}

export async function getContextoNuraLote(
  supabase: SupabaseClient,
  userId: string,
  loteId: string,
  temFinanceiro: boolean,
): Promise<ContextoNuraLote | "lote_inexistente" | "indisponivel"> {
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
    engorda_id: lote.id,
    gmd_medido: gmd,
    custo_alimentar_dia_informado: numericOrNull(lote.custo_alimentar_dia),
    financeiro,
  };
}
