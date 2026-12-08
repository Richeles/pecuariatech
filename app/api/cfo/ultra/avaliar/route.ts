import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";
import { getCfoUltraEvaluation } from "@/app/services/financeiro/getCfoUltraEvaluation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function serverSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!url || !serviceRoleKey) {
    throw new Error("supabase_server_config_missing");
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export async function GET(request: NextRequest) {
  const access = await requireNonRtvOperationalAccess();

  if (access.allowed === false) {
    return NextResponse.json(
      { ok: false, error: access.reason },
      {
        status: access.status,
        headers: { "Cache-Control": "private, no-store" },
      }
    );
  }

  const planGate = await requireBenefitSSR("cfo_ultra", request);
  if (!planGate.allowed) {
    return NextResponse.json(
      { ok: false, error: planGate.reason },
      {
        status: planGate.httpStatus,
        headers: { "Cache-Control": "private, no-store" },
      }
    );
  }

  try {
    const evaluation = await getCfoUltraEvaluation(
      serverSupabase(),
      access.userId
    );

    return NextResponse.json(
      {
        ok: true,
        sistema: "PecuariaTech CFO Ultra",
        ...evaluation,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    const reason =
      error instanceof Error ? error.message : "cfo_ultra_runtime_unavailable";
    console.error("[CFO_ULTRA][API]", reason);

    return NextResponse.json(
      {
        ok: false,
        status: "unavailable",
        error: "Não foi possível consultar a fonte financeira oficial.",
        source: "public.vw_financeiro_resumo",
      },
      { status: 503, headers: { "Cache-Control": "private, no-store" } }
    );
  }
}
