import { NextResponse } from "next/server";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { createSSRClient } from "@/app/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RUNTIME_TIMEOUT_MS = 8_000;

type AnimalRow = {
  peso_entrada: number | string | null;
  peso_atual: number | string | null;
  gmd: number | string | null;
  piquete_atual: string | null;
  lote: string | null;
};

function finiteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function positiveWeight(row: AnimalRow): number | null {
  const current = finiteNumber(row.peso_atual);
  if (current !== null && current > 0) return current;

  const entry = finiteNumber(row.peso_entrada);
  return entry !== null && entry > 0 ? entry : null;
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return Number(
    (values.reduce((total, value) => total + value, 0) / values.length).toFixed(2)
  );
}

function runtimeUnavailable(
  runtimeStatus: string,
  summary: Record<string, unknown> | null,
  reason: string
) {
  const online = false;

  return NextResponse.json(
    {
      ok: false,
      runtime_online: online,
      runtime_status: runtimeStatus,
      diagnostico: null,
      advisory: [
        "O cadastro e a consulta do rebanho continuam disponíveis.",
        "O diagnóstico cognitivo não foi calculado porque o serviço Python não respondeu.",
      ],
      executivo: "Runtime cognitivo indisponível.",
      operacional: "Os dados operacionais do rebanho permanecem preservados.",
      tatico: "Aguardando a recuperação da comunicação com o motor Python.",
      resumo_operacional: summary,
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
    // Mantém a mesma política de identidade usada pelo módulo Rebanho.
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

    const supabase = await createSSRClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user || user.id !== authorization.userId) {
      return NextResponse.json(
        { ok: false, error: "Sessão não corresponde à autorização operacional." },
        {
          status: 401,
          headers: { "Cache-Control": "private, no-store" },
        }
      );
    }

    // Usa a mesma entidade canônica e o mesmo titular de /api/rebanho.
    const { data, error: animalsError } = await supabase
      .from("animais")
      .select("peso_entrada,peso_atual,gmd,piquete_atual,lote")
      .eq("user_id", user.id);

    if (animalsError) {
      console.error("[AI_REBANHO][ANIMAIS]", animalsError.code);
      return runtimeUnavailable("INDISPONÍVEL", null, "animal_source_unavailable");
    }

    const animals = (data ?? []) as AnimalRow[];
    const weights = animals
      .map(positiveWeight)
      .filter((value): value is number => value !== null);
    const gains = animals
      .map((row) => finiteNumber(row.gmd))
      .filter((value): value is number => value !== null);
    const withoutLocation = animals.filter(
      (row) => !row.piquete_atual?.trim() && !row.lote?.trim()
    ).length;

    const summary = {
      animais: animals.length,
      com_peso: weights.length,
      sem_peso: animals.length - weights.length,
      peso_medio_kg: average(weights),
      com_gmd: gains.length,
      gmd_medio_kg_dia:
        gains.length > 0
          ? Number(
              (gains.reduce((total, value) => total + value, 0) / gains.length).toFixed(3)
            )
          : null,
      sem_localizacao: withoutLocation,
    };

    // PYTHON_API_URL é a URL-base já configurada para o Motor π no Render.
    // Não usar localhost: o processo da Vercel não compartilha a máquina do Render.
    const configuredBaseUrl = process.env.PYTHON_API_URL?.trim();

    if (!configuredBaseUrl) {
      return runtimeUnavailable("OFFLINE", summary, "python_api_url_missing");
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
        return runtimeUnavailable("OFFLINE", summary, "python_api_url_invalid");
      }

      healthUrl = new URL("/health", baseUrl);
    } catch {
      return runtimeUnavailable("OFFLINE", summary, "python_api_url_invalid");
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(
      () => controller.abort(),
      RUNTIME_TIMEOUT_MS
    );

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
      return runtimeUnavailable("OFFLINE", summary, reason);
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
      return runtimeUnavailable("OFFLINE", summary, "python_health_not_ready");
    }

    // O processo está online, mas ainda não existem fontes estruturadas de
    // pressão animal, temperatura e sanidade para calcular score/risco/compliance.
    // Não reutilizar valores de demonstração nem os zeros do DTO financeiro.
    return NextResponse.json(
      {
        ok: true,
        runtime_online: true,
        runtime_status: "ONLINE",
        runtime: "REBANHO_COGNITIVE_ENGINE",
        diagnostico: null,
        advisory: [
          "Motor Python conectado e respondendo ao health check.",
          "Diagnóstico biológico pendente: pressão animal, temperatura e sanidade não estão disponíveis como métricas verificadas.",
        ],
        executivo: "Runtime conectado; diagnóstico biológico aguardando dados estruturados.",
        operacional: `Resumo operacional calculado a partir de ${animals.length} animais cadastrados.`,
        tatico: "Não há dados suficientes para emitir score, risco ou compliance sanitário.",
        resumo_operacional: summary,
      },
      {
        status: 200,
        headers: { "Cache-Control": "private, no-store" },
      }
    );
  } catch (error) {
    console.error("[AI_REBANHO][API]", error);
    return runtimeUnavailable("OFFLINE", null, "runtime_status_unavailable");
  }
}
