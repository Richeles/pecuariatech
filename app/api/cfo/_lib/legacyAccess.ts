import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";

export function legadoJson(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

// Rotas legadas nunca consultam uma DRE global nem aceitam titular fornecido por cliente.
export async function acessoLegadoCfo(request: Request) {
  const access = await requireNonRtvOperationalAccess();
  if ("reason" in access) return { ok: false as const, response: legadoJson({ erro: access.reason }, access.status) };
  const requested = new URL(request.url).searchParams.get("user_id");
  if (requested && requested !== access.userId) return { ok: false as const, response: legadoJson({ erro: "user_scope_forbidden" }, 403) };
  const benefit = await requireBenefitSSR("cfo", request);
  if (!benefit.allowed) return { ok: false as const, response: legadoJson({ erro: benefit.reason }, benefit.httpStatus) };
  return { ok: true as const, userId: access.userId, actor: access.actor };
}

export async function historicoTitular(userId: string, limite: number) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) throw new Error("cfo_source_unavailable");
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const { data, error } = await db.from("financeiro_mensal_view")
    .select("periodo,receita_total,custo_total,resultado_operacional")
    .eq("user_id", userId)
    .order("periodo", { ascending: false })
    .limit(limite);
  if (error) throw new Error("cfo_source_unavailable");
  return (data ?? []).map(row => ({
    mes_referencia: typeof row.periodo === "string" && /^\d{4}-\d{2}$/.test(row.periodo) ? row.periodo + "-01" : row.periodo,
    receita_bruta: row.receita_total,
    despesas_operacionais: row.custo_total,
    resultado_operacional: row.resultado_operacional,
  }));
}
