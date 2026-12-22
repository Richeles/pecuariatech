// app/api/cfo/indicadores/route.ts
// PecuariaTech CFO — Indicadores Financeiros
// Fonte Y: financeiro_mensal_view, sempre limitada ao escopo do usuário autorizado.

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function GET(req: NextRequest) {
  try {
    const access = await requireNonRtvOperationalAccess();

    if ("reason" in access) {
      return json({ erro: access.reason }, access.status);
    }

    const benefit = await requireBenefitSSR("cfo", req);
    if (!benefit.allowed) return json({ erro: benefit.reason }, benefit.httpStatus);

    const { searchParams } = new URL(req.url);
    const requestedUserId = searchParams.get("user_id");
    const userId = access.actor === "admin_master"
      ? requestedUserId
      : access.userId;

    if (
      access.actor !== "admin_master" &&
      requestedUserId &&
      requestedUserId !== access.userId
    ) {
      return json({ erro: "user_scope_forbidden" }, 403);
    }

    if (!userId) {
      return json({ erro: "user_id_required" }, 400);
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceKey) {
      return json({ erro: "Configuração Supabase ausente" }, 503);
    }

    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });

    const { data, error } = await supabase
      .from("financeiro_mensal_view")
      .select("mes_referencia:periodo,receita_bruta:receita_total,despesas_operacionais:custo_total,resultado_operacional")
      .eq("user_id", userId)
      .order("periodo", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error("[CFO][Indicadores] Falha na consulta:", error);
      return json({ erro: "Falha ao obter indicadores" }, 500);
    }

    if (!data) {
      return json({ erro: "Indicadores não encontrados para este usuário" }, 404);
    }

    const receita = Number(data.receita_bruta ?? 0);
    const despesas = Number(data.despesas_operacionais ?? 0);
    const resultado = Number(data.resultado_operacional ?? 0);

    if (![receita, despesas, resultado].every(Number.isFinite)) {
      return json({ erro: "Indicadores financeiros inválidos na fonte" }, 500);
    }

    const margem = receita > 0
      ? Number(((resultado / receita) * 100).toFixed(2))
      : null;

    return json({
      mes: typeof data.mes_referencia === "string" && /^\d{4}-\d{2}$/.test(data.mes_referencia) ? data.mes_referencia + "-01" : data.mes_referencia,
      receita,
      despesas,
      resultado,
      margem_percentual: margem,
    });
  } catch (err) {
    console.error("[CFO][Indicadores] Erro interno:", err);
    return json({ erro: "Erro interno" }, 500);
  }
}
