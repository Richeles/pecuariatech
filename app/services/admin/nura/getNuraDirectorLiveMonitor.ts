import "server-only";

import { createClient } from "@supabase/supabase-js";
import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";

export type NuraLiveProbeStatus = "available" | "empty" | "partial" | "unavailable";

export type NuraLiveProbe = {
  id: string;
  label: string;
  category: "database" | "runtime" | "observability" | "application";
  status: NuraLiveProbeStatus;
  checkedAt: string;
  latencyMs: number | null;
  records: number | null;
  summary: string;
  evidence?: string;
};

export type NuraLiveMonitorReport =
  | {
      authorized: false;
      status: 401 | 403 | 500;
      reason: string;
    }
  | {
      authorized: true;
      generatedAt: string;
      refreshIntervalSeconds: 30;
      overall: "operational" | "attention" | "unavailable";
      probes: NuraLiveProbe[];
      summary: {
        available: number;
        empty: number;
        partial: number;
        unavailable: number;
      };
      deployment: {
        environment: string;
        branch: string | null;
        commit: string | null;
        host: string | null;
      };
      notes: string[];
    };

type ProbeResult = Omit<NuraLiveProbe, "checkedAt">;

async function measureProbe(
  id: string,
  label: string,
  category: NuraLiveProbe["category"],
  operation: () => Promise<{
    status: NuraLiveProbeStatus;
    records?: number | null;
    summary: string;
    evidence?: string;
  }>
): Promise<ProbeResult> {
  const startedAt = Date.now();
  try {
    const result = await operation();
    return {
      id,
      label,
      category,
      status: result.status,
      latencyMs: Date.now() - startedAt,
      records: result.records ?? null,
      summary: result.summary,
      evidence: result.evidence,
    };
  } catch (error) {
    const safeCode = error instanceof Error && /^[A-Z0-9_:-]{1,80}$/i.test(error.message)
      ? error.message
      : "source_query_failed";
    console.error("[NURA_DIRETORIA][LIVE]", id, error instanceof Error ? error.name : "unknown_error", safeCode);
    return {
      id,
      label,
      category,
      status: "unavailable",
      latencyMs: Date.now() - startedAt,
      records: null,
      summary: "A consulta falhou. O painel não converteu a falha em zero.",
      evidence: safeCode,
    };
  }
}

function statusFromCount(count: number | null): NuraLiveProbeStatus {
  if (count === null) return "unavailable";
  return count === 0 ? "empty" : "available";
}

async function countProbe(
  db: any,
  id: string,
  label: string,
  table: string,
  category: "database" = "database"
): Promise<ProbeResult> {
  return measureProbe(id, label, category, async () => {
    const { count, error } = await db.from(table).select("id", { count: "exact", head: true });
    if (error) throw new Error(error.code ?? "count_query_failed");
    return {
      status: statusFromCount(typeof count === "number" ? count : null),
      records: typeof count === "number" ? count : null,
      summary: typeof count === "number"
        ? count === 0 ? "Fonte consultada sem registros." : "Fonte consultada com registros."
        : "A fonte não retornou total confiável.",
      evidence: `public.${table}`,
    };
  });
}

