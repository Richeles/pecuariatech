import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import type { PeriodoComercial } from "@/app/lib/planos/ofertas-comerciais";

export type CotacaoMigracao = {
  id: string | null;
  criar_preferencia: boolean;
  preferencia_url: string | null;
  plano_origem: string;
  preco_centavos: number;
  credito_centavos: number;
  total_centavos: number;
  emitida_em: string;
  expira_em: string;
  checkout_expira_em?: string | null;
};

const MENSAGENS: Record<string, string> = {
  assinatura_paga_necessaria: "A conta da sessão atual precisa ter uma assinatura paga vigente para usar crédito.",
  assinatura_cotacao_divergente: "Sua assinatura paga foi localizada. A cotação está temporariamente indisponível.",
  plano_superior_necessario: "Escolha um plano superior ao seu plano pago atual.",
  migracao_em_andamento: "Já existe uma migração em processamento. Consulte a mesma opção ou aguarde a confirmação.",
  ciclo_sem_credito_confirmado: "O ciclo atual precisa de conferência antes de calcular o crédito.",
  diferenca_sem_cobranca: "A mudança sem saldo a pagar precisa de conferência.",
  janela_pagamento_encerrando: "O prazo da oferta ou do dia está terminando. Consulte uma nova cotação após a virada.",
  cotacao_alterada: "A cotação mudou. Confira os valores novamente.",
  migracao_indisponivel: "A migração está indisponível no momento. Tente novamente mais tarde.",
};

export function respostaMigracao(erro: string, status = 409) {
  return NextResponse.json(
    { ok: false, error: erro, message: MENSAGENS[erro] ?? MENSAGENS.migracao_indisponivel },
    { status, headers: { "Cache-Control": "private, no-store" } }
  );
}

export function criarClienteComercial() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("supabase_env_missing");
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}

export function migracaoNoAmbiente() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const teste = process.env.MERCADOPAGO_TEST_SUPABASE_URL;
  return process.env.VERCEL_ENV === "production" ||
    Boolean(url && teste && url.replace(/\/$/, "") === teste.replace(/\/$/, "") &&
      process.env.MERCADOPAGO_ACCESS_TOKEN_TESTE);
}

export async function assinaturaPagaAtual(service: ReturnType<typeof criarClienteComercial>, userId: string) {
  const hoje = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Cuiaba" }).format(new Date());
  const { data, error } = await service.from("assinaturas")
    .select("plano")
    .eq("user_id", userId)
    .in("status", ["ativo", "ativa"])
    .gt("valor_pago", 0)
    .lte("data_inicio", hoje)
    .gte("data_fim", hoje)
    .maybeSingle();
  if (error) throw new Error(`assinatura_lookup:${error.code}`);
  return data?.plano as string | undefined;
}

export async function cotarMigracao(
  service: ReturnType<typeof criarClienteComercial>,
  userId: string,
  plano: string,
  periodo: PeriodoComercial,
  oferta: { precoFinalCentavos: number; promocao?: { dataFim: string } | null },
  confirmacao: number | null = null
): Promise<CotacaoMigracao | { erro: string }> {
  const { data, error } = await service.rpc("cotar_migracao_assinatura", {
    p_user_id: userId,
    p_plano: plano,
    p_periodo: periodo,
    p_preco: oferta.precoFinalCentavos,
    p_fim_oferta: oferta.promocao?.dataFim ?? null,
    p_confirmacao: confirmacao,
  });
  if (error || !data) throw new Error(`migracao_cotacao:${error?.code ?? "empty"}`);
  return data;
}
