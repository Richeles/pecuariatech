import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";
import { NextRequest, NextResponse } from "next/server";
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
    source: "public.vw_financeiro_resumo" as const,
    periodo: null,
    updated_at: null,
    comparativo_mensal: null,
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
      source: "public.vw_financeiro_resumo",
      limitations: [
        "Caixa e dívida não fazem parte das views consumidas por este motor.",
        "Ainda não há série mensal suficiente para comparação.",
      ],
    },
    error,
  };
}

export async function GET(request: NextRequest) {
  try {
    const operationalAccess = await requireNonRtvOperationalAccess();

    if ("reason" in operationalAccess) {
      return NextResponse.json(
        { ok: false, error: operationalAccess.reason },
        { status: operationalAccess.status, headers }
      );
    }

    const planGate = await requireBenefitSSR("cfo", request);
    if (!planGate.allowed) {
      return NextResponse.json(
        { ok: false, error: planGate.reason },
        { status: planGate.httpStatus, headers }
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
