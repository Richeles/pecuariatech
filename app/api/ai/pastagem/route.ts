import { NextRequest, NextResponse } from "next/server";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";
import { getPastagemSnapshot } from "@/app/api/pastagem/_lib";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const privateHeaders = {
  "Cache-Control": "private, no-store",
};

function getMotorPiBaseUrl(): string {
  const configured = process.env.PYTHON_API_URL?.trim();

  if (!configured) {
    throw new Error("PYTHON_API_URL não configurada.");
  }

  const url = new URL(configured);

  if (url.search || url.hash || url.pathname !== "/") {
    throw new Error("PYTHON_API_URL deve apontar para a raiz do Motor π.");
  }

  if (process.env.NODE_ENV === "production" && url.protocol !== "https:") {
    throw new Error("Motor π exige HTTPS em Produção.");
  }

  return url.origin;
}

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<{ response: Response; payload: any }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...init,
      cache: "no-store",
      signal: controller.signal,
    });

    const payload = await response.json().catch(() => null);
    return { response, payload };
  } finally {
    clearTimeout(timeout);
  }
}

function degradedResponse(
  runtimeOnline: boolean,
  analysisStatus: string,
  advisory: string[],
  diagnostic: unknown = null
) {
  return NextResponse.json(
    {
      ok: true,
      runtime_online: runtimeOnline,
      runtime_status: runtimeOnline ? "DEGRADED" : "OFFLINE",
      analysis_status: analysisStatus,
      engine: "PASTAGEM_COGNITIVE_ENGINE",
      diagnostico: diagnostic,
      advisory,
    },
    { headers: privateHeaders }
  );
}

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
    const baseUrl = getMotorPiBaseUrl();

    const health = await fetchJsonWithTimeout(
      new URL("/health", baseUrl).toString(),
      { method: "GET" },
      8000
    );

    if (!health.response.ok || health.payload?.status !== "healthy") {
      return degradedResponse(
        false,
        "runtime_unavailable",
        [
          "Os dados oficiais da propriedade foram consultados.",
          "O Motor π está indisponível; nenhuma pontuação ou classificação foi presumida.",
        ]
      );
    }

    // A capacidade suportada vem da view por titular.
    // UA atual, chuva e recuperação permanecem null até existir fonte vinculada e validada.
    const payload = {
      ua_por_ha: snapshot.resumo.ua_por_ha_atual,
      capacidade_suporte: snapshot.resumo.ua_por_ha_suportada,
      chuva_mm: null,
      dias_sem_chuva: null,
      recuperacao_pasto: null,
      contexto: {
        data_status: snapshot.data_status,
        total_piquetes: snapshot.resumo.qtd_piquetes,
        area_piquetes_ha: snapshot.kpis.area_total_ha,
      },
    };

    const analysis = await fetchJsonWithTimeout(
      new URL("/pastagem/analisar", baseUrl).toString(),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
      12000
    );

    if (!analysis.response.ok || !analysis.payload) {
      return degradedResponse(
        true,
        "analysis_unavailable",
        [
          "O Motor π está conectado, mas não concluiu a análise da pastagem.",
          "Os indicadores ausentes continuam indisponíveis; nenhum score de fallback foi apresentado.",
        ]
      );
    }

    const diagnostic =
      analysis.payload?.diagnostico &&
      typeof analysis.payload.diagnostico === "object"
        ? analysis.payload.diagnostico
        : analysis.payload;

    // Só aceita o contrato novo, que diferencia dados insuficientes de risco baixo.
    // Respostas de um runtime antigo não podem voltar a expor os scores sintéticos anteriores.
    if (
      diagnostic?.data_status !== "available" &&
      diagnostic?.data_status !== "insufficient_data"
    ) {
      return degradedResponse(
        true,
        "runtime_contract_outdated",
        [
          "O Motor π está conectado, mas ainda não confirmou o contrato de análise com validação de dados.",
          "Nenhuma pontuação ou classificação da resposta legada foi utilizada.",
        ]
      );
    }

    const analysisStatus = diagnostic.data_status;
    const advisorySource = Array.isArray(diagnostic.advisory)
      ? diagnostic.advisory
      : analysis.payload.advisory;
    const advisory = Array.isArray(advisorySource)
      ? advisorySource.filter(
          (item: unknown): item is string => typeof item === "string"
        )
      : [];

    return NextResponse.json(
      {
        ok: true,
        runtime_online: true,
        runtime_status: analysisStatus === "available" ? "ONLINE" : "DEGRADED",
        analysis_status: analysisStatus,
        engine: "PASTAGEM_COGNITIVE_ENGINE",
        governance: "TRIANGULAR_COGNITIVE_RUNTIME",
        symbiosis: "PYTHON_ACTIVE",
        diagnostico: diagnostic,
        advisory,
      },
      { headers: privateHeaders }
    );
  } catch (error) {
    console.error(
      "[PASTAGEM][MOTOR_PI] Falha na integração:",
      error instanceof Error ? error.message : "unknown_error"
    );

    return degradedResponse(
      false,
      "runtime_unavailable",
      [
        "A fonte de dados da propriedade permaneceu protegida.",
        "A análise cognitiva está indisponível; nenhum valor sintético foi exibido.",
      ]
    );
  }
}
