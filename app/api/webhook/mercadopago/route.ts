// app/api/webhook/mercadopago/route.ts
// PECUARIATECH — WEBHOOK OFICIAL MERCADO PAGO
// ESR + EQUAÇÃO Y + REGRA Z
// Ativação transacional via RPC Supabase.
// Preserva o destino oficial: /api/webhook/mercadopago.

import { NextRequest, NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import MercadoPagoConfig, { Payment } from "mercadopago";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Periodo = "mensal" | "trimestral" | "anual";

type ReferenciaPagamento = {
  user_id: string;
  plano: string;
  periodo: Periodo;
};

type Precos = {
  preco_mensal: number | null;
  preco_trimestral: number | null;
  preco_anual: number | null;
};

type Promocao = {
  id: string;
  desconto: number;
  ativo: boolean;
  planos: string[];
  periodos: string[];
  data_inicio: string;
  data_fim: string;
};

type ResultadoPersistencia = {
  ok: boolean;
  idempotente: boolean;
  assinatura_atualizada: boolean;
  renovacao_acumulada?: boolean;
  data_inicio?: string;
  data_fim?: string;
  plano?: string;
  payment_id?: string;
};

const PERIODOS_VALIDOS: Periodo[] = ["mensal", "trimestral", "anual"];

function validarAssinaturaWebhookMercadoPago(
  req: NextRequest,
  secret: string,
  dataId: string,
  requestId: string
): boolean {
  const xSignature = req.headers.get("x-signature");

  if (!xSignature) return false;

  let timestamp = "";
  const assinaturas: string[] = [];

  for (const parte of xSignature.split(",")) {
    const [chave, ...valores] = parte.trim().split("=");

    if (!chave || valores.length === 0) continue;

    const valor = valores.join("=").trim();

    if (chave === "ts") timestamp = valor;
    if (chave === "v1") assinaturas.push(valor);
  }

  if (!/^\d+$/.test(timestamp) || assinaturas.length === 0) {
    return false;
  }

  const manifest =
    `id:${dataId.toLowerCase()};request-id:${requestId};ts:${timestamp};`;

  const esperado = createHmac("sha256", secret)
    .update(manifest)
    .digest();

  return assinaturas.some((assinatura) => {
    if (!/^[a-f0-9]{64}$/i.test(assinatura)) return false;

    const recebido = Buffer.from(assinatura, "hex");

    return (
      recebido.length === esperado.length &&
      timingSafeEqual(recebido, esperado)
    );
  });
}

// ============================================================
// REFERÊNCIA EXTERNA — formato emitido pelo checkout:
// user_id|plano|periodo
// ============================================================

function parseExternalReference(
  referencia: string | null
): ReferenciaPagamento | null {
  if (!referencia) return null;

  const partes = referencia.split("|");
  if (partes.length !== 3) return null;

  const [user_id, plano, periodo] = partes;

  if (
    !user_id ||
    !plano ||
    !PERIODOS_VALIDOS.includes(periodo as Periodo)
  ) {
    return null;
  }

  return {
    user_id,
    plano,
    periodo: periodo as Periodo,
  };
}

type ReembolsoMercadoPago = {
  id: string | number;
  payment_id: string | number;
  amount: number | string;
  status: string;
  date_created?: string | null;
};

async function processarEstornosConfirmados(
  supabase: any,
  accessToken: string,
  paymentId: string,
  assinaturaId: string
): Promise<{ quantidade: number; valor_total: number }> {
  const response = await fetch(
    `https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}/refunds`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    }
  );

  if (!response.ok) {
    console.error("[RTV_REFUND_WEBHOOK] Falha ao consultar reembolsos.", {
      paymentId,
      status: response.status,
    });
    throw new Error(`mercadopago_refunds_lookup_failed:${response.status}`);
  }

  const payload: unknown = await response.json();
  const reembolsos: ReembolsoMercadoPago[] = Array.isArray(payload)
    ? payload as ReembolsoMercadoPago[]
    : payload && typeof payload === "object" && "id" in payload
      ? [payload as ReembolsoMercadoPago]
      : [];

  const aprovados = reembolsos
    .filter((item) => item.status === "approved")
    .sort((a, b) => {
      const dataA = a.date_created ? new Date(a.date_created).getTime() : 0;
      const dataB = b.date_created ? new Date(b.date_created).getTime() : 0;
      return dataA - dataB;
    });

  if (aprovados.length === 0) {
    throw new Error("approved_refunds_not_available_yet");
  }

  let valorTotal = 0;

  for (const reembolso of aprovados) {
    const refundId = String(reembolso.id ?? "");
    const refundPaymentId = String(reembolso.payment_id ?? "");
    const valorEstornado = Number(reembolso.amount);

    if (
      !refundId ||
      refundPaymentId !== paymentId ||
      !Number.isFinite(valorEstornado) ||
      valorEstornado <= 0
    ) {
      throw new Error("invalid_mercadopago_refund_payload");
    }

    const dataEstorno = reembolso.date_created
      ? new Date(reembolso.date_created)
      : null;
    const estornadoEm =
      dataEstorno && Number.isFinite(dataEstorno.getTime())
        ? dataEstorno.toISOString()
        : null;

    const { data, error } = await supabase.rpc(
      "rtv_processar_estorno_pagamento",
      {
        p_assinatura_id: assinaturaId,
        p_payment_id: paymentId,
        p_refund_id: refundId,
        p_valor_estornado: valorEstornado,
        p_estornado_em: estornadoEm,
      }
    );

    if (error) {
      console.error("[RTV_REFUND_WEBHOOK] RPC de estorno falhou.", {
        paymentId,
        refundId,
        code: error.code,
      });
      throw new Error(`rtv_refund_processing_failed:${error.code ?? "unknown"}`);
    }

    if (!data?.processed) {
      throw new Error("rtv_refund_processing_invalid_result");
    }

    valorTotal += valorEstornado;
  }

  return {
    quantidade: aprovados.length,
    valor_total: Math.round(valorTotal * 100) / 100,
  };
}

