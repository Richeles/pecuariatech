/* =====================================================
   app/api/checkout/preference/route.ts
   PecuariaTech - Checkout Runtime Premium
   Equação Y + Regra Z + Runtime SaaS Seguro
   Validação do usuário via cookie SSR
===================================================== */

import {
  NextRequest,
  NextResponse,
} from "next/server";

import { cookies } from "next/headers";

import {
  createServerClient,
} from "@supabase/ssr";

import MercadoPagoConfig, {
  Preference,
} from "mercadopago";
import * as Sentry from "@sentry/nextjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* =====================================================
   PLANOS
===================================================== */

const PLANOS = {
  basico: {
    titulo: "Plano Básico",
  },

  profissional: {
    titulo: "Plano Profissional",
  },

  ultra: {
    titulo: "Plano Ultra",
  },

  empresarial: {
    titulo: "Plano Empresarial",
  },

  premium_dominus: {
    titulo: "Premium Dominus 360°",
  },
} as const;

const PLANO_ALIAS: Record<
  string,
  keyof typeof PLANOS
> = {
  basico: "basico",
  profissional: "profissional",
  ultra: "ultra",
  empresarial: "empresarial",
  dominus: "premium_dominus",
  premium_dominus: "premium_dominus",
};

/* =====================================================
   HELPERS
===================================================== */

function n(value: unknown): number {
  const numberValue = Number(value);

  return Number.isFinite(numberValue)
    ? numberValue
    : 0;
}

function getVercelEnvironment(): "production" | "preview" | "development" {
  const value = process.env.VERCEL_ENV;
  return value === "production" || value === "preview" ? value : "development";
}

function validateCheckoutEnvironment(): string | null {
  const environment = getVercelEnvironment();
  const branch = process.env.VERCEL_GIT_COMMIT_REF ?? "";

  // Preview com checkout só pode usar o ambiente isolado da branch de homologação.
  if (environment === "preview" && branch !== "homologacao") {
    return "preview_checkout_restricted_to_homologacao";
  }

  return null;
}

function safeOrigin(req: NextRequest): string {
  const environment = getVercelEnvironment();

  if (environment === "preview") {
    const branch = process.env.VERCEL_GIT_COMMIT_REF ?? "";
    const deploymentHost = process.env.VERCEL_URL;

    if (branch !== "homologacao" || !deploymentHost) {
      throw new Error("preview_origin_not_isolated");
    }

    return new URL(`https://${deploymentHost}`).origin;
  }

  if (environment === "development") {
    return req.nextUrl.origin;
  }

  const configured =
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "https://www.pecuariatech.com";

  const url = new URL(configured);
  if (url.protocol !== "https:") {
    throw new Error("production_origin_must_use_https");
  }

  return url.origin;
}

function getServerSupabaseUrl(): string | null {
  return process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || null;
}

function getServerSupabaseKey(): string | null {
  return process.env.SUPABASE_SERVICE_ROLE_KEY || null;
}

function getMercadoPagoAccessToken(): string | null {
  return getVercelEnvironment() === "production"
    ? process.env.MERCADOPAGO_ACCESS_TOKEN || null
    : process.env.MERCADOPAGO_ACCESS_TOKEN_TESTE || null;
}

/* =====================================================
   PREÇO OFICIAL
   Y = planos_precos
===================================================== */

async function getPriceFromDatabase(
  plano: string,
  periodo:
    | "mensal"
    | "trimestral"
    | "anual"
): Promise<number> {
  const supabaseUrl = getServerSupabaseUrl();
  const serviceRoleKey = getServerSupabaseKey();

  if (
    !supabaseUrl ||
    !serviceRoleKey
  ) {
    throw new Error(
      "supabase_env_missing"
    );
  }

  const response =
    await fetch(
      `${supabaseUrl}/rest/v1/planos_precos?select=preco_mensal,preco_trimestral,preco_anual,ativo&plano_codigo=eq.${encodeURIComponent(
        plano
      )}&ativo=eq.true`,
      {
        method: "GET",

        headers: {
          apikey:
            serviceRoleKey,

          Authorization:
            `Bearer ${serviceRoleKey}`,
        },

        cache: "no-store",
      }
    );

  if (!response.ok) {
    throw new Error(
      `planos_precos_http_${response.status}`
    );
  }

  const rows =
    await response.json();

  const row =
    Array.isArray(rows)
      ? rows[0]
      : null;

  if (!row) {
    throw new Error(
      "plan_not_found"
    );
  }

  const preco =
    n(
      row[
        `preco_${periodo}`
      ]
    );

  if (preco <= 0) {
    throw new Error(
      "invalid_plan_price"
    );
  }

  return preco;
}


