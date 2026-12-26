import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import * as Sentry from "@sentry/nextjs";

import { isCronRequestAuthorized } from "@/app/api/_lib/isCronRequestAuthorized";
import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CHECK_TIMEOUT_MS = 8_000;
const NURA_TIMEOUT_MS = 8_000;

// Health checks testam acesso ao schema e ao serviço. Não leem linhas de negócio.
const SOURCE_TABLES = [
  { name: "profiles", columns: "id" },
  { name: "assinaturas", columns: "id,status,plano" },
  { name: "financeiro_movimentos_unificados_view", columns: "id,user_id,tipo,valor" },
  { name: "vw_financeiro_resumo", columns: "user_id,total_receitas,total_despesas,lucro" },
  { name: "financeiro_logs", columns: "id,evento,validado" },
  { name: "animais", columns: "id,user_id,data_vacina" },
  { name: "rebanho", columns: "id,user_id" },
  { name: "animal_dados", columns: "id,animal_id,tipo" },
  { name: "engorda_animais", columns: "id,user_id,engorda_id,animal_id,piquete_origem_id,pastagem_origem_id,peso_entrada_kg,peso_saida_kg,data_entrada,data_saida" },
  { name: "engorda_fichas_zootecnicas", columns: "user_id,engorda_id,forragem_analise_id,peso_medio_kg,gmd_desejado_kg_dia" },
  { name: "nutricao_analises", columns: "id,owner_id,status_validacao,base_materia,ndt_percent,proteina_bruta_percent" },
  { name: "plantas_forrageiras", columns: "id,nome" },
  { name: "eventos_financeiros", columns: "id,user_id,lote_id,animal_id,tipo,origem,valor,data_evento" },
  { name: "animal_movimentacoes", columns: "animal_id" },
  { name: "engorda", columns: "id,user_id,tipo_racao" },
  { name: "pastagem", columns: "id,user_id" },
  { name: "piquetes", columns: "id,pastagem_id,user_id" },
  { name: "nutricao_itens", columns: "id,owner_id,ativo" },
  { name: "nutricao_aplicacoes", columns: "id,owner_id,item_id" },
  { name: "animal_alimentacao", columns: "id,animal_id,data_inicio" },
  { name: "animal_tratamentos", columns: "id,animal_id,proxima_dose" },
  { name: "rebanho_acoes_preventivas", columns: "id,user_id,animal_id,status,prazo,updated_at" },
  { name: "eventos_sanitarios", columns: "id,animal_id,tipo,data_evento" },
  { name: "sanidade", columns: "id,score_sanidade,vacinas_aplicadas,ocorrencias" },
  { name: "rtv_colaboradores", columns: "id,user_id,ativo" },
  { name: "rtv_carteira", columns: "id,rtv_id,produtor_user_id,status" },
] as const;

type CheckStatus = "ok" | "degraded";

type SourceCheck = {
  status: CheckStatus;
  duration_ms: number;
  reason?: string;
};

function elapsedSince(startedAt: number): number {
  return Math.max(0, Date.now() - startedAt);
}

