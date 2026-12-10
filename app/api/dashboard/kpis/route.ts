// app/api/dashboard/kpis/route.ts
// Next.js 16 + TypeScript strict

import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";

export const runtime = "nodejs";

export async function GET() {
  try {
    const operationalAccess = await requireNonRtvOperationalAccess();

    if (operationalAccess.allowed === false) {
      return NextResponse.json(
        { error: operationalAccess.reason },
        { status: operationalAccess.status, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    // Admin Master conserva a visão consolidada; produtores consultam somente o próprio tenant.
    const scopeByUser = (query: any) =>
      operationalAccess.actor === "admin_master"
        ? query
        : query.eq("user_id", operationalAccess.userId);

    // Total de animais
    const { count: totalAnimais } = await scopeByUser(
      supabase.from("animais").select("*", { count: "exact", head: true })
    );

    // Peso médio
    const { data: pesoData } = await scopeByUser(
      supabase.from("animais").select("peso")
    );

    const pesoMedio =
      pesoData && pesoData.length > 0
        ? (
            pesoData.reduce(
              (s: number, a: { peso: number | null }) => s + (a.peso || 0),
              0
            ) / pesoData.length
          ).toFixed(2)
        : "0";

    // Ganho médio diário
    const { data: ganhoData } = await scopeByUser(
      supabase.from("animais").select("ganho_medio_dia")
    );

    const ganhoMedio =
      ganhoData && ganhoData.length > 0
        ? (
            ganhoData.reduce(
              (s: number, a: { ganho_medio_dia: number | null }) => s + (a.ganho_medio_dia || 0),
              0
            ) / ganhoData.length
          ).toFixed(2)
        : "0";

    // Custo médio
    const { data: custoData } = await scopeByUser(
      supabase.from("animais").select("custo_medio")
    );

    const custoMedio =
      custoData && custoData.length > 0
        ? (
            custoData.reduce(
              (s: number, a: { custo_medio: number | null }) => s + (a.custo_medio || 0),
              0
            ) / custoData.length
          ).toFixed(2)
        : "0";

    return NextResponse.json({
      totalAnimais: totalAnimais || 0,
      pesoMedio,
      ganhoMedio,
      custoMedio,
    });
  } catch (err) {
    console.error("Erro KPIs:", err);
    return NextResponse.json(
      { error: "Erro ao buscar KPIs" },
      { status: 500 }
    );
  }
}
