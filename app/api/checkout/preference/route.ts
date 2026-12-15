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
import { periodoComercial } from "@/app/lib/planos/ofertas-comerciais";
import { consultarOfertasComerciais } from "@/app/services/planos/consultarOfertasComerciais";
import { isRtvRestricted } from "@/app/lib/rtv-membership";
import { assinarOfertaCheckout } from "@/app/lib/promocoes/ofertaCheckout";

import {
  createServerClient,
} from "@supabase/ssr";

import MercadoPagoConfig, {
  Preference,
} from "mercadopago";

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

    if (await isRtvRestricted(supabase, user.id)) {
      return NextResponse.json(
        { ok: false, error: "rtv_operational_access_denied" },
        { status: 403 },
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

    const MP_TOKEN =
      process.env
        .MERCADOPAGO_ACCESS_TOKEN;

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
      !Object.hasOwn(PLANOS, plano)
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
      !periodoComercial(periodo)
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

    const catalogo = await consultarOfertasComerciais(plano);
    const oferta = catalogo[plano]?.[periodo];
    if (!oferta) throw new Error("invalid_plan_price");

    const { precoBaseCentavos, precoFinalCentavos, promocao } = oferta;
    const referencia = `${user_id}|${plano}|${periodo}`;
    const fimPromocao = promocao ? new Date(promocao.dataFim) : null;

    // A oferta é recalculada no servidor. O valor exibido só detecta uma oferta desatualizada.
    if (
      (body?.preco_exibido_centavos !== undefined &&
        body.preco_exibido_centavos !== precoFinalCentavos) ||
      (fimPromocao && fimPromocao.getTime() <= Date.now())
    ) {
      return NextResponse.json(
        {
          ok: false,
          error: "oferta_atualizada",
          message: "O preço ou a promoção mudou. Consulte os planos novamente antes de pagar.",
        },
        { status: 409 },
      );
    }

    const segredo = process.env.MERCADOPAGO_WEBHOOK_SECRET;
    if (promocao && !segredo && process.env.VERCEL_ENV === "production") {
      throw new Error("promotion_checkout_unavailable");
    }
    const assinaturaOferta = promocao && segredo
      ? assinarOfertaCheckout({
          referencia,
          campanhaId: promocao.id,
          aplicadaEm: promocao.validadoEm,
          desconto: promocao.desconto,
          baseCentavos: precoBaseCentavos,
          finalCentavos: precoFinalCentavos,
        }, segredo)
      : null;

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

    const webhookUrl =
      process.env
        .WEBHOOK_PUBLIC_URL ||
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

      ...(promocao && fimPromocao ? {
        expires: true,
        expiration_date_from: promocao.validadoEm,
        expiration_date_to: fimPromocao.toISOString(),
      } : {}),

      metadata: {
        user_id,
        plano,
        periodo,
        promocao_id: promocao?.id ?? null,
        desconto_percentual: promocao?.desconto ?? 0,
        promocao_aplicada_em: promocao?.validadoEm ?? null,
        preco_base_centavos: precoBaseCentavos,
        preco_final_centavos: precoFinalCentavos,
        ...(assinaturaOferta ? { promocao_assinatura: assinaturaOferta } : {}),
      },

      external_reference: referencia,

      back_urls: {
        success: successUrl,
        failure: failureUrl,
        pending: pendingUrl,
      },
      auto_return: "approved",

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
