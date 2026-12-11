import { NextRequest, NextResponse } from "next/server";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";
import { getPastagemSnapshot } from "@/app/api/pastagem/_lib";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const privateHeaders = {
  "Cache-Control": "private, no-store",
};

export async function GET(request: NextRequest) {
  const authorization = await requireNonRtvOperationalAccess();

  if (authorization.allowed === false) {
    return NextResponse.json(
      { ok: false, error: authorization.reason },
      { status: authorization.status, headers: privateHeaders }
    );
  }

  const planGate = await requireBenefitSSR("pastagem", request);

  if (!planGate.allowed) {
    return NextResponse.json(
      { ok: false, error: planGate.reason },
      { status: planGate.httpStatus, headers: privateHeaders }
    );
  }

  try {
    const snapshot = await getPastagemSnapshot(authorization.userId);

    return NextResponse.json(
      { ok: true, ...snapshot },
      { headers: privateHeaders }
    );
  } catch (error) {
    console.error(
      "[PASTAGEM][STATUS] Falha na leitura do snapshot:",
      error instanceof Error ? error.message : "unknown_error"
    );

    return NextResponse.json(
      {
        ok: false,
        error: "pasture_data_unavailable",
      },
      { status: 503, headers: privateHeaders }
    );
  }
}
