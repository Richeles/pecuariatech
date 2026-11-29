import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
// app/api/financeiro/profissional/route.ts
// PecuariaTech — Financeiro Profissional
//
// Runtime estabilizado:
// ✔ Next.js 16
// ✔ Supabase SSR cookie-first
// ✔ Equação Y
// ✔ Regra Z
// ✔ Fail-safe
// ✔ Runtime resiliente
// ✔ Sem cookies legacy
// ✔ Sem get/set/remove
// ✔ Sem getAll manual
//
// Arquitetura oficial:
// createSSRClient centralizado

import {
  NextResponse,
} from "next/server";

import {
  createSSRClient,
} from "@/app/lib/supabase/server";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";

export const runtime =
  "nodejs";

export const dynamic =
  "force-dynamic";

/* =====================================================
   TYPES
===================================================== */

type FinanceiroRow = {
  user_id: string;
  categoria: string;
  tipo: string;
  qt: number;
  total: number | string;
};

type ResponseOK = {

  ok: true;

  rows:
    FinanceiroRow[];

  ts: string;
};

/* =====================================================
   JSON
===================================================== */

function json(
  data: any,
  status = 200
) {

  return NextResponse.json(
    data,
    {
      status,

      headers: {
        "Cache-Control":
          "no-store",
      },
    }
  );
}

/* =====================================================
   GET
===================================================== */

export async function GET(request: Request) {

  try {

        const rtvAuthorization = await requireNonRtvOperationalAccess();

    if (rtvAuthorization.allowed === false) {
      return Response.json(
        { ok: false, error: rtvAuthorization.reason },
        {
          status: rtvAuthorization.status,
          headers: { "Cache-Control": "private, no-store" },
        }
      );
    }

/* ==========================================
       SSR CLIENT
    ========================================== */

    const supabase =
      await createSSRClient();

    /* ==========================================
       AUTH
    ========================================== */

    const {

      data: {
        user,
      },

      error: authError,

    } =
      await supabase
        .auth
        .getUser();

    /* ==========================================
       REGRA Z
    ========================================== */

    if (
      authError ||
      !user
    ) {

      return json(

        {

          ok: false,

          reason:
            "no_session",
        },

        401
      );
    }

    /* ==========================================
       QUERY
    ========================================== */

    const acessoPlano = await requireBenefitSSR("financeiro_profissional", request);

    if (!acessoPlano.allowed) {
      return json(
        { ok: false, reason: acessoPlano.reason },
        acessoPlano.httpStatus
      );
    }
    const {

      data,

      error,

    } =
      await supabase

        .from(
          "financeiro_profissional_view"
        )

        .select("*")

        .eq(
          "user_id",
          user.id
        )

        .order("categoria", { ascending: true }).order("tipo", { ascending: true });

    /* ==========================================
       DB ERROR
    ========================================== */

    if (error) {

      return json(

        {

          ok: false,

          reason:
            "db_error",

          message:
            error.message,
        },

        500
      );
    }

    /* ==========================================
       PAYLOAD
    ========================================== */

    const payload:
      ResponseOK = {

      ok: true,

      rows:
        (data ??
          []) as FinanceiroRow[],

      ts:
        new Date()
          .toISOString(),
    };

    /* ==========================================
       SUCCESS
    ========================================== */

    return json(
      payload
    );

  } catch (
    e: any
  ) {

    /* ==========================================
       FAIL SAFE
    ========================================== */

    return json(

      {

        ok: false,

        reason:
          "internal_error",

        message:
          e?.message ??
          "unknown",
      },

      500
    );
  }
}