async function withTimeout<T>(
  task: PromiseLike<T>,
  timeoutMs: number,
  reason: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    return await Promise.race([
      Promise.resolve(task),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(reason)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function authorizeRequest(request: Request): Promise<boolean> {
  if (isCronRequestAuthorized(request)) return true;

  const admin = await requireAdminMaster();
  return admin.authorized;
}

async function checkSupabaseTable(
  query: PromiseLike<{ error: { code?: string } | null }>
): Promise<SourceCheck> {
  const startedAt = Date.now();

  try {
    const { error } = await withTimeout(
      query,
      CHECK_TIMEOUT_MS,
      "source_query_timeout"
    );

    if (error) {
      return {
        status: "degraded",
        duration_ms: elapsedSince(startedAt),
        reason: error.code || "source_query_failed",
      };
    }

    return {
      status: "ok",
      duration_ms: elapsedSince(startedAt),
    };
  } catch (error) {
    return {
      status: "degraded",
      duration_ms: elapsedSince(startedAt),
      reason: "source_query_failed",
    };
  }
}

async function checkNuraRuntime(): Promise<{
  check: SourceCheck;
  metadata?: {
    model: string | null;
    rag_loaded: boolean | null;
    web_search_available: boolean | null;
    director_registered: boolean | null;
    internal_token_configured: boolean | null;
  };
}> {
  const startedAt = Date.now();
  const configuredUrl = process.env.NURA_PYTHON_URL?.trim();

  if (!configuredUrl) {
    return {
      check: {
        status: "degraded",
        duration_ms: elapsedSince(startedAt),
        reason: "nura_python_url_missing",
      },
    };
  }

  try {
    const base = new URL(configuredUrl);
    if (
      base.protocol !== "https:" ||
      base.pathname.replace(/\/+$/, "") !== "/nura" ||
      base.search ||
      base.hash
    ) {
      throw new Error("nura_python_url_invalid");
    }

    const healthUrl = new URL("/nura/health", base.origin);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), NURA_TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetch(healthUrl, {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      return {
        check: {
          status: "degraded",
          duration_ms: elapsedSince(startedAt),
          reason: `nura_health_http_${response.status}`,
        },
      };
    }

    const payload = (await response.json().catch(() => null)) as
      | {
          status?: unknown;
          modelo?: unknown;
          rag_carregado?: unknown;
          busca_web_disponivel?: unknown;
          diretor_executivo_registrado?: unknown;
          token_interno_configurado?: unknown;
        }
      | null;

    if (!payload || payload.status !== "ok") {
      return {
        check: {
          status: "degraded",
          duration_ms: elapsedSince(startedAt),
          reason: "nura_health_payload_invalid",
        },
      };
    }

    if (payload.token_interno_configurado !== true) {
      return {
        check: {
          status: "degraded",
          duration_ms: elapsedSince(startedAt),
          reason: "nura_internal_token_not_configured",
        },
      };
    }

    return {
      check: {
        status: "ok",
        duration_ms: elapsedSince(startedAt),
      },
      metadata: {
        model: typeof payload.modelo === "string" ? payload.modelo : null,
        rag_loaded:
          typeof payload.rag_carregado === "boolean"
            ? payload.rag_carregado
            : null,
        web_search_available:
          typeof payload.busca_web_disponivel === "boolean"
            ? payload.busca_web_disponivel
            : null,
        director_registered:
          typeof payload.diretor_executivo_registrado === "boolean"
            ? payload.diretor_executivo_registrado
            : null,
        internal_token_configured:
          typeof payload.token_interno_configurado === "boolean"
            ? payload.token_interno_configurado
            : null,
      },
    };
  } catch (error) {
    return {
      check: {
        status: "degraded",
        duration_ms: elapsedSince(startedAt),
        reason:
          error instanceof Error && error.name === "AbortError"
            ? "nura_health_timeout"
            : "nura_health_unavailable",
      },
    };
  }
}

async function checkRebanhoRuntime(): Promise<SourceCheck> {
  const startedAt = Date.now();
  const configuredUrl = process.env.PYTHON_API_URL?.trim();

  if (!configuredUrl) {
    return {
      status: "degraded",
      duration_ms: elapsedSince(startedAt),
      reason: "rebanho_python_api_url_missing",
    };
  }

  try {
    const base = new URL(configuredUrl);
    if (
      base.protocol !== "https:" ||
      base.pathname !== "/" ||
      base.search ||
      base.hash
    ) {
      throw new Error("rebanho_python_api_url_invalid");
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), NURA_TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetch(new URL("/health", base), {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    const payload = (await response.json().catch(() => null)) as
      | { status?: unknown; runtime?: unknown }
      | null;

    if (
      !response.ok ||
      payload?.status !== "healthy" ||
      payload?.runtime !== "online"
    ) {
      return {
        status: "degraded",
        duration_ms: elapsedSince(startedAt),
        reason: response.ok
          ? "rebanho_python_health_payload_invalid"
          : `rebanho_python_health_http_${response.status}`,
      };
    }

    return { status: "ok", duration_ms: elapsedSince(startedAt) };
  } catch (error) {
    return {
      status: "degraded",
      duration_ms: elapsedSince(startedAt),
      reason:
        error instanceof Error && error.name === "AbortError"
          ? "rebanho_python_health_timeout"
          : "rebanho_python_health_unavailable",
    };
  }
}

export async function GET(request: Request) {
  const authorized = await authorizeRequest(request);
  if (!authorized) {
    return NextResponse.json(
      { ok: false, error: "admin_master_or_cron_authorization_required" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const startedAt = Date.now();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  let supabaseStatus: CheckStatus = "ok";
  let supabaseReason: string | undefined;
  const sources: Record<string, SourceCheck> = {};

  if (!supabaseUrl || !serviceRoleKey) {
    supabaseStatus = "degraded";
    supabaseReason = "supabase_server_configuration_missing";
    for (const { name } of SOURCE_TABLES) {
      sources[name] = {
        status: "degraded",
        duration_ms: 0,
        reason: supabaseReason,
      };
    }
  } else {
    const db = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });

    const entries = await Promise.all(
      SOURCE_TABLES.map(async ({ name, columns }) => [
        name,
        await checkSupabaseTable(
          db.from(name).select(columns, { head: true }).limit(1)
        ),
      ] as const)
    );

    for (const [table, result] of entries) {
      sources[table] = result;
      if (result.status !== "ok") supabaseStatus = "degraded";
    }
  }

  const [nura, rebanhoRuntime] = await Promise.all([
    checkNuraRuntime(),
    checkRebanhoRuntime(),
  ]);
  const overall: CheckStatus =
    supabaseStatus === "ok" &&
    nura.check.status === "ok" &&
    rebanhoRuntime.status === "ok"
      ? "ok"
      : "degraded";

  const failedSources = Object.entries(sources)
    .filter(([, result]) => result.status !== "ok")
    .map(([source, result]) => ({
      source,
      reason: result.reason ?? "source_unavailable",
    }));

  if (overall === "degraded") {
    // Este evento é técnico: não deve carregar identidade nem contexto HTTP da chamada.
    Sentry.withScope((scope) => {
      scope.addEventProcessor((event) => {
        delete event.user;
        delete event.request;
        return event;
      });

      Sentry.captureMessage(
        "PecuariaTech scheduled health check detected a degraded integration",
        {
          level: "error",
          tags: {
            area: "scheduled_health_check",
            environment: process.env.VERCEL_ENV ?? "unknown",
          },
          extra: {
            supabase_status: supabaseStatus,
            failed_sources: failedSources,
            nura_status: nura.check.status,
            nura_reason: nura.check.reason ?? null,
            rebanho_runtime_status: rebanhoRuntime.status,
            rebanho_runtime_reason: rebanhoRuntime.reason ?? null,
          },
        }
      );
    });
    // Garante que o evento seja descarregado antes do encerramento da função serverless.
    await Sentry.flush(1_500).catch(() => false);
  }

  return NextResponse.json(
    {
      ok: overall === "ok",
      status: overall,
      checked_at: new Date().toISOString(),
      duration_ms: elapsedSince(startedAt),
      checks: {
        supabase: {
          status: supabaseStatus,
          reason: supabaseReason ?? null,
          sources,
        },
        nura_runtime: {
          ...nura.check,
          metadata: nura.metadata ?? null,
        },
        rebanho_motor_pi: rebanhoRuntime,
        rag: {
          status:
            nura.metadata?.rag_loaded === true
              ? "loaded"
              : nura.metadata?.rag_loaded === false
                ? "disabled_or_not_loaded"
                : "unknown",
          note:
            "RAG desativado não derruba a disponibilidade do runtime; é uma limitação funcional informativa.",
        },
      },
      automation_policy: {
        mode: "read_only",
        automatic_repairs: false,
        business_data_writes: false,
        alert_channel: overall === "degraded" ? "sentry" : "none",
        zero_records_are_not_failures: true,
      },
    },
    {
      status: overall === "ok" ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    }
  );
}