async function pythonHealthProbe(): Promise<ProbeResult> {
  return measureProbe("python_runtime", "NURA Python Runtime", "runtime", async () => {
    const configured = process.env.NURA_PYTHON_URL?.trim();
    if (!configured) {
      return { status: "unavailable", summary: "NURA_PYTHON_URL não configurada." };
    }

    let base: URL;
    try {
      base = new URL(configured);
    } catch {
      return { status: "unavailable", summary: "NURA_PYTHON_URL possui formato inválido." };
    }

    // SSRF guard: this probe is restricted to the known NURA Render service.
    if (
      base.protocol !== "https:" ||
      base.hostname !== "pecuariatech-nura.onrender.com" ||
      base.pathname.replace(/\/+$/, "") !== "/nura" ||
      base.search ||
      base.hash
    ) {
      return {
        status: "unavailable",
        summary: "A URL do runtime não corresponde ao serviço NURA autorizado.",
        evidence: "runtime_origin_rejected",
      };
    }

    const healthUrl = new URL("https://pecuariatech-nura.onrender.com/nura/health");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    try {
      const response = await fetch(healthUrl, {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) {
        return {
          status: "unavailable",
          summary: `O endpoint de saúde respondeu HTTP ${response.status}.`,
          evidence: "python_health_http_error",
        };
      }
      const body = await response.json().catch(() => null) as {
        status?: unknown;
        modelo?: unknown;
        rag_carregado?: unknown;
        busca_web_disponivel?: unknown;
        diretor_executivo_registrado?: unknown;
        token_interno_configurado?: unknown;
      } | null;

      if (body?.status !== "ok") {
        return {
          status: "partial",
          summary: "O endpoint respondeu, mas não confirmou status=ok.",
          evidence: "python_health_payload_unconfirmed",
        };
      }

      const directorReady = body.diretor_executivo_registrado === true;
      return {
        status: directorReady ? "available" : "partial",
        summary: directorReady
          ? "Runtime Python e rota executiva /nura/diretoria confirmados."
          : "Runtime Python responde, mas ainda não confirmou o registro da rota executiva.",
        evidence: [
          typeof body.modelo === "string" ? `modelo=${body.modelo}` : null,
          typeof body.rag_carregado === "boolean" ? `rag=${body.rag_carregado ? "on" : "off"}` : null,
          typeof body.busca_web_disponivel === "boolean" ? `web_search=${body.busca_web_disponivel ? "on" : "off"}` : null,
          typeof body.token_interno_configurado === "boolean" ? `internal_token=${body.token_interno_configurado ? "configured" : "missing"}` : null,
        ].filter(Boolean).join(" · "),
      };
    } finally {
      clearTimeout(timeout);
    }
  });
}

async function paymentEventsProbe(db: any): Promise<ProbeResult> {
  return measureProbe("gateway_events_24h", "Eventos do gateway · últimas 24h", "database", async () => {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { data, error, count } = await db
      .from("financeiro_logs")
      .select("evento,validado,criado_em", { count: "exact" })
      .gte("criado_em", since)
      .order("criado_em", { ascending: false })
      .limit(500);
    if (error) throw new Error(error.code ?? "gateway_events_query_failed");

    const rows = data ?? [];
    const validados = rows.filter((row: { validado?: boolean | null }) => row.validado === true).length;
    const total = typeof count === "number" ? count : null;
    const complete = total !== null && total === rows.length;

    return {
      status: total === 0 && complete ? "empty" : complete ? "available" : "partial",
      records: total,
      summary: total === 0
        ? "Nenhum evento de gateway registrado nesta janela."
        : `${total ?? rows.length} evento(s) consultado(s); ${validados} marcado(s) como validados.`,
      evidence: complete ? "public.financeiro_logs · last_24h" : "amostra de até 500 registros; total ou leitura parcial",
    };
  });
}

async function ownerIntegrityProbe(db: any): Promise<ProbeResult> {
  return measureProbe("owner_integrity", "Integridade dos titulares do rebanho", "database", async () => {
    const { data: animals, error: animalError, count } = await db
      .from("animais")
      .select("user_id", { count: "exact" })
      .not("user_id", "is", null)
      .limit(5000);
    if (animalError) throw new Error(animalError.code ?? "animal_owner_query_failed");

    const distinctOwners = Array.from(new Set(
      (animals ?? [])
        .map((row: { user_id?: string | null }) => row.user_id)
        .filter((value: string | null | undefined): value is string => Boolean(value))
    ));
    const { data: profiles, error: profileError } = distinctOwners.length
      ? await db.from("profiles").select("id").in("id", distinctOwners)
      : { data: [], error: null };
    if (profileError) throw new Error(profileError.code ?? "profile_owner_query_failed");

    const known = new Set((profiles ?? []).map((row: { id: string }) => row.id));
    const unresolved = distinctOwners.filter((id) => !known.has(id)).length;
    const totalAnimals = typeof count === "number" ? count : null;
    const complete = totalAnimals !== null && totalAnimals === (animals ?? []).length;

    return {
      status: !complete ? "partial" : unresolved > 0 ? "partial" : totalAnimals === 0 ? "empty" : "available",
      records: totalAnimals,
      summary: unresolved > 0
        ? `${unresolved} titular(es) sem perfil público correspondente; ${distinctOwners.length - unresolved} titular(es) reconciliados.`
        : `${distinctOwners.length} titular(es) reconciliados em ${totalAnimals ?? "quantidade não consolidada"} animal(is).`,
      evidence: "public.animais.user_id × public.profiles.id",
    };
  });
}

async function performanceTelemetryProbe(db: any): Promise<ProbeResult> {
  return measureProbe("api_performance", "Telemetria de latência · últimas 1h", "observability", async () => {
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { data, error, count } = await db
      .from("function_performance_logs")
      .select("duration_ms,success,created_at", { count: "exact" })
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(1000);
    if (error) throw new Error(error.code ?? "performance_telemetry_query_failed");

    const rows = data ?? [];
    const durations = rows
      .map((row: { duration_ms?: number | null }) => Number(row.duration_ms))
      .filter((value: number) => Number.isFinite(value) && value >= 0)
      .sort((a: number, b: number) => a - b);
    const failed = rows.filter((row: { success?: boolean | null }) => row.success === false).length;
    const p95 = durations.length ? durations[Math.min(durations.length - 1, Math.ceil(durations.length * 0.95) - 1)] : null;
    const total = typeof count === "number" ? count : null;
    const complete = total !== null && total === rows.length;

    return {
      status: !complete ? "partial" : rows.length === 0 ? "empty" : "available",
      records: total,
      summary: rows.length === 0
        ? "Nenhum evento de desempenho instrumentado nesta janela; latência de APIs não pode ser inferida."
        : `${rows.length} execução(ões); ${failed} falha(s); p95 de ${p95?.toFixed(0) ?? "n/d"} ms.`,
      evidence: "public.function_performance_logs · last_1h",
    };
  });
}

async function sentryFeedProbe(): Promise<ProbeResult> {
  return measureProbe("sentry_feed", "Sentry · feed de ocorrências", "observability", async () => {
    const sdkConfigured = true; // DSN is present in sentry.server.config.ts and sentry.edge.config.ts.
    const apiConfigured = Boolean(
      process.env.SENTRY_AUTH_TOKEN?.trim() &&
      process.env.SENTRY_ORG?.trim() &&
      process.env.SENTRY_PROJECT?.trim()
    );

    return {
      status: "partial",
      records: null,
      summary: sdkConfigured && !apiConfigured
        ? "SDK Sentry configurado para ingestão; feed de ocorrências não consultável sem token e escopo de leitura."
        : apiConfigured
          ? "Credenciais de leitura presentes; ainda falta a consulta efetiva do feed de ocorrências à API Sentry."
          : "Feed de ocorrências não consultável: faltam token e escopo de leitura do Sentry.",
      evidence: apiConfigured ? "Sentry credentials present; issue feed not queried" : "SENTRY_AUTH_TOKEN / SENTRY_ORG / SENTRY_PROJECT missing",
    };
  });
}

async function externalLogsFeedProbe(): Promise<ProbeResult> {
  return measureProbe("vercel_runtime_feed", "Vercel Runtime Logs", "observability", async () => {
    const apiConfigured = Boolean(
      (process.env.VERCEL_API_TOKEN || process.env.VERCEL_TOKEN)?.trim()
    );
    return {
      status: "partial",
      records: null,
      summary: apiConfigured
        ? "Token de leitura presente; a consulta efetiva dos logs de runtime ainda não foi implementada."
        : "Logs de runtime da Vercel não são consultados pelo aplicativo; falta credencial de leitura.",
      evidence: apiConfigured ? "Vercel API token present; log feed not queried" : "read API token not configured",
    };
  });
}

async function renderMetricsFeedProbe(): Promise<ProbeResult> {
  return measureProbe("render_metrics_feed", "Render · métricas de infraestrutura", "observability", async () => {
    const configured = Boolean(process.env.RENDER_API_KEY?.trim());
    return {
      status: "partial",
      records: null,
      summary: configured
        ? "Credencial de leitura presente; CPU, memória e latência ainda não são consultadas pela Diretoria."
        : "O health check do runtime NURA é consultado diretamente; a API de métricas Render não está conectada ao painel.",
      evidence: configured ? "RENDER_API_KEY present; metrics feed not queried" : "RENDER_API_KEY not configured",
    };
  });
}

export async function getNuraDirectorLiveMonitor(): Promise<NuraLiveMonitorReport> {
  const authorization = await requireAdminMaster();
  if (authorization.status !== 200) {
    return {
      authorized: false,
      status: authorization.status as 401 | 403 | 500,
      reason: "admin_master_authorization_required",
    };
  }

  const generatedAt = new Date().toISOString();
  // Use a mesma URL oficial do snapshot executivo. SUPABASE_URL pode estar
  // vinculada a um ambiente diferente e não deve sobrepor NEXT_PUBLIC_SUPABASE_URL. 
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  const db = supabaseUrl && serviceRoleKey
    ? createClient(supabaseUrl, serviceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      }) as any
    : null;

  const dbProbes = db
    ? await Promise.all([
        countProbe(db, "profiles", "Perfis cadastrados", "profiles"),
        countProbe(db, "subscriptions", "Assinaturas", "assinaturas"),
        countProbe(db, "free_grants", "Concessões gratuitas", "promocoes_concessoes"),
        countProbe(db, "trials", "Trials", "assinaturas_trial"),
        countProbe(db, "animals", "Animais", "animais"),
        countProbe(db, "engorda", "Lotes de engorda", "engorda"),
        countProbe(db, "pastagem", "Pastagens", "pastagem"),
        countProbe(db, "piquetes", "Piquetes", "piquetes"),
        countProbe(db, "rtv_team", "Colaboradores RTV", "rtv_colaboradores"),
        countProbe(db, "rtv_wallet", "Carteiras RTV", "rtv_carteira"),
        countProbe(db, "rtv_attributions", "Atribuições RTV", "rtv_atribuicoes_vendas"),
        countProbe(db, "rtv_commissions", "Comissões RTV", "rtv_comissoes"),
        countProbe(db, "rtv_referrals", "Indicações e origem RTV", "rtv_indicacoes"),
        countProbe(db, "rtv_activities", "Atividades comerciais RTV", "rtv_atividades"),
        paymentEventsProbe(db),
        ownerIntegrityProbe(db),
        performanceTelemetryProbe(db),
      ])
    : [
        {
          id: "supabase_config",
          label: "Supabase",
          category: "database" as const,
          status: "unavailable" as const,
          latencyMs: null,
          records: null,
          summary: "SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY não estão configuradas no servidor.",
          evidence: "server configuration missing",
        },
      ];

  const externalProbes = await Promise.all([
    pythonHealthProbe(),
    sentryFeedProbe(),
    externalLogsFeedProbe(),
    renderMetricsFeedProbe(),
  ]);

  const applicationProbe: ProbeResult = {
    id: "vercel_request",
    label: "Aplicação Vercel",
    category: "application",
    status: "available",
    latencyMs: null,
    records: null,
    summary: "Esta chamada foi atendida pela aplicação; branch, commit e ambiente são identificados abaixo.",
    evidence: "current authenticated request",
  };

  const probes: NuraLiveProbe[] = [...dbProbes, ...externalProbes, applicationProbe].map((probe) => ({
    ...probe,
    checkedAt: generatedAt,
  }));

  const summary = {
    available: probes.filter((probe) => probe.status === "available").length,
    empty: probes.filter((probe) => probe.status === "empty").length,
    partial: probes.filter((probe) => probe.status === "partial").length,
    unavailable: probes.filter((probe) => probe.status === "unavailable").length,
  };
  const overall = summary.unavailable > 0
    ? "unavailable" as const
    : summary.partial > 0
      ? "attention" as const
      : "operational" as const;

  return {
    authorized: true,
    generatedAt,
    refreshIntervalSeconds: 30,
    overall,
    probes,
    summary,
    deployment: {
      environment: process.env.VERCEL_ENV || process.env.NODE_ENV || "unknown",
      branch: process.env.VERCEL_GIT_COMMIT_REF || null,
      commit: process.env.VERCEL_GIT_COMMIT_SHA || null,
      host: process.env.VERCEL_URL || null,
    },
    notes: [
      "Leitura em intervalos de 30 segundos; não é um stream de eventos em tempo real.",
      "Sentry SDK pode enviar eventos sem que a Diretoria tenha permissão de consultar o feed de ocorrências.",
      "Fonte vazia significa consulta concluída sem registros; não representa falha.",
      "Fonte parcial ou indisponível não deve ser interpretada como zero.",
      "A tela não executa gravações, migrações, alterações de permissões ou ações comerciais.",
    ],
  };
}
