import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(req: NextRequest) {
  try {
    const access = await requireNonRtvOperationalAccess();
    if ("reason" in access) return json({ ok: false, error: access.reason }, access.status);
    const benefit = await requireBenefitSSR("cfo", req);
    if (!benefit.allowed) return json({ ok: false, error: benefit.reason }, benefit.httpStatus);
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return json({ ok: false, error: "financial_source_unavailable" }, 503);
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db.from("financeiro_mensal_view")
      .select("periodo,receita_total,custo_total,resultado_operacional")
      .eq("user_id", access.userId).order("periodo", { ascending: false }).limit(12);
    if (error) return json({ ok: false, error: "financial_source_unavailable" }, 503);
    if (!data?.length) return json({ ok: false, error: "financial_data_unavailable" }, 404);
    const values = data.map(row => [row.receita_total, row.custo_total, row.resultado_operacional].map(v =>
      v === null || v === undefined || v === "" ? NaN : Math.round(Number(v) * 100)));
    if (values.some(row => row.some(v => !Number.isSafeInteger(v)))) return json({ ok: false, error: "financial_data_invalid" }, 503);
    const totals = values.reduce((sum, row) => sum.map((v, i) => v + row[i]), [0, 0, 0]);
    if (!totals.every(Number.isSafeInteger)) return json({ ok: false, error: "financial_data_invalid" }, 503);
    const [receita, despesa, lucro] = totals.map(v => v / 100);
    return json({ ok: true, runtime: "CFO_RUNTIME_AI", ai: {
      runtime: "CFO_RUNTIME_AI",
      diagnostico: { receita, despesa, lucro, risco: "não avaliado",
        meses_analisados: data.length,
        advisory: ["Resultado calculado exclusivamente a partir dos períodos registrados. Não constitui comprovação de liquidação bancária.", "Risco financeiro não classificado sem evidências adicionais."],
        fonte: "financeiro_mensal_view", natureza: "resultado_operacional_registrado",
        periodos: data.map(row => row.periodo) }
    } });
  } catch {
    return json({ ok: false, error: "internal_runtime_error" }, 500);
  }
}