// ============================================================
// PREÇOS — fonte única: planos_precos
// ============================================================

async function getPrecosFromDatabase(
  supabase: any,
  plano: string
): Promise<Precos | null> {
  const { data, error } = await supabase
    .from("planos_precos")
    .select("preco_mensal,preco_trimestral,preco_anual")
    .eq("plano_codigo", plano)
    .eq("ativo", true)
    .maybeSingle();

  if (error) {
    throw new Error(`plan_price_query:${error.code ?? "unknown"}`);
  }

  return data as Precos | null;
}

// ============================================================
// PROMOÇÕES COMERCIAIS
// ============================================================

async function getPromocaoById(
  supabase: any,
  id: string
): Promise<Promocao | null> {
  const { data, error } = await supabase
    .from("promocoes_comerciais")
    .select("id,ativo,desconto,planos,periodos,data_inicio,data_fim")
    .eq("id", id)
    .maybeSingle();

  if (error) {
    throw new Error(`promotion_lookup:${error.code ?? "unknown"}`);
  }

  return data as Promocao | null;
}

// ============================================================
// VALIDAÇÃO DE VALOR — tolerância máxima de 1 centavo
// ============================================================

function isValidValue(esperado: number, recebido: number): boolean {
  const esperadoCentavos = Math.round(esperado * 100);
  const recebidoCentavos = Math.round(recebido * 100);

  return (
    esperadoCentavos > 0 &&
    Math.abs(esperadoCentavos - recebidoCentavos) <= 1
  );
}

// ============================================================
// POST — WEBHOOK OFICIAL
// ============================================================

