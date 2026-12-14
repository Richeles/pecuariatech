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
import { campanhaAplica, precoComDescontoCentavos } from "@/app/lib/promocoes/campanha";
import { assinarOfertaCheckout } from "@/app/lib/promocoes/ofertaCheckout";
import { resolverAmbienteMercadoPago, resolverLinkCheckout } from "@/app/lib/mercadopago/ambiente";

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

function safeOrigin(
  req: NextRequest
): string {
  const configured =
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    req.headers.get("origin") ||
    "https://www.pecuariatech.com";

  const fallback =
    "https://www.pecuariatech.com";

  try {
    const url = new URL(configured);

    if (
      process.env.NODE_ENV ===
        "production" &&
      url.protocol !== "https:"
    ) {
      return fallback;
    }

    url.pathname =
      url.pathname.replace(
        /\/+$/,
        ""
      );

    return (
      url.origin +
      (url.pathname || "")
    );
  } catch {
    return fallback;
  }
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
  const supabaseUrl =
    process.env
      .NEXT_PUBLIC_SUPABASE_URL;

  const serviceRoleKey =
    process.env
      .SUPABASE_SERVICE_ROLE_KEY;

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
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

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

  const instanteValidacao = new Date();
  if (!campanha || !campanhaAplica(campanha, plano, periodo, instanteValidacao.getTime())) {
    return null;
  }

  return {
    id: String(campanha.id),
    desconto: Number(campanha.desconto),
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
    /* ==========================================
       AUTENTICAÇÃO SSR
    ========================================== */

    const supabaseUrl =
      process.env
        .NEXT_PUBLIC_SUPABASE_URL;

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

    const ambiente = resolverAmbienteMercadoPago();

    if (!ambiente.token) {
      return NextResponse.json({
        ok: false,
        error: "mercadopago_access_token_nao_resolvido",
      }, { status: 503 });
    }

    const origin = ambiente.producao ? safeOrigin(req) : ambiente.origemTeste;
    if (!origin || !ambiente.bancoConfigurado) {
      return NextResponse.json({
        ok: false,
        error: "mercadopago_ambiente_teste_incompleto",
      }, { status: 503 });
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

    const precoFinalCentavos = precoComDescontoCentavos(precoBaseCentavos, promocao?.desconto ?? 0);
    const referencia = `${user_id}|${plano}|${periodo}`;
    let assinaturaOferta: string | undefined;

    if (promocao) {
      const segredo = process.env.MERCADOPAGO_WEBHOOK_SECRET;
      if (!segredo) throw new Error("promotion_checkout_unavailable");

      assinaturaOferta = assinarOfertaCheckout({
        referencia,
        campanhaId: promocao.id,
        aplicadaEm: promocao.validadoEm,
        desconto: promocao.desconto,
        baseCentavos: precoBaseCentavos,
        finalCentavos: precoFinalCentavos,
      }, segredo);
    }

    const preco = precoFinalCentavos / 100;

    /* ==========================================
       URLS DE RETORNO
    ========================================== */

    const successUrl =
      new URL(
        "/checkout/confirmacao",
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

    const webhookUrl = (ambiente.producao && process.env.WEBHOOK_PUBLIC_URL) ||
      `${origin}/api/webhook/mercadopago`;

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
        accessToken: ambiente.token,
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
        ...(assinaturaOferta ? { promocao_assinatura: assinaturaOferta } : {}),
        preco_base_centavos: precoBaseCentavos,
        preco_final_centavos: precoFinalCentavos,
      },

      external_reference: referencia,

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

    const checkoutUrl = result ? resolverLinkCheckout(ambiente.producao, result) : undefined;
    if (!checkoutUrl) {
      throw new Error("mercadopago_init_point_missing");
    }

    return NextResponse.json({
      ok: true,
      provider: "mercadopago",
      init_point: checkoutUrl,
      sandbox_init_point:
        result.sandbox_init_point,
      plano,
      periodo,
      preco,
    });
  } catch (
    err: unknown
  ) {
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
