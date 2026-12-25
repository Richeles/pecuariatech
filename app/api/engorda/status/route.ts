import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
export async function GET(req: NextRequest) {
  const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers });
  try {
    const access = await requireNonRtvOperationalAccess();
    if ("reason" in access) return reply({ ok: false, ativo: false, reason: access.reason }, access.status);
    const gate = await requireBenefitSSR("engorda_base", req);
    if (!gate.allowed) return reply({ ok: false, ativo: false, reason: gate.reason }, gate.httpStatus);
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return reply({ ok: false, ativo: false, reason: "source_unavailable" }, 503);
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const n = Number(req.nextUrl.searchParams.get("limit") ?? 60);
    const limit = Number.isFinite(n) ? Math.max(1, Math.min(200, Math.floor(n))) : 60;
    const rows = await db.from("engorda_animais")
      .select("id,animal_id,engorda_id,data_entrada,data_saida,peso_entrada_kg,peso_saida_kg,sistema_manejo", { count: "exact" })
      .eq("user_id", access.userId).order("id").limit(limit);
    if (rows.error) return reply({ ok: false, ativo: false, reason: "source_unavailable" }, 503);
    const data = (rows.data ?? []).map(r => ({
      animal_id: r.animal_id, engorda_id: r.engorda_id, sistema_engorda: r.sistema_manejo,
      data_entrada: r.data_entrada, data_saida: r.data_saida,
      peso_entrada_kg: r.peso_entrada_kg, peso_saida_kg: r.peso_saida_kg,
      peso_kg_atual: null, peso_alvo_kg: null, gmd_kg_dia: null,
      custo_rs_dia: null, risco_operacional: null, dias_ate_alvo: null,
      alerta_status: null, brinco: null, raca: null, sexo: null,
      movimentacao_local: null, piquete_nome: null, tipo_pasto: null, capacidade_ua: null,
    }));
    return reply({ ok: true, ativo: true, source: "engorda_animais",
      user: { id: access.userId }, filters: { limit }, total: rows.count,
      evidence_status: data.length ? "partial" : "pending_associations", data });
  } catch {
    return reply({ ok: false, ativo: false, reason: "source_unavailable" }, 503);
  }
}
