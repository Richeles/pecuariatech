import { NextResponse } from "next/server";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RUNTIME_TIMEOUT_MS = 8_000;

function runtimeUnavailable(reason: string) {
  return NextResponse.json(
    {
      ok: false,
      runtime: "REBANHO_COGNITIVE_ENGINE",
      runtime_online: false,
      runtime_status: "OFFLINE",
      diagnostico: null,
      advisory: [
        "O cadastro e a consulta do rebanho continuam disponíveis.",
        "O motor cognitivo está indisponível no momento.",
      ],
      executivo: "Runtime cognitivo indisponível.",
      operacional: "Os dados operacionais do rebanho permanecem preservados.",
      tatico: "Aguardando a recuperação da comunicação com o motor Python.",
      reason,
    },
    {
      status: 200,
      headers: { "Cache-Control": "private, no-store" },
    }
  );
}

export async function GET() {
  try {
    // Mantém a política de identidade e o bloqueio RTV já usados pelo módulo.
    const authorization = await requireNonRtvOperationalAccess();

    if (authorization.allowed === false) {
      return NextResponse.json(
        { ok: false, error: authorization.reason },
        {
          status: authorization.status,
          headers: { "Cache-Control": "private, no-store" },
        }
      );
    }

    // URL-base já configurada em Vercel para o Motor π no Render.
    // Não usar localhost: a função Vercel não compartilha o processo do Render.
    const configuredBaseUrl = process.env.PYTHON_API_URL?.trim();

    if (!configuredBaseUrl) {
      return runtimeUnavailable("python_api_url_missing");
    }

    let healthUrl: URL;

    try {
      const baseUrl = new URL(configuredBaseUrl);

      if (
        baseUrl.pathname !== "/" ||
        baseUrl.search ||
        baseUrl.hash ||
        (process.env.NODE_ENV === "production" && baseUrl.protocol !== "https:")
      ) {
        return runtimeUnavailable("python_api_url_invalid");
      }

      healthUrl = new URL("/health", baseUrl);
    } catch {
      return runtimeUnavailable("python_api_url_invalid");
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), RUNTIME_TIMEOUT_MS);

    let healthResponse: Response;

    try {
      healthResponse = await fetch(healthUrl, {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: controller.signal,
      });
    } catch (error) {
      const reason =
        error instanceof Error && error.name === "AbortError"
          ? "python_health_timeout"
          : "python_health_unreachable";

      console.error("[AI_REBANHO][RUNTIME]", reason);
      return runtimeUnavailable(reason);
    } finally {
      clearTimeout(timeoutId);
    }

    const health = await healthResponse.json().catch(() => null);
    const healthy =
      healthResponse.ok &&
      health?.status === "healthy" &&
      health?.runtime === "online";

    if (!healthy) {
      console.error(
        "[AI_REBANHO][RUNTIME] Health check não confirmou disponibilidade:",
        healthResponse.status
      );
      return runtimeUnavailable("python_health_not_ready");
    }

    // Online confirma disponibilidade do serviço; não inventa métricas biológicas.
    return NextResponse.json(
      {
        ok: true,
        runtime: "REBANHO_COGNITIVE_ENGINE",
        runtime_online: true,
        runtime_status: "ONLINE",
        diagnostico: null,
        advisory: [
          "Motor Python conectado e respondendo ao health check.",
          "Score, risco e compliance dependem de métricas biológicas verificadas.",
        ],
        executivo: "Runtime conectado; diagnóstico biológico aguardando dados estruturados.",
        operacional: "Cadastro e listagem continuam vinculados à fonte oficial do Rebanho.",
        tatico: "Sem dados suficientes para emitir score, risco ou compliance sanitário.",
      },
      {
        status: 200,
        headers: { "Cache-Control": "private, no-store" },
      }
    );
  } catch (error) {
    console.error("[AI_REBANHO][API]", error);
    return runtimeUnavailable("runtime_status_unavailable");
  }
}