export async function POST(req: NextRequest) {
  const ambiente = process.env.VERCEL_ENV ?? "development";

  const accessToken =
    ambiente === "production"
      ? process.env.MERCADOPAGO_ACCESS_TOKEN
      : process.env.MERCADOPAGO_ACCESS_TOKEN_TESTE;

  if (!accessToken) {
    console.error("[MP_WEBHOOK] Credencial do Mercado Pago ausente.");
    return NextResponse.json(
      { ok: false, error: "mercadopago_access_token_nao_resolvido" },
      { status: 500 }
    );
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    console.error("[MP_WEBHOOK] Configuração Supabase incompleta.");
    return NextResponse.json(
      { ok: false, error: "supabase_configuration_missing" },
      { status: 500 }
    );
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });

  const paymentClient = new Payment(
    new MercadoPagoConfig({ accessToken })
  );

  const startTime = Date.now();

  try {
    const body = await req.json();
    const paymentId = body?.data?.id;
    const eventType = body?.type;

    console.log("[MP_WEBHOOK] Notificação recebida.", {
      paymentId,
      eventType,
      ambiente,
    });

    if (!paymentId || eventType !== "payment") {
      return NextResponse.json({ ok: true, ignored: true });
    }

    const webhookSecret = process.env.MERCADOPAGO_WEBHOOK_SECRET;

    if (!webhookSecret) {
      console.error("[MP_WEBHOOK] Assinatura secreta não configurada.");
      return NextResponse.json(
        { ok: false, error: "webhook_secret_missing" },
        { status: 500 }
      );
    }

    const dataIdQuery = req.nextUrl.searchParams.get("data.id");
    const requestId = req.headers.get("x-request-id");

    if (
      !dataIdQuery ||
      dataIdQuery !== String(paymentId) ||
      !requestId ||
      !validarAssinaturaWebhookMercadoPago(
        req,
        webhookSecret,
        dataIdQuery,
        requestId
      )
    ) {
      console.warn("[MP_WEBHOOK] Assinatura inválida ou ausente.");
      return NextResponse.json(
        { ok: false, error: "invalid_webhook_signature" },
        { status: 401 }
      );
    }

    // Nunca confiar no payload recebido como confirmação de pagamento.
    // O status é consultado diretamente na API oficial do Mercado Pago.
    const payment = await paymentClient.get({ id: String(paymentId) });

    if (!payment) {
      return NextResponse.json(
        { ok: false, error: "payment_not_found" },
        { status: 404 }
      );
    }

    const paymentComEstorno = payment as typeof payment & {
      status_detail?: string | null;
      transaction_amount_refunded?: number | string | null;
    };
    const valorEstornadoInformado = Number(
      paymentComEstorno.transaction_amount_refunded ?? 0
    );
    const possuiEstorno =
      payment.status === "refunded" ||
      paymentComEstorno.status_detail === "partially_refunded" ||
      (Number.isFinite(valorEstornadoInformado) && valorEstornadoInformado > 0);

    // Estorno total: o Mercado Pago altera o status do pagamento para refunded.
    // O evento continua chegando pelo tópico payment, mas não deve passar
    // pelo fluxo de ativação/renovação de assinatura.
    if (payment.status === "refunded") {
      const referenciaEstorno = parseExternalReference(
        payment.external_reference ?? null
      );

      if (!referenciaEstorno) {
        return NextResponse.json(
          { ok: false, error: "invalid_external_reference_for_refund" },
          { status: 400 }
        );
      }

      const { data: assinaturaEstorno, error: assinaturaEstornoError } =
        await supabase
          .from("assinaturas")
          .select("id")
          .eq("user_id", referenciaEstorno.user_id)
          .maybeSingle();

      if (assinaturaEstornoError) {
        throw new Error(
          `refund_subscription_lookup_failed:${assinaturaEstornoError.code ?? "unknown"}`
        );
      }

      if (!assinaturaEstorno?.id) {
        return NextResponse.json(
          { ok: false, error: "subscription_not_found_for_refund" },
          { status: 404 }
        );
      }

      const resultadoEstornos = await processarEstornosConfirmados(
        supabase,
        accessToken,
        String(paymentId),
        assinaturaEstorno.id
      );

      console.log("[RTV_REFUND_WEBHOOK] Estorno total processado.", {
        paymentId: String(paymentId),
        quantidade: resultadoEstornos.quantidade,
        valor_total: resultadoEstornos.valor_total,
      });

      return NextResponse.json({
        ok: true,
        status: "refunded",
        payment_id: String(paymentId),
        refunds_processed: resultadoEstornos.quantidade,
      });
    }

    // Pendentes, recusados e cancelados não geram log de aprovação.
    // Um pagamento aprovado parcialmente reembolsado segue o fluxo idempotente
    // de confirmação e, depois, registra os reembolsos confirmados.
    if (payment.status !== "approved") {
      return NextResponse.json({
        ok: true,
        ignored: true,
        payment_status: payment.status,
      });
    }

    // --------------------------------------------------------
    // IDENTIDADE, PLANO E PERÍODO
    // --------------------------------------------------------

    const externalReference = payment.external_reference ?? null;
    const referencia = parseExternalReference(externalReference);

    if (!referencia) {
      return NextResponse.json(
        { ok: false, error: "invalid_external_reference" },
        { status: 400 }
      );
    }

    const { user_id, plano, periodo } = referencia;

    // --------------------------------------------------------
    // MOEDA E VALOR
    // --------------------------------------------------------

    const valorPago = Number(payment.transaction_amount);
    const moeda = payment.currency_id ?? "";

    if (
      moeda !== "BRL" ||
      !Number.isFinite(valorPago) ||
      valorPago <= 0
    ) {
      return NextResponse.json(
        { ok: false, error: "invalid_payment_currency_or_amount" },
        { status: 400 }
      );
    }

    const precos = await getPrecosFromDatabase(supabase, plano);

    if (!precos) {
      return NextResponse.json(
        { ok: false, error: "plan_not_found" },
        { status: 400 }
      );
    }

    const camposPreco: Record<Periodo, keyof Precos> = {
      mensal: "preco_mensal",
      trimestral: "preco_trimestral",
      anual: "preco_anual",
    };

    const precoEsperado = Number(precos[camposPreco[periodo]]);

    if (!Number.isFinite(precoEsperado) || precoEsperado <= 0) {
      return NextResponse.json(
        { ok: false, error: "invalid_period_or_price" },
        { status: 400 }
      );
    }

    // --------------------------------------------------------
    // CONFERÊNCIA CRUZADA DA METADATA
    // --------------------------------------------------------

    const metadata = (payment.metadata ?? {}) as Record<string, unknown>;

    if (
      (metadata.user_id && String(metadata.user_id) !== user_id) ||
      (metadata.plano && String(metadata.plano) !== plano) ||
      (metadata.periodo && String(metadata.periodo) !== periodo)
    ) {
      return NextResponse.json(
        { ok: false, error: "payment_metadata_mismatch" },
        { status: 400 }
      );
    }

    const precoBaseCentavos = Math.round(precoEsperado * 100);
    const valorPagoCentavos = Math.round(valorPago * 100);

    // --------------------------------------------------------
    // PROMOÇÕES — valida novamente no servidor
    // --------------------------------------------------------

    const promocaoId =
      typeof metadata.promocao_id === "string"
        ? metadata.promocao_id
        : null;

    if (promocaoId) {
      const desconto = Number(metadata.desconto_percentual);
      const baseInformada = Number(metadata.preco_base_centavos);
      const finalInformado = Number(metadata.preco_final_centavos);

      const aplicadaEm =
        typeof metadata.promocao_aplicada_em === "string"
          ? new Date(metadata.promocao_aplicada_em).getTime()
          : NaN;

      if (
        !Number.isInteger(desconto) ||
        (desconto < 0 || desconto > 75) ||
        !Number.isFinite(aplicadaEm) ||
        baseInformada !== precoBaseCentavos
      ) {
        return NextResponse.json(
          { ok: false, error: "invalid_promotion_metadata" },
          { status: 400 }
        );
      }

      const campanha = await getPromocaoById(supabase, promocaoId);

      if (
        !campanha ||
        campanha.ativo !== true ||
        Number(campanha.desconto) !== desconto ||
        !Array.isArray(campanha.planos) ||
        !Array.isArray(campanha.periodos) ||
        !campanha.planos.includes(plano) ||
        !campanha.periodos.includes(periodo) ||
        !campanha.data_inicio ||
        !campanha.data_fim
      ) {
        return NextResponse.json(
          { ok: false, error: "promotion_not_valid" },
          { status: 400 }
        );
      }

      const inicioCampanha = new Date(campanha.data_inicio).getTime();
      const fimCampanha = new Date(campanha.data_fim).getTime();

      if (
        !Number.isFinite(inicioCampanha) ||
        !Number.isFinite(fimCampanha) ||
        aplicadaEm < inicioCampanha ||
        aplicadaEm > fimCampanha
      ) {
        return NextResponse.json(
          { ok: false, error: "promotion_outside_validity" },
          { status: 400 }
        );
      }

      if (
        payment.date_created &&
        aplicadaEm > new Date(payment.date_created).getTime()
      ) {
        return NextResponse.json(
          { ok: false, error: "promotion_timestamp_after_payment" },
          { status: 400 }
        );
      }

      const precoPromocionalCentavos = Math.round(
        precoBaseCentavos * (100 - desconto) / 100
      );

      if (
        finalInformado !== precoPromocionalCentavos ||
        valorPagoCentavos !== precoPromocionalCentavos
      ) {
        return NextResponse.json(
          {
            ok: false,
            error: "promotional_value_mismatch",
            esperado_centavos: precoPromocionalCentavos,
            recebido_centavos: valorPagoCentavos,
          },
          { status: 400 }
        );
      }
    } else if (!isValidValue(precoEsperado, valorPago)) {
      return NextResponse.json(
        {
          ok: false,
          error: "valor_mismatch",
          esperado: precoEsperado,
          recebido: valorPago,
        },
        { status: 400 }
      );
    }

    // --------------------------------------------------------
    // DATA DE APROVAÇÃO DO MERCADO PAGO
    // O Supabase converte para America/Cuiaba e calcula vencimento.
    // --------------------------------------------------------

    const dataAprovacao = new Date(
      String(
        payment.date_approved ??
        payment.date_created ??
        ""
      )
    );

    if (!Number.isFinite(dataAprovacao.getTime())) {
      throw new Error("invalid_payment_approval_date");
    }

    // --------------------------------------------------------
    // TRANSAÇÃO ATÔMICA — SUPABASE RPC
    // Atualiza assinatura + grava log + marca validado na mesma transação.
    // Renovação acumula o período depois do vencimento atual.
    // Repetição do mesmo payment_id não acumula novamente.
    // --------------------------------------------------------

    const { data: resultado, error: rpcError } = await supabase.rpc(
      "processar_pagamento_mercadopago",
      {
        p_payment_id: String(paymentId),
        p_user_id: user_id,
        p_plano: plano,
        p_periodo: periodo,
        p_valor: valorPago,
        p_moeda: moeda,
        p_external_reference: externalReference,
        p_data_aprovacao: dataAprovacao.toISOString(),
      }
    );

    if (rpcError) {
      console.error("[MP_WEBHOOK] RPC transacional falhou.", {
        code: rpcError.code,
        message: rpcError.message,
      });

      throw new Error(`subscription_transaction_failed:${rpcError.code ?? "unknown"}`);
    }

    const persistencia = resultado as ResultadoPersistencia | null;

    if (!persistencia?.ok) {
      throw new Error("subscription_transaction_invalid_result");
    }
    // --------------------------------------------------------
    // RTV — COMISSÃO E NOTIFICAÇÃO DO PAGAMENTO APROVADO
    // Executa também em replay idempotente para recuperar eventual falha
    // anterior sem duplicar comissão (payment_id/chave_evento são únicos).
    // --------------------------------------------------------

    const { data: assinaturaRtv, error: assinaturaRtvError } = await supabase
      .from("assinaturas")
      .select("id")
      .eq("user_id", user_id)
      .maybeSingle();

    if (assinaturaRtvError || !assinaturaRtv?.id) {
      console.error("[RTV_WEBHOOK] Não foi possível resolver a assinatura.", assinaturaRtvError?.code);
      throw new Error("rtv_subscription_lookup_failed");
    }

    const { data: rtvResultado, error: rtvRpcError } = await supabase.rpc(
      "rtv_processar_pagamento_confirmado",
      {
        p_assinatura_id: assinaturaRtv.id,
        p_payment_id: String(paymentId),
        p_valor_pago: valorPago,
        p_pago_em: dataAprovacao.toISOString(),
      }
    );

    if (rtvRpcError) {
      console.error("[RTV_WEBHOOK] RPC de comissão/notificação falhou.", {
        code: rtvRpcError.code,
        message: rtvRpcError.message,
      });
      // HTTP 500 permite retry do Mercado Pago; a RPC da assinatura é idempotente.
      throw new Error(`rtv_payment_processing_failed:${rtvRpcError.code ?? "unknown"}`);
    }

    if (!rtvResultado?.processed) {
      throw new Error("rtv_payment_processing_invalid_result");
    }

    if (possuiEstorno) {
      const resultadoEstornos = await processarEstornosConfirmados(
        supabase,
        accessToken,
        String(paymentId),
        assinaturaRtv.id
      );

      console.log("[RTV_REFUND_WEBHOOK] Estorno parcial processado.", {
        paymentId: String(paymentId),
        quantidade: resultadoEstornos.quantidade,
        valor_total: resultadoEstornos.valor_total,
      });
    }

    console.log("[RTV_WEBHOOK] Resultado comercial processado.", {
      paymentId: String(paymentId),
      attributed: rtvResultado.attributed === true,
      commission_created: rtvResultado.commission_created === true,
      duplicate: rtvResultado.duplicate === true,
      commission_rate: rtvResultado.commission_rate ?? null,
    });

    // --------------------------------------------------------
    // ESR — observação pós-persistência.
    // A falha do runtime não desfaz pagamento aprovado.
    // Não envia evento duplicado em replay idempotente.
    // --------------------------------------------------------

    if (
      !persistencia.idempotente &&
      persistencia.assinatura_atualizada
    ) {
      try {
        const pythonBaseUrl =
          process.env.PYTHON_API_URL ||
          process.env.PYTHON_RUNTIME_URL?.replace(
            /\/api\/importar\/arquivo\/?$/,
            ""
          );

        const esrToken = process.env.ESR_INTERNAL_TOKEN;

        if (pythonBaseUrl && esrToken) {
          const esrResponse = await fetch(
            `${pythonBaseUrl}/api/esr/evento-financeiro`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "X-ESR-Internal-Token": esrToken,
              },
              body: JSON.stringify({
                user_id,
                evento: "PAYMENT_APPROVED",
                payload: {
                  source: "mercadopago",
                  payment_id: String(paymentId),
                  status: "approved",
                  plano,
                  periodo,
                  valor: valorPago,
                  moeda,
                  data_inicio: persistencia.data_inicio,
                  data_fim: persistencia.data_fim,
                  renovacao_acumulada: persistencia.renovacao_acumulada,
                  external_reference: externalReference,
                },
              }),
              cache: "no-store",
              signal: AbortSignal.timeout(1500),
            }
          );

          if (!esrResponse.ok) {
            console.warn("[ESR] Runtime respondeu:", esrResponse.status);
          }
        } else {
          console.warn("[ESR] Configuração ausente; pagamento preservado.");
        }
      } catch (esrError) {
        console.warn("[ESR] Falha observacional; pagamento preservado:", esrError);
      }
    }

    console.log("[MP_WEBHOOK] Pagamento processado.", {
      paymentId: String(paymentId),
      user_id,
      plano,
      periodo,
      idempotente: persistencia.idempotente,
      assinatura_atualizada: persistencia.assinatura_atualizada,
      renovacao_acumulada: persistencia.renovacao_acumulada,
      data_inicio: persistencia.data_inicio,
      data_fim: persistencia.data_fim,
      duracao_ms: Date.now() - startTime,
    });

    return NextResponse.json({
      ok: true,
      status: "approved",
      payment_id: String(paymentId),
      plano,
      idempotente: persistencia.idempotente,
      assinatura_atualizada: persistencia.assinatura_atualizada,
      renovacao_acumulada: persistencia.renovacao_acumulada,
      data_inicio: persistencia.data_inicio,
      data_fim: persistencia.data_fim,
    });
  } catch (error: unknown) {
    console.error("[MP_WEBHOOK] Falha no processamento:", error);

    // 500 sinaliza falha e permite que o provedor tente novamente.
    return NextResponse.json(
      { ok: false, error: "webhook_processing_failed" },
      { status: 500 }
    );
  }
}

// ============================================================
// GET — VERIFICAÇÃO OPERACIONAL
// ============================================================

export async function GET() {
  return NextResponse.json({
    ok: true,
    endpoint: "mercadopago_webhook",
    status: "alive",
  });
}
