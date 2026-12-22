import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
// CFO — Decisão mais recente
// Fonte Y

import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {

    // MPVEC_RTV_OPERATIONAL_GUARD: GET
    const operationalAccess = await requireNonRtvOperationalAccess();
    if ("reason" in operationalAccess) {
      return NextResponse.json(
        { ok: false, error: operationalAccess.reason },
        {
          status: operationalAccess.status,
          headers: { "Cache-Control": "private, no-store" },
        }
      );
    }
    const gate = await requireBenefitSSR("cfo", request);
    if (!gate.allowed) return NextResponse.json({ ok: false, error: gate.reason }, {
      status: gate.httpStatus,
      headers: { "Cache-Control": "private, no-store" },
    });
    const supabase = createClient(
      (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL)!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
    );

    const baseQuery = supabase
      .from("cfo_decisoes")
      .select("*");

    const scopedQuery = operationalAccess.actor === "admin_master"
      ? baseQuery
      : baseQuery.eq("user_id", operationalAccess.userId);

    const { data, error } = await scopedQuery
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error("[CFO_LATEST]", error.code);
      return NextResponse.json({ erro: "Erro interno" }, { status: 500 });
    }

    return NextResponse.json({ decisao: data }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("Erro decisão CFO:", err instanceof Error ? err.name : "unknown");
    return NextResponse.json({ erro: "Erro interno" }, { status: 500 });
  }
}
