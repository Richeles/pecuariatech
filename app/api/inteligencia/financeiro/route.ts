import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { NextResponse } from "next/server";
import { inteligenciaFinanceiro } from "@/app/lib/inteligencia/engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = {
  "Cache-Control": "private, no-store",
  Pragma: "no-cache",
};

function unavailable(error: string) {
  return {
    ok: false,
    domain: "financeiro",
    ts: new Date().toISOString(),
    degraded: true,
    data_status: "unavailable" as const,
    source: "public.financeiro_basico_view" as const,
    periodo: null,
    updated_at: null,
    kpis: {
      receita_total: null,
      custos_totais: null,
      resultado_operacional: null,
      margem_operacional_pct: null,
    },
    sinais: [],
    plano_acao: [],
    resumo_executivo:
      "A consulta do CFO não pôde ser concluída. Nenhum valor foi substituído por zero.",
    metadata: {
      runtime: "pecuariatech-cfo-ultra-runtime",
      analytics_ready: false,
      python_ready: false as const,
      source: "public.financeiro_basico_view",
      limitations: [
        "Caixa e dívida não fazem parte do snapshot consumido por este motor.",
        "Não há série histórica disponível neste snapshot.",
      ],
    },
    error,
  };
}

export async function GET() {
  try {
    const operationalAccess = await requireNonRtvOperationalAccess();

    if ("reason" in operationalAccess) {
      return NextResponse.json(
        { ok: false, error: operationalAccess.reason },
        { status: operationalAccess.status, headers }
      );
    }

    const data = await inteligenciaFinanceiro();
    return NextResponse.json(data, { status: 200, headers });
  } catch (error) {
    console.error("[CFO] /api/inteligencia/financeiro:", error instanceof Error ? error.name : "unknown_error");
    return NextResponse.json(unavailable("financeiro_route_runtime_error"), {
      status: 200,
      headers,
    });
  }
}
