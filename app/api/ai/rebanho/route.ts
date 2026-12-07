import { NextResponse } from "next/server";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { createSSRClient } from "@/app/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RUNTIME_TIMEOUT_MS = 8_000;
const ANIMAL_QUERY_LIMIT = 5_000;

type AnimalMetricRow = {
  peso_atual: number | string | null;
  gmd: number | string | null;
};

type SanidadeViewRow = {
  score: number | string | null;
  vacinas_total: number | null;
  ocorrencias_total: number | null;
  ultima_atualizacao: string | null;
};

function finiteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return Number(
    (values.reduce((total, value) => total + value, 0) / values.length).toFixed(2)
  );
}

async function fetchWithTimeout(url: URL, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), RUNTIME_TIMEOUT_MS);

  try {
    return await fetch(url, {
      ...init,
      cache: "no-store",
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

function runtimeUnavailable(reason: string) {
  return NextResponse.json(
    {
      ok: false,
      runtime: "REBANHO_COGNITIVE_ENGINE",
      runtime_online: false,
      runtime_status: "OFFLINE",
      analysis_status: "UNAVAILABLE",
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

function analysisUnavailable(reason: string) {
  return NextResponse.json(
    {
      ok: true,
      runtime: "REBANHO_COGNITIVE_ENGINE",
      runtime_online: true,
      runtime_status: "ONLINE",
      analysis_status: "UNAVAILABLE",
      diagnostico: null,
      advisory: [
        "O serviço Python está online, mas a análise do Rebanho não foi concluída.",
        "Os dados de cadastro continuam disponíveis pela integração operacional existente.",
      ],
      executivo: "Motor conectado; análise cognitiva temporariamente indisponível.",
      operacional: "Cadastro e listagem seguem na API oficial do Rebanho.",
      tatico: "Não há diagnóstico calculado nesta atualização.",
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

    if ("reason" in authorization) {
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

    // Consulta a mesma entidade e o mesmo titular usados pela API /api/rebanho.
    const [animalsResult, sanidadeResult] = await Promise.all([
      supabase
        .from("animais")
        .select("peso_atual,gmd")
        .eq("user_id", user.id)
        .limit(ANIMAL_QUERY_LIMIT),
      supabase
        .from("vw_sanidade")
        .select("score,vacinas_total,ocorrencias_total,ultima_atualizacao")
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);

    if (animalsResult.error) {
      console.error("[AI_REBANHO][ANIMAIS]", animalsResult.error.code);
      return analysisUnavailable("animal_source_unavailable");
    }

    const animals = (animalsResult.data ?? []) as AnimalMetricRow[];
    const currentWeights = animals
      .map((animal) => finiteNumber(animal.peso_atual))
      .filter((value): value is number => value !== null && value > 0);

    // O campo gmd existe, mas os registros atuais não têm unidade/intervalo
    // documentados. Não os interpretar como kg/dia até validar a origem.
    const gmdRecords = animals.filter(
      (animal) => finiteNumber(animal.gmd) !== null
    ).length;

    const sanidade = (sanidadeResult.data ?? null) as SanidadeViewRow | null;
    const sanidadeRawScore = sanidadeResult.error
      ? null
      : finiteNumber(sanidade?.score);
    const sanidadeScore =
      sanidadeRawScore !== null && sanidadeRawScore >= 0 && sanidadeRawScore <= 100
        ? sanidadeRawScore
        : null;

    if (sanidadeResult.error) {
      console.error("[AI_REBANHO][SANIDADE_VIEW]", sanidadeResult.error.code);
    }

    // Payload preserva os cinco campos do motor original.
    // Métricas ausentes seguem como null; não são substituídas por zero.
    const payload = {
      peso: average(currentWeights),
      ganho: null,
      pressao: null,
      temperatura: null,
      sanidade: sanidadeScore,
      contexto_evidencias: {
        animais_total: animals.length,
        animais_com_peso_atual: currentWeights.length,
        gmd_registros_sem_unidade_validada: gmdRecords,
        sanidade_disponivel: sanidadeScore !== null,
        sanidade_atualizada_em: sanidade?.ultima_atualizacao ?? null,
        pressao_disponivel: false,
        temperatura_disponivel: false,
        motivos_pendencia: [
          "GMD: unidade e intervalo de medição ainda não validados.",
          "Pressão animal: requer pastagens/piquetes vinculados e capacidade de suporte verificável.",
          "Temperatura: requer localização cadastrada e uma fonte meteorológica identificada.",
          ...(sanidadeScore === null
            ? ["Sanidade: não há score na view oficial para o usuário autenticado."]
            : []),
        ],
      },
    };

    // PYTHON_API_URL é a URL-base configurada para o Motor π no Render.
    // Nunca usar localhost a partir de uma função Vercel.
    const configuredBaseUrl = process.env.PYTHON_API_URL?.trim();

    if (!configuredBaseUrl) {
      return runtimeUnavailable("python_api_url_missing");
    }

    let baseUrl: URL;
    try {
      baseUrl = new URL(configuredBaseUrl);
      if (
        baseUrl.pathname !== "/" ||
        baseUrl.search ||
        baseUrl.hash ||
        (process.env.NODE_ENV === "production" && baseUrl.protocol !== "https:")
      ) {
        return runtimeUnavailable("python_api_url_invalid");
      }
    } catch {
      return runtimeUnavailable("python_api_url_invalid");
    }

    // Primeiro confirma disponibilidade do serviço; depois executa a análise original.
    let healthResponse: Response;
    try {
      healthResponse = await fetchWithTimeout(new URL("/health", baseUrl), {
        method: "GET",
        headers: { Accept: "application/json" },
      });
    } catch (error) {
      const reason =
        error instanceof Error && error.name === "AbortError"
          ? "python_health_timeout"
          : "python_health_unreachable";
      console.error("[AI_REBANHO][HEALTH]", reason);
      return runtimeUnavailable(reason);
    }

    const health = await healthResponse.json().catch(() => null);
    const healthy =
      healthResponse.ok &&
      health?.status === "healthy" &&
      health?.runtime === "online";

    if (!healthy) {
      console.error("[AI_REBANHO][HEALTH] Serviço não confirmou disponibilidade:", healthResponse.status);
      return runtimeUnavailable("python_health_not_ready");
    }

    // Restaura o endpoint cognitivo original existente no Motor π.
    let analysisResponse: Response;
    try {
      analysisResponse = await fetchWithTimeout(
        new URL("/rebanho/analisar", baseUrl),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify(payload),
        }
      );
    } catch (error) {
      const reason =
        error instanceof Error && error.name === "AbortError"
          ? "rebanho_analysis_timeout"
          : "rebanho_analysis_unreachable";
      console.error("[AI_REBANHO][ANALYSIS]", reason);
      return analysisUnavailable(reason);
    }

    if (!analysisResponse.ok) {
      console.error("[AI_REBANHO][ANALYSIS] HTTP:", analysisResponse.status);
      return analysisUnavailable("rebanho_analysis_http_error");
    }

    const engineResponse = await analysisResponse.json().catch(() => null);
    const diagnostic = engineResponse?.diagnostico;

    if (
      !engineResponse ||
      engineResponse.runtime !== "REBANHO_COGNITIVE_ENGINE" ||
      !diagnostic ||
      typeof diagnostic !== "object"
    ) {
      console.error("[AI_REBANHO][ANALYSIS] Contrato inválido do Motor Rebanho.");
      return analysisUnavailable("rebanho_analysis_contract_invalid");
    }

    // Mantém a resposta no formato consumido pelo RebanhoClient e Centro Cognitivo.
    return NextResponse.json(
      {
        ok: true,
        runtime: engineResponse.runtime,
        runtime_online: true,
        runtime_status: "ONLINE",
        analysis_status: diagnostic.diagnostico_completo ? "COMPLETE" : "PARTIAL",
        diagnostico: diagnostic,
        advisory: Array.isArray(engineResponse.advisory)
          ? engineResponse.advisory
          : Array.isArray(diagnostic.advisory)
            ? diagnostic.advisory
            : [],
        executivo: diagnostic.executivo ?? "Análise cognitiva do Rebanho concluída.",
        operacional: diagnostic.operacional ?? "Resumo operacional obtido da fonte autenticada.",
        tatico: diagnostic.tatico ?? "Consulte as métricas pendentes antes de decidir.",
        decisao_recomendada: diagnostic.decisao_recomendada ?? null,
        resumo_operacional: {
          animais: animals.length,
          com_peso_atual: currentWeights.length,
          peso_medio_atual_kg: payload.peso,
        },
        contexto_evidencias: payload.contexto_evidencias,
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