type PromocaoCheckout = {
  id: string;
  desconto: number;
  validadoEm: string;
};

async function getActivePromotionFromDatabase(
  plano: string,
  periodo: string
): Promise<PromocaoCheckout | null> {
  const supabaseUrl = getServerSupabaseUrl();
  const serviceRoleKey = getServerSupabaseKey();

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("supabase_env_missing");
  }

  const agora = new Date().toISOString();
  const url = new URL(`${supabaseUrl}/rest/v1/promocoes_comerciais`);

  url.searchParams.set(
    "select",
    "id,desconto,planos,periodos,data_inicio,data_fim"
  );
  url.searchParams.set("ativo", "eq.true");
  url.searchParams.set("data_inicio", `lte.${agora}`);
  url.searchParams.set("data_fim", `gte.${agora}`);
  url.searchParams.set("limit", "1");

  const response = await fetch(url.toString(), {
    method: "GET",
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
    },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`promotion_query_http_${response.status}`);
  }

  const rows = await response.json();
  const campanha = Array.isArray(rows) ? rows[0] : null;

  if (!campanha) return null;

  const desconto = Number(campanha.desconto);

  if (
    !campanha.id ||
    !Number.isInteger(desconto) ||
    (desconto < 0 || desconto > 75) ||
    !Array.isArray(campanha.planos) ||
    !Array.isArray(campanha.periodos) ||
    !campanha.planos.includes(plano) ||
    !campanha.periodos.includes(periodo) ||
    !campanha.data_inicio ||
    !campanha.data_fim
  ) {
    return null;
  }

  const inicio = new Date(campanha.data_inicio).getTime();
  const fim = new Date(campanha.data_fim).getTime();
  const instanteValidacao = new Date();
  const instante = instanteValidacao.getTime();

  if (
    !Number.isFinite(inicio) ||
    !Number.isFinite(fim) ||
    instante < inicio ||
    instante > fim
  ) {
    return null;
  }

  return {
    id: String(campanha.id),
    desconto,
    validadoEm: instanteValidacao.toISOString(),
  };
}
/* =====================================================
   POST
===================================================== */

