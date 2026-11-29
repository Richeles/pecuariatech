import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import {
  NextResponse,
} from "next/server";

import {
  getFinanceiroSnapshot,
} from "@/app/services/financeiro/getFinanceiroSnapshot";

import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";

export const runtime =
  "nodejs";

export const dynamic =
  "force-dynamic";

/* =====================================================
   GET
===================================================== */

export async function GET(request: Request) {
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

const gate = await requireBenefitSSR("financeiro", request);

  if (!gate.allowed) {
    return NextResponse.json(
      {
        success: false,
        data: null,
        meta: {
          normalized: true,
          timestamp: new Date().toISOString(),
        },
        error: gate.reason,
      },
      {
        status: gate.httpStatus,
        headers: {
          "Cache-Control": "private, no-store",
        },
      }
    );
  }

  const response =
    await getFinanceiroSnapshot();

  return NextResponse.json(
    response
  );
}
