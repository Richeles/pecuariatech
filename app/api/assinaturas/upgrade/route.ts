import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import MercadoPagoConfig, { Preference } from "mercadopago";
import { randomUUID } from "node:crypto";
import { createSSRClient } from "@/app/lib/supabase/server";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PLANO_ALIAS: Record<string, string> = {
  starter: "basico",
  pro: "profissional",
  master: "ultra",
  enterprise: "empresarial",
  dominus: "premium_dominus",
};

const PERIODOS = ["mensal", "trimestral", "anual"] as const;
type Periodo = (typeof PERIODOS)[number];

type Cobertura = {
  id: string;
  payment_id: string;
  periodo: Periodo;
  valor: number | string;
  cobertura_inicio: string;
  cobertura_fim: string;
  cobertura_dias: number;
  ciclo_dias: number;
  cobertura_valor: number | string;
  plano_cobertura: string;
  assinatura_id: string;
};

function hojeCuiaba(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Cuiaba",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const values = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function diasInclusivos(inicio: string, fim: string): number {
  const a = Date.parse(`${inicio}T00:00:00Z`);
  const b = Date.parse(`${fim}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return 0;
  return Math.floor((b - a) / 86_400_000) + 1;
}

function cents(value: number | string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
}

function moneyFromCents(value: number): number {
  return Number((value / 100).toFixed(2));
}

function jsonError(error: string, status: number, message?: string) {
  return NextResponse.json(
    { ok: false, error, message: message ?? error },
    { status, headers: { "Cache-Control": "private, no-store" } }
  );
}

export async function POST(req: NextRequest) {
  try {
    const access = await requireNonRtvOperationalAccess();
    if (access.allowed === false) {
      return jsonError(access.reason, access.status);
    }

    const authClient = await createSSRClient();
    const { data: authData, error: authError } = await authClient.auth.getUser();
    if (authError || !authData.user || authData.user.id !== access.userId) {
      return jsonError("authentication_required", 401);
    }

    const userId = authData.user.id;
    const email = authData.user.email;
    if (!email) return jsonError("account_email_required", 400);

    const body = await req.json().catch(() => null);
    const confirmUpgradeId = String(body?.confirm_upgrade_id ?? "").trim();
    const isCreditOnlyConfirmation = confirmUpgradeId.length > 0;
    const planoNovo = PLANO_ALIAS[String(body?.novo_plano ?? "").trim().toLowerCase()]
      ?? String(body?.novo_plano ?? "").trim().toLowerCase();

    if (
      !isCreditOnlyConfirmation &&
      !["basico", "profissional", "ultra", "empresarial", "premium_dominus"].includes(planoNovo)
    ) {
      return jsonError("invalid_target_plan", 400);
    }

    if (
      isCreditOnlyConfirmation &&
      !/^[0-9a-f-]{36}$/i.test(confirmUpgradeId)
    ) {
      return jsonError("invalid_upgrade_confirmation", 400);
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonError("supabase_configuration_missing", 503);
    }

    const service = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });

    const now = new Date();
    const nowIso = now.toISOString();
    const today = hojeCuiaba();

    if (isCreditOnlyConfirmation) {
      const { data: intent, error: intentError } = await service
        .from("historico_assinaturas")
        .select("id,user_id,assinatura_id,plano_antigo,plano_novo,status,external_reference,quote_expires_at,valor_orcado,cobertura_payment_id,valor_destino_proporcional")
        .eq("id", confirmUpgradeId)
        .eq("user_id", userId)
        .maybeSingle();

      if (intentError || !intent) {
        return jsonError("upgrade_intent_not_found", 404);
      }

      if (
        intent.status !== "pendente" ||
        Number(intent.valor_orcado) !== 0 ||
        !intent.external_reference ||
        !intent.cobertura_payment_id ||
        !intent.quote_expires_at ||
        new Date(intent.quote_expires_at).getTime() <= now.getTime()
      ) {
        return jsonError("upgrade_credit_quote_not_confirmable", 409);
      }

      const confirmationToken = process.env.VERCEL_ENV === "production"
        ? process.env.MERCADOPAGO_ACCESS_TOKEN
        : process.env.MERCADOPAGO_ACCESS_TOKEN_TESTE;

      if (!confirmationToken) {
        return jsonError("mercadopago_credential_missing_for_environment", 503);
      }

      const originalPaymentResponse = await fetch(
        `https://api.mercadopago.com/v1/payments/${encodeURIComponent(intent.cobertura_payment_id)}`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${confirmationToken}`, Accept: "application/json" },
          cache: "no-store",
          signal: AbortSignal.timeout(8000),
        }
      );

      if (!originalPaymentResponse.ok) {
        return jsonError("source_payment_validation_unavailable", 503);
      }

      const originalPayment = await originalPaymentResponse.json();
      if (
        originalPayment.status !== "approved" ||
        originalPayment.currency_id !== "BRL" ||
        Number(originalPayment.transaction_amount_refunded ?? 0) > 0 ||
        originalPayment.status_detail === "partially_refunded"
      ) {
        return jsonError("source_payment_not_eligible_for_upgrade_credit", 409);
      }

      const { data: sourceLedger, error: sourceLedgerError } = await service
        .from("financeiro_logs")
        .select("user_id,valor,validado,evento")
        .eq("payment_id", intent.cobertura_payment_id)
        .maybeSingle();

      if (
        sourceLedgerError ||
        !sourceLedger ||
        sourceLedger.user_id !== userId ||
        sourceLedger.validado !== true ||
        String(sourceLedger.evento).toLowerCase() !== "approved" ||
        cents(sourceLedger.valor) !== cents(originalPayment.transaction_amount)
      ) {
        return jsonError(
          "source_payment_ledger_mismatch",
          409,
          "O pagamento original não confere com o livro financeiro. A evolução foi bloqueada."
        );
      }

      const refundsResponse = await fetch(
        `https://api.mercadopago.com/v1/payments/${encodeURIComponent(intent.cobertura_payment_id)}/refunds`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${confirmationToken}`, Accept: "application/json" },
          cache: "no-store",
          signal: AbortSignal.timeout(8000),
        }
      );

      if (!refundsResponse.ok) {
        return jsonError("source_refunds_validation_unavailable", 503);
      }

      const refundsPayload: unknown = await refundsResponse.json();
      const refunds = Array.isArray(refundsPayload)
        ? refundsPayload
        : refundsPayload && typeof refundsPayload === "object" && "id" in refundsPayload
          ? [refundsPayload]
          : [];

      if (refunds.some((refund: any) =>
        String(refund.payment_id ?? "") === intent.cobertura_payment_id &&
        refund.status === "approved" &&
        Number(refund.amount) > 0
      )) {
        return jsonError("source_payment_refund_requires_reconciliation", 409);
      }

      const { data: applied, error: applyError } = await service.rpc(
        "processar_upgrade_assinatura_mercadopago",
        {
          p_historico_id: intent.id,
          p_payment_id: null,
          p_valor_pago: 0,
          p_external_reference: intent.external_reference,
          p_data_aprovacao: nowIso,
        }
      );

      if (applyError || !applied?.ok) {
        console.error("[PLAN_UPGRADE][CREDIT_ONLY]", applyError?.code);
        return jsonError("upgrade_credit_application_failed", 500);
      }

      return NextResponse.json({
        ok: true,
        upgraded_without_charge: true,
        plano: intent.plano_novo,
        credito_utilizado: Number(applied.credito_utilizado ?? 0),
        valor_destino_proporcional: Number(applied.valor_destino_proporcional ?? 0),
        data_fim: applied.data_fim_preservada ?? null,
      }, { headers: { "Cache-Control": "private, no-store" } });
    }

    if (!["basico", "profissional", "ultra", "empresarial", "premium_dominus"].includes(planoNovo)) {
      return jsonError("invalid_target_plan", 400);
    }

    const accessToken = process.env.VERCEL_ENV === "production"
      ? process.env.MERCADOPAGO_ACCESS_TOKEN
      : process.env.MERCADOPAGO_ACCESS_TOKEN_TESTE;

    if (!accessToken) {
      return jsonError("mercadopago_credential_missing_for_environment", 503);
    }

    const notificationUrl = process.env.WEBHOOK_PUBLIC_URL
      || `${req.nextUrl.origin}/api/webhook/mercadopago`;

    if (process.env.VERCEL_ENV === "preview") {
      if (!process.env.MERCADOPAGO_WEBHOOK_SECRET) {
        return jsonError(
          "preview_webhook_secret_missing",
          503,
          "A homologação do upgrade está bloqueada até configurar um segredo HMAC próprio para o Preview."
        );
      }

      let notificationHost = "";
      try {
        notificationHost = new URL(notificationUrl).hostname.toLowerCase();
      } catch {
        return jsonError("preview_webhook_url_invalid", 503);
      }

      if (
        notificationHost === "pecuariatech.com" ||
        notificationHost === "www.pecuariatech.com"
      ) {
        return jsonError(
          "preview_webhook_destination_not_isolated",
          503,
          "O checkout de Preview não pode enviar notificações para o webhook de produção."
        );
      }
    }

    // Expira cotações abandonadas antes de procurar uma intenção pendente.
    const { error: expireError } = await service
      .from("historico_assinaturas")
      .update({ status: "expirada" })
      .eq("user_id", userId)
      .in("status", ["preparando", "pendente"])
      .lt("quote_expires_at", nowIso);

    if (expireError) {
      console.error("[PLAN_UPGRADE][EXPIRE]", expireError.code);
      return jsonError("upgrade_quote_state_unavailable", 503);
    }

    const { data: pending, error: pendingError } = await service
      .from("historico_assinaturas")
      .select("id,plano_antigo,plano_novo,status,checkout_url,quote_expires_at,periodo,credito_utilizado,valor_orcado,valor_destino_proporcional,cobertura_fim,desconto_percentual,cobertura_dias")
      .eq("user_id", userId)
      .in("status", ["preparando", "pendente"])
      .maybeSingle();

    if (pendingError) {
      console.error("[PLAN_UPGRADE][PENDING]", pendingError.code);
      return jsonError("upgrade_quote_state_unavailable", 503);
    }

    if (pending) {
      if (pending.plano_novo !== planoNovo) {
        return jsonError(
          "upgrade_already_pending",
          409,
          "Existe uma migração de plano aguardando pagamento. Conclua-a ou aguarde a expiração da cotação."
        );
      }

      if (pending.status === "pendente") {
        const requiresPayment = Number(pending.valor_orcado ?? 0) > 0;
        if (requiresPayment && !pending.checkout_url) {
          return jsonError("upgrade_checkout_not_ready", 409);
        }

        return NextResponse.json({
          ok: true,
          pending: true,
          upgrade_id: pending.id,
          requires_payment: requiresPayment,
          init_point: pending.checkout_url,
          quote: {
            plano_atual: pending.plano_antigo,
            plano_novo: pending.plano_novo,
            periodo: pending.periodo,
            dias_restantes: Number(pending.cobertura_dias ?? 0),
            credito_utilizado: Number(pending.credito_utilizado ?? 0),
            valor_destino_proporcional: Number(pending.valor_destino_proporcional ?? 0),
            valor_a_pagar: Number(pending.valor_orcado ?? 0),
            data_fim: pending.cobertura_fim,
            desconto_percentual: Number(pending.desconto_percentual ?? 0),
            expira_em: pending.quote_expires_at,
          },
        }, { headers: { "Cache-Control": "private, no-store" } });
      }

      return jsonError(
        "upgrade_preparation_in_progress",
        409,
        "Já existe uma cotação de migração sendo preparada. Tente novamente em instantes."
      );
    }

    const { data: assinatura, error: assinaturaError } = await service
      .from("assinaturas")
      .select("id,user_id,plano,status,data_inicio,data_fim")
      .eq("user_id", userId)
      .eq("status", "ativo")
      .lte("data_inicio", today)
      .gte("data_fim", today)
      .maybeSingle();

    if (assinaturaError) {
      console.error("[PLAN_UPGRADE][SUBSCRIPTION]", assinaturaError.code);
      return jsonError("subscription_lookup_failed", 503);
    }

    if (!assinatura) {
      return jsonError(
        "paid_subscription_required",
        409,
        "A migração proporcional exige uma assinatura paga ativa."
      );
    }

    const [currentPlanResult, targetPlanResult] = await Promise.all([
      service.from("planos").select("codigo,nivel_ordem").eq("codigo", assinatura.plano).eq("ativo", true).maybeSingle(),
      service.from("planos").select("codigo,nivel_ordem").eq("codigo", planoNovo).eq("ativo", true).maybeSingle(),
    ]);

    if (currentPlanResult.error || targetPlanResult.error || !currentPlanResult.data || !targetPlanResult.data) {
      return jsonError("plan_catalog_unavailable", 503);
    }

    if (Number(targetPlanResult.data.nivel_ordem) <= Number(currentPlanResult.data.nivel_ordem)) {
      return jsonError(
        "upgrade_target_not_higher",
        400,
        "A migração proporcional está disponível somente para planos superiores."
      );
    }

    const { data: coberturas, error: coberturaError } = await service
      .from("financeiro_logs")
      .select("id,assinatura_id,payment_id,periodo,valor,cobertura_inicio,cobertura_fim,cobertura_dias,ciclo_dias,cobertura_valor,plano_cobertura")
      .eq("assinatura_id", assinatura.id)
      .eq("cobertura_ativa", true)
      .eq("validado", true)
      .eq("evento", "approved")
      .gte("cobertura_fim", today)
      .order("cobertura_inicio", { ascending: true });

    if (coberturaError) {
      console.error("[PLAN_UPGRADE][COVERAGE]", coberturaError.code);
      return jsonError("subscription_coverage_unavailable", 503);
    }

    if (!coberturas || coberturas.length !== 1) {
      return jsonError(
        "upgrade_history_unavailable",
        409,
        "Não foi possível comprovar um único ciclo pago ativo. Ciclos pré-pagos acumulados ou histórico antigo precisam de conferência antes de calcular o crédito."
      );
    }

    const cobertura = coberturas[0] as Cobertura;
    if (
      cobertura.assinatura_id !== assinatura.id ||
      !cobertura.payment_id ||
      !PERIODOS.includes(cobertura.periodo) ||
      cobertura.plano_cobertura !== assinatura.plano ||
      cobertura.cobertura_inicio > today ||
      cobertura.cobertura_fim !== assinatura.data_fim ||
      Number(cobertura.cobertura_dias) <= 0 ||
      Number(cobertura.ciclo_dias) <= 0 ||
      Number(cobertura.cobertura_dias) !== diasInclusivos(cobertura.cobertura_inicio, cobertura.cobertura_fim) ||
      Number(cobertura.ciclo_dias) < Number(cobertura.cobertura_dias) ||
      !Number.isFinite(Number(cobertura.cobertura_valor)) ||
      Number(cobertura.cobertura_valor) <= 0
    ) {
      return jsonError(
        "upgrade_coverage_inconsistent",
        409,
        "O histórico de cobertura não corresponde à assinatura ativa. Nenhum crédito foi calculado."
      );
    }

    const diasRestantes = diasInclusivos(today, cobertura.cobertura_fim);
    if (diasRestantes <= 0 || diasRestantes > Number(cobertura.cobertura_dias)) {
      return jsonError("upgrade_days_invalid", 409);
    }

    // Primeira versão permite uma única evolução por ciclo.
    // Isso evita reconstruir uma cadeia de créditos de upgrades anteriores
    // sem razão financeiro de estornos por pagamento de origem.
    const { data: upgradeAnterior, error: upgradeAnteriorError } = await service
      .from("historico_assinaturas")
      .select("id")
      .eq("assinatura_id", assinatura.id)
      .eq("status", "aprovada")
      .eq("cobertura_fim", cobertura.cobertura_fim)
      .limit(1)
      .maybeSingle();

    if (upgradeAnteriorError) {
      return jsonError("upgrade_history_lookup_failed", 503);
    }

    if (upgradeAnterior) {
      return jsonError(
        "upgrade_already_applied_in_current_cycle",
        409,
        "Uma evolução já foi aplicada neste ciclo. Uma nova migração poderá ser solicitada após a renovação."
      );
    }

    // Revalida o pagamento de origem e seus reembolsos diretamente no Mercado Pago.
    // Não conceder crédito proporcional baseado em um pagamento devolvido.
    const sourcePaymentResponse = await fetch(
      `https://api.mercadopago.com/v1/payments/${encodeURIComponent(cobertura.payment_id)}`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!sourcePaymentResponse.ok) {
      return jsonError("source_payment_validation_unavailable", 503);
    }

    const sourcePayment = await sourcePaymentResponse.json();
    if (
      sourcePayment.status !== "approved" ||
      sourcePayment.currency_id !== "BRL" ||
      cents(sourcePayment.transaction_amount) !== cents(cobertura.valor) ||
      Number(sourcePayment.transaction_amount_refunded ?? 0) > 0 ||
      sourcePayment.status_detail === "partially_refunded"
    ) {
      return jsonError(
        "source_payment_not_eligible_for_upgrade_credit",
        409,
        "O pagamento de origem está reembolsado ou não corresponde ao histórico. O crédito proporcional não foi calculado."
      );
    }

    const sourceRefundsResponse = await fetch(
      `https://api.mercadopago.com/v1/payments/${encodeURIComponent(cobertura.payment_id)}/refunds`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!sourceRefundsResponse.ok) {
      return jsonError("source_refunds_validation_unavailable", 503);
    }

    const sourceRefundsPayload: unknown = await sourceRefundsResponse.json();
    const sourceRefunds = Array.isArray(sourceRefundsPayload)
      ? sourceRefundsPayload
      : sourceRefundsPayload && typeof sourceRefundsPayload === "object" && "id" in sourceRefundsPayload
        ? [sourceRefundsPayload]
        : [];

    const hasApprovedRefund = sourceRefunds.some((refund: any) =>
      String(refund.payment_id ?? "") === cobertura.payment_id &&
      refund.status === "approved" &&
      Number(refund.amount) > 0
    );

    if (hasApprovedRefund) {
      return jsonError(
        "source_payment_refund_requires_reconciliation",
        409,
        "O pagamento possui reembolso confirmado. O crédito da assinatura precisa de conciliação antes da migração."
      );
    }

    const priceColumn: Record<Periodo, string> = {
      mensal: "preco_mensal",
      trimestral: "preco_trimestral",
      anual: "preco_anual",
    };

    const { data: precoPlano, error: precoError } = await service
      .from("planos_precos")
      .select("plano_codigo,preco_mensal,preco_trimestral,preco_anual,ativo")
      .eq("plano_codigo", planoNovo)
      .eq("ativo", true)
      .maybeSingle();

    if (precoError || !precoPlano) {
      return jsonError("target_price_unavailable", 503);
    }

    const precoBaseCentavos = cents(precoPlano[priceColumn[cobertura.periodo]] as number | string);
    if (precoBaseCentavos <= 0) return jsonError("target_price_invalid", 503);

    let promocaoId: string | null = null;
    let descontoPercentual = 0;
    const promoUrl = new URL(`${supabaseUrl}/rest/v1/promocoes_comerciais`);
    promoUrl.searchParams.set("select", "id,desconto,planos,periodos,data_inicio,data_fim");
    promoUrl.searchParams.set("ativo", "eq.true");
    promoUrl.searchParams.set("data_inicio", `lte.${nowIso}`);
    promoUrl.searchParams.set("data_fim", `gte.${nowIso}`);
    promoUrl.searchParams.set("limit", "1");

    const promoResponse = await fetch(promoUrl.toString(), {
      method: "GET",
      headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` },
      cache: "no-store",
    });

    if (!promoResponse.ok) {
      return jsonError("promotion_lookup_failed", 503);
    }

    const promotions = await promoResponse.json();
    // Preserva exatamente a política atual do checkout normal:
    // examina somente a primeira campanha ativa retornada pelo Supabase.
    const promotion = Array.isArray(promotions) ? promotions[0] : null;
    const promotionDiscount = Number(promotion?.desconto);
    const promotionStart = promotion?.data_inicio
      ? new Date(promotion.data_inicio).getTime()
      : NaN;
    const promotionEnd = promotion?.data_fim
      ? new Date(promotion.data_fim).getTime()
      : NaN;

    const promotionIsValid =
      !!promotion?.id &&
      Number.isInteger(promotionDiscount) &&
      promotionDiscount >= 0 &&
      promotionDiscount <= 75 &&
      Array.isArray(promotion.planos) &&
      Array.isArray(promotion.periodos) &&
      promotion.planos.includes(planoNovo) &&
      promotion.periodos.includes(cobertura.periodo) &&
      Number.isFinite(promotionStart) &&
      Number.isFinite(promotionEnd) &&
      now.getTime() >= promotionStart &&
      now.getTime() <= promotionEnd;

    if (promotionIsValid) {
      promocaoId = String(promotion.id);
      descontoPercentual = promotionDiscount;
    }

    const precoComDescontoCentavos = Math.round(
      precoBaseCentavos * (100 - descontoPercentual) / 100
    );
    const creditoCentavos = Math.round(
      cents(cobertura.cobertura_valor) * diasRestantes / Number(cobertura.cobertura_dias)
    );
    const destinoCentavos = Math.round(
      precoComDescontoCentavos * diasRestantes / Number(cobertura.ciclo_dias)
    );
    const creditoAplicadoCentavos = Math.min(creditoCentavos, destinoCentavos);
    const valorCobradoCentavos = Math.max(0, destinoCentavos - creditoAplicadoCentavos);

    const historyId = randomUUID();
    const externalReference = `upgrade|${historyId}`;
    const expiresAt = new Date(now.getTime() + 15 * 60_000).toISOString();

    const { error: intentError } = await service
      .from("historico_assinaturas")
      .insert({
        id: historyId,
        user_id: userId,
        assinatura_id: assinatura.id,
        plano_antigo: assinatura.plano,
        plano_novo: planoNovo,
        valor_pago: null,
        credito_utilizado: moneyFromCents(creditoAplicadoCentavos),
        data_transicao: now.toISOString(),
        periodo: cobertura.periodo,
        status: "preparando",
        external_reference: externalReference,
        quote_expires_at: expiresAt,
        cobertura_payment_id: cobertura.payment_id,
        cobertura_inicio: today,
        cobertura_fim: cobertura.cobertura_fim,
        cobertura_dias: diasRestantes,
        ciclo_dias: Number(cobertura.ciclo_dias),
        valor_orcado: moneyFromCents(valorCobradoCentavos),
        valor_destino_proporcional: moneyFromCents(destinoCentavos),
        promocao_id: promocaoId,
        desconto_percentual: descontoPercentual,
      });

    if (intentError) {
      console.error("[PLAN_UPGRADE][INTENT]", intentError.code);
      if (intentError.code === "23505") {
        return jsonError("upgrade_already_pending", 409);
      }
      return jsonError("upgrade_intent_create_failed", 500);
    }

    // O crédito cobre integralmente a evolução, mas a assinatura só muda
    // depois que o cliente confirma explicitamente a cotação exibida.
    if (valorCobradoCentavos === 0) {
      const { error: markPendingError } = await service
        .from("historico_assinaturas")
        .update({ status: "pendente" })
        .eq("id", historyId)
        .eq("status", "preparando");

      if (markPendingError) {
        return jsonError("upgrade_intent_state_failed", 500);
      }

      return NextResponse.json({
        ok: true,
        pending: true,
        upgrade_id: historyId,
        requires_payment: false,
        init_point: null,
        quote: {
          plano_atual: assinatura.plano,
          plano_novo: planoNovo,
          periodo: cobertura.periodo,
          dias_restantes: diasRestantes,
          credito_utilizado: moneyFromCents(creditoAplicadoCentavos),
          valor_destino_proporcional: moneyFromCents(destinoCentavos),
          valor_a_pagar: 0,
          desconto_percentual: descontoPercentual,
          data_fim: cobertura.cobertura_fim,
          expira_em: expiresAt,
        },
      }, { headers: { "Cache-Control": "private, no-store" } });
    }

    if (!accessToken) {
      await service.from("historico_assinaturas").update({ status: "falha" }).eq("id", historyId);
      return jsonError("mercadopago_credential_missing_for_environment", 503);
    }

    const origin = req.nextUrl.origin;
    const mp = new MercadoPagoConfig({ accessToken });
    const preference = new Preference(mp);
    const preferenceResult = await preference.create({
      body: {
        items: [{
          id: `upgrade_${planoNovo}_${cobertura.periodo}`,
          title: `Evolução PecuariaTech: ${planoNovo}`,
          description: `Diferença proporcional para evoluir de ${assinatura.plano} para ${planoNovo}; crédito do período não utilizado aplicado.`,
          quantity: 1,
          currency_id: "BRL",
          unit_price: moneyFromCents(valorCobradoCentavos),
        }],
        payer: { email },
        metadata: {
          tipo_operacao: "upgrade",
          upgrade_id: historyId,
          user_id: userId,
          assinatura_id: assinatura.id,
          plano_origem: assinatura.plano,
          plano_destino: planoNovo,
          periodo: cobertura.periodo,
          payment_id_origem: cobertura.payment_id,
          credito_centavos: creditoAplicadoCentavos,
          valor_destino_proporcional_centavos: destinoCentavos,
          valor_cobrado_centavos: valorCobradoCentavos,
          desconto_percentual: descontoPercentual,
          promocao_id: promocaoId,
          cobertura_fim: cobertura.cobertura_fim,
        },
        external_reference: externalReference,
        expires: true,
        expiration_date_from: nowIso,
        expiration_date_to: expiresAt,
        back_urls: {
          success: `${origin}/pt/dashboard/assinatura/plano?upgrade=success`,
          failure: `${origin}/pt/dashboard/assinatura/plano?upgrade=failure`,
          pending: `${origin}/pt/dashboard/assinatura/plano?upgrade=pending`,
        },
        auto_return: "approved",
        notification_url: notificationUrl,
      },
    });

    if (!preferenceResult?.init_point || !preferenceResult?.id) {
      await service.from("historico_assinaturas").update({ status: "falha" }).eq("id", historyId);
      throw new Error("mercadopago_upgrade_preference_missing");
    }

    const { error: savePreferenceError } = await service
      .from("historico_assinaturas")
      .update({
        status: "pendente",
        preference_id: String(preferenceResult.id),
        checkout_url: preferenceResult.init_point,
      })
      .eq("id", historyId)
      .eq("status", "preparando");

    if (savePreferenceError) {
      console.error("[PLAN_UPGRADE][SAVE_PREFERENCE]", savePreferenceError.code);
      return jsonError("upgrade_preference_persist_failed", 500);
    }

    return NextResponse.json({
      ok: true,
      pending: true,
      init_point: preferenceResult.init_point,
      quote: {
        plano_atual: assinatura.plano,
        plano_novo: planoNovo,
        periodo: cobertura.periodo,
        dias_restantes: diasRestantes,
        credito_utilizado: moneyFromCents(creditoAplicadoCentavos),
        valor_destino_proporcional: moneyFromCents(destinoCentavos),
        valor_a_pagar: moneyFromCents(valorCobradoCentavos),
        desconto_percentual: descontoPercentual,
        data_fim: cobertura.cobertura_fim,
        expira_em: expiresAt,
      },
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[PLAN_UPGRADE]", error instanceof Error ? error.message : "unknown_error");
    return jsonError("upgrade_quote_failed", 500);
  }
}