export async function POST(
  req: NextRequest
) {
  try {
    const environmentError = validateCheckoutEnvironment();
    if (environmentError) {
      return NextResponse.json(
        { ok: false, error: environmentError },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }

    /* ==========================================
       AUTENTICAÇÃO SSR
    ========================================== */

    const supabaseUrl = getServerSupabaseUrl();

    const supabaseAnonKey =
      process.env
        .NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (
      !supabaseUrl ||
      !supabaseAnonKey
    ) {
      console.error(
        "[CHECKOUT] Missing Supabase env"
      );

      return NextResponse.json(
        {
          ok: false,
          error: "missing_env",
        },
        {
          status: 500,
        }
      );
    }

    const cookieStore =
      await cookies();

    const supabase =
      createServerClient(
        supabaseUrl,
        supabaseAnonKey,
        {
          cookies: {
            getAll() {
              return cookieStore.getAll();
            },

            setAll() {},
          },
        }
      );

    const {
      data: {
        user,
      },
      error: userError,
    } =
      await supabase.auth.getUser();

    if (
      userError ||
      !user
    ) {
      console.error(
        "[CHECKOUT] Usuário não autenticado:",
        userError
      );

      return NextResponse.json(
        {
          ok: false,
          error: "unauthorized",
          message:
            "Usuário não autenticado",
        },
        {
          status: 401,
        }
      );
    }

    const user_id =
      user.id;

    const email =
      user.email;

    console.log(
      "[CHECKOUT] Usuário autenticado:",
      {
        user_id,
        email,
      }
    );

    /* ==========================================
       MERCADO PAGO
    ========================================== */

    const MP_TOKEN = getMercadoPagoAccessToken();

    if (!MP_TOKEN) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "MERCADOPAGO_ACCESS_TOKEN ausente",
        },
        {
          status: 500,
        }
      );
    }

    /* ==========================================
       BODY
    ========================================== */

    const body =
      await req.json();

    const planoRecebido =
      String(
        body?.plano || ""
      ).toLowerCase();

    const periodo =
      String(
        body?.periodo || ""
      );

    const plano =
      PLANO_ALIAS[
        planoRecebido
      ];

    console.log(
      "[CHECKOUT]",
      {
        planoRecebido,
        plano,
        periodo,
        email,
      }
    );

    /* ==========================================
       VALIDAÇÃO
    ========================================== */

    if (
      !plano ||
      !PLANOS[plano]
    ) {
      return NextResponse.json(
        {
          ok: false,
          error: "Plano inválido",
        },
        {
          status: 400,
        }
      );
    }

    if (
      ![
        "mensal",
        "trimestral",
        "anual",
      ].includes(periodo)
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Período inválido",
        },
        {
          status: 400,
        }
      );
    }

    /* ==========================================
       PREÇO - FONTE ÚNICA
       Y = planos_precos
    ========================================== */

    const precoBase =
      await getPriceFromDatabase(
        plano,
        periodo as
          | "mensal"
          | "trimestral"
          | "anual"
      );

    const promocao =
      await getActivePromotionFromDatabase(plano, periodo);

    const promocaoAplicadaEm =
      promocao?.validadoEm ?? null;

    const precoBaseCentavos = Math.round(precoBase * 100);

    const precoFinalCentavos = promocao
      ? Math.round(
          precoBaseCentavos * (100 - promocao.desconto) / 100
        )
      : precoBaseCentavos;

    const preco = precoFinalCentavos / 100;

    /* ==========================================
       ORIGIN
    ========================================== */

    const origin =
      safeOrigin(req);

    /* ==========================================
       URLS DE RETORNO
    ========================================== */

    const successUrl =
      new URL(
        "/dashboard",
        `${origin}/`
      ).toString();

    const failureUrl =
      new URL(
        "/planos",
        `${origin}/`
      ).toString();

    const pendingUrl =
      new URL(
        "/planos",
        `${origin}/`
      ).toString();

    const environment = getVercelEnvironment();
    const webhookUrl =
      environment === "development"
        ? `${origin}/api/webhook/mercadopago`
        : process.env.WEBHOOK_PUBLIC_URL ||
          `${origin}/api/webhook/mercadopago`;

    const parsedWebhookUrl = new URL(webhookUrl);
    if (
      parsedWebhookUrl.pathname.replace(/\/+$/, "") !==
      "/api/webhook/mercadopago"
    ) {
      throw new Error("mercadopago_webhook_url_invalid");
    }

    if (process.env.VERCEL_ENV === "preview") {
      const allowedHosts = [
        process.env.VERCEL_URL,
        process.env.VERCEL_BRANCH_URL,
      ].filter((value): value is string => Boolean(value));
      if (!allowedHosts.includes(parsedWebhookUrl.host)) {
        throw new Error("preview_webhook_host_not_isolated");
      }
    }

    console.log(
      "[CHECKOUT_URLS]",
      {
        origin,
        successUrl,
        failureUrl,
        pendingUrl,
        webhookUrl,
      }
    );

    /* ==========================================
       MERCADO PAGO
    ========================================== */

    const mp =
      new MercadoPagoConfig({
        accessToken: MP_TOKEN,
      });

    const preference =
      new Preference(mp);

    const preferenceBody = {
      items: [
        {
          id:
            `${plano}_${periodo}`,

          title:
            `${PLANOS[plano].titulo} - ${periodo}`,

          description:
            `Assinatura ${PLANOS[plano].titulo}`,

          quantity: 1,

          currency_id: "BRL",

          unit_price:
            precoFinalCentavos / 100,
        },
      ],

      payer: {
        email,
      },

      metadata: {
        user_id,
        plano,
        periodo,
        promocao_id: promocao?.id ?? null,
        desconto_percentual: promocao?.desconto ?? 0,
        promocao_aplicada_em: promocaoAplicadaEm,
        preco_base_centavos: precoBaseCentavos,
        preco_final_centavos: precoFinalCentavos,
      },

      external_reference:
        `${user_id}|${plano}|${periodo}`,

      back_urls: {
        success: successUrl,
        failure: failureUrl,
        pending: pendingUrl,
      },

      notification_url:
        webhookUrl,
    };

    const result =
      await preference.create({
        body: preferenceBody,
      });

    if (
      !result?.init_point
    ) {
      throw new Error(
        "mercadopago_init_point_missing"
      );
    }

    return NextResponse.json({
      ok: true,
      provider: "mercadopago",
      init_point:
        result.init_point,
      sandbox_init_point:
        result.sandbox_init_point,
      plano,
      periodo,
      preco,
    });
  } catch (
    err: unknown
  ) {
    Sentry.captureException(err, {
      tags: {
        integration: "mercadopago",
        stage: "checkout_preference",
        environment: process.env.VERCEL_ENV ?? "development",
      },
    });

    console.error(
      "[CHECKOUT_RUNTIME]",
      err
    );

    return NextResponse.json(
      {
        ok: false,
        error:
          "checkout_runtime_error",
        detalhe:
          err instanceof Error
            ? err.message
            : String(err),
      },
      {
        status: 500,
      }
    );
  }
}
