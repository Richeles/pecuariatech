import {
  NextResponse,
} from "next/server";

import {
  getFinanceiroSnapshot,
} from "@/app/services/financeiro/getFinanceiroSnapshot";

import {
  requireBenefitSSR,
} from "@/app/lib/getStatusPlanoSSR";

export const runtime =
  "nodejs";

export const dynamic =
  "force-dynamic";

/* =====================================================
   GET
===================================================== */

export async function GET(request: Request) {
  const gate = await requireBenefitSSR("financeiro", request);

  if (!gate.allowed) {
    return NextResponse.json(
      {
        ok: false,
        reason: gate.reason,
      },
      { status: gate.httpStatus }
    );
  }

  const response = await getFinanceiroSnapshot();

  return NextResponse.json(response, {
    headers: { "Cache-Control": "no-store" },
  });
}