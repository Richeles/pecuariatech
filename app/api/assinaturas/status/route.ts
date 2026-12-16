// =========================================================
// PECUARIATECH — STATUS CANÔNICO DE ACESSO
// ESR + Triângulo Espelhado 360°
// Fonte de identidade: Supabase Auth
// Fontes de entitlement: assinaturas, concessões e trial
// Leitura privilegiada somente no servidor, sempre filtrada por auth.uid().
// =========================================================

import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

import { createSupabaseServer } from "@/app/lib/supabase-server";
import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";
import { readRtvMembership } from "@/app/lib/rtv-membership";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

type FonteEntitlement = "assinatura" | "concessao_gratuita" | "patrocinio_cooperativa" | "trial";

type Entitlement = {
  plano: string;
  origem: FonteEntitlement;
  expires_at: string | null;
  desconto_percentual: number;
};

type PlanoCatalogo = {
  codigo: string;
  nivel_ordem: number;
};

const CACHE_HEADERS = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate",
};

const ALIASES: Record<string, string> = {
  pro: "profissional",
  enterprise: "empresarial",
  dominus: "premium_dominus",
};

function normalizarPlano(valor: unknown): string {
  const codigo = String(valor ?? "").trim().toLowerCase();
  return ALIASES[codigo] ?? codigo;
}

function dataLocalBrasil(): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Campo_Grande",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));

  return `${values.year}-${values.month}-${values.day}`;
}

function diasRestantes(expiracao: string | null): number {
  if (!expiracao) return 0;

  const agora = Date.now();
  const dataFim = /^\d{4}-\d{2}-\d{2}$/.test(expiracao)
    ? new Date(`${expiracao}T23:59:59.999-04:00`).getTime()
    : new Date(expiracao).getTime();

  if (!Number.isFinite(dataFim) || dataFim <= agora) return 0;

  return Math.ceil((dataFim - agora) / (1000 * 60 * 60 * 24));
}

function beneficiosDoNivel(nivel: number) {
  if (nivel >= 999) {
    return {
      all: true,
      rebanho: true,
      pastagem: true,
      financeiro: true,
      financeiro_profissional: true,
      financeiro_ultra: true,
      cfo: true,
      cfo_ultra: true,
      motor_pi: true,
      engorda_base: true,
      engorda_ultra: true,
      multiusuario: true,
      esg: true,
    };
  }

  return {
    all: false,
    rebanho: true,
    pastagem: true,
    engorda_base: nivel >= 2,
    // Financeiro essencial integra todos os planos ativos.
    // Profundidade profissional e ultra permanece diferenciada por nível.
    financeiro: nivel >= 1,
    financeiro_profissional: nivel >= 2,
    financeiro_ultra: nivel >= 3,
    cfo: nivel >= 3,
    cfo_ultra: nivel >= 3,
    motor_pi: nivel >= 3,
    engorda_ultra: nivel >= 3,
    multiusuario: nivel >= 4,
    esg: nivel >= 3,
  };
}

function respostaInativa(reason: string, status = 200, gestorCooperativa?: boolean) {
  return NextResponse.json(
    {
      ativo: false,
      plano: "starter",
      nivel: 0,
      expires_at: null,
      dias_restantes: 0,
      beneficios: {
        all: false,
        rebanho: false,
        pastagem: false,
        financeiro: false,
        financeiro_profissional: false,
        financeiro_ultra: false,
        cfo: false,
        cfo_ultra: false,
        motor_pi: false,
        engorda_base: false,
        engorda_ultra: false,
        multiusuario: false,
        esg: false,
      },
      is_admin: false,
      assinatura_paga_ativa: false,
      origem: null,
      desconto_percentual: 0,
      ...(gestorCooperativa !== undefined && { gestor_cooperativa: gestorCooperativa }),
      reason,
    },
    { status, headers: CACHE_HEADERS }
  );
}

function respostaAtiva(
  plano: string,
  nivel: number,
  entitlement: Entitlement,
  planoPago: string | null,
  gestorCooperativa?: boolean
) {
  return NextResponse.json(
    {
      ativo: true,
      plano,
      nivel,
      beneficios: beneficiosDoNivel(nivel),
      is_admin: false,
      assinatura_paga_ativa: planoPago !== null,
      plano_pago: planoPago,
      expires_at: entitlement.expires_at,
      dias_restantes: diasRestantes(entitlement.expires_at),
      origem: entitlement.origem,
      desconto_percentual: entitlement.desconto_percentual,
      ...(gestorCooperativa !== undefined && { gestor_cooperativa: gestorCooperativa }),
      reason: entitlement.origem,
    },
    { status: 200, headers: CACHE_HEADERS }
  );
}

function respostaMaster() {
  return NextResponse.json(
    {
      ativo: true,
      plano: "master",
      nivel: 999,
      beneficios: beneficiosDoNivel(999),
      is_admin: true,
      assinatura_paga_ativa: false,
      expires_at: null,
      dias_restantes: 365,
      origem: "admin_master",
      desconto_percentual: 0,
      reason: "admin_override",
    },
    { status: 200, headers: CACHE_HEADERS }
  );
}

function criarClienteLeituraPrivilegiada() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) return null;

  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export async function GET(request?: Request) {
  try {
    // Z: a sessão é sempre validada antes de qualquer consulta privilegiada.
    const authClient = await createSupabaseServer();
    const {
      data: { user },
      error: authError,
    } = await authClient.auth.getUser();

    if (authError) {
      console.error("[PLAN_STATUS][AUTH]", {
        code: authError.code,
        status: authError.status,
      });
      return respostaInativa("user_error", 401);
    }

    if (!user) return respostaInativa("no_session", 401);

    // Admin Master é reconhecido exclusivamente pela autorização server-side
    // baseada em admin_users; e-mail isolado não concede privilégios.

    const adminAuthorization = await requireAdminMaster();

    if (adminAuthorization.authorized) return respostaMaster();

    if (adminAuthorization.status === 401) {
      return respostaInativa("no_session", 401);
    }

    if (adminAuthorization.status === 500) {
      console.error("[PLAN_STATUS][ADMIN]", "admin_authorization_unavailable");
      return respostaInativa("admin_authorization_unavailable", 503);
    }

    const { data: rtv, error: rtvError } = await readRtvMembership(authClient, user.id);
    if (rtvError) return respostaInativa("rtv_classification_unavailable", 503);
    if (rtv) return respostaInativa("rtv_operational_access_denied");

    const service = criarClienteLeituraPrivilegiada();

    if (!service) {
      console.error("[PLAN_STATUS]", "supabase_server_config_missing");
      return respostaInativa("supabase_server_config_missing", 503);
    }

    const agora = new Date().toISOString();
    const hoje = dataLocalBrasil();
    const incluirCooperativa = request && new URL(request.url).searchParams.get("incluir_cooperativa") === "1";

    // Y: essas tabelas não possuem políticas SELECT para authenticated.
    // A Service Role fica exclusivamente no servidor e cada leitura é
    // limitada ao user.id que acabou de ser validado pelo Supabase Auth.
    const [concessaoResult, assinaturaResult, trialResult, patrocinioResult, operadorResult] = await Promise.all([
      service
        .from("promocoes_concessoes")
        .select("plano,desconto,data_inicio,data_fim,ativo")
        .eq("user_id", user.id)
        .eq("ativo", true)
        .lte("data_inicio", agora)
        .gt("data_fim", agora)
        .order("data_fim", { ascending: false })
        .limit(1)
        .maybeSingle(),

      service
        .from("assinaturas")
        .select("plano,status,data_inicio,data_fim,atualizado_em,valor_pago")
        .eq("user_id", user.id)
        .in("status", ["ativo", "ativa"])
        .lte("data_inicio", hoje)
        .gte("data_fim", hoje)
        .order("atualizado_em", { ascending: false })
        .limit(1)
        .maybeSingle(),

      service
        .from("assinaturas_trial")
        .select("started_at,expires_at,status")
        .eq("user_id", user.id)
        .eq("status", "ativo")
        .lte("started_at", agora)
        .gt("expires_at", agora)
        .order("expires_at", { ascending: false })
        .limit(1)
        .maybeSingle(),

      service.rpc("cooperativa_vigencia", { p_usuario: user.id }),

      incluirCooperativa
        ? service.from("cooperativa_pacotes").select("id").eq("operador_id", user.id).limit(1).maybeSingle()
        : null,
    ]);

    if (operadorResult?.error) {
      console.error("[PLAN_STATUS][OPERADOR_COOPERATIVA]", operadorResult.error.code);
    }
    const gestorCooperativa = operadorResult === null ? undefined : !operadorResult.error && !!operadorResult.data;

    const sourceError =
      concessaoResult.error ??
      assinaturaResult.error ??
      trialResult.error;

    if (sourceError) {
      console.error("[PLAN_STATUS][SOURCES]", {
        code: sourceError.code,
        message: sourceError.message,
      });
      return respostaInativa("subscription_source_unavailable", 503, gestorCooperativa);
    }

    const entitlements: Entitlement[] = [];

    if (patrocinioResult.error && patrocinioResult.error.code !== "PGRST202") {
      console.error("[PLAN_STATUS][COOPERATIVAS]", patrocinioResult.error.code);
    }
    if (!patrocinioResult.error && typeof patrocinioResult.data === "string") {
      entitlements.push({
        plano: "premium_dominus",
        origem: "patrocinio_cooperativa",
        expires_at: patrocinioResult.data,
        desconto_percentual: 100,
      });
    }

    if (concessaoResult.data) {
      entitlements.push({
        plano: normalizarPlano(concessaoResult.data.plano),
        origem: "concessao_gratuita",
        expires_at: concessaoResult.data.data_fim,
        desconto_percentual: Number(concessaoResult.data.desconto) || 100,
      });
    }

    if (assinaturaResult.data) {
      entitlements.push({
        plano: normalizarPlano(assinaturaResult.data.plano),
        origem: "assinatura",
        expires_at: assinaturaResult.data.data_fim,
        desconto_percentual: 0,
      });
    }

    // O schema atual do trial não armazena plano. Até existir um plano
    // escolhido no registro, o trial concede somente o nível Básico.
    if (trialResult.data) {
      entitlements.push({
        plano: "basico",
        origem: "trial",
        expires_at: trialResult.data.expires_at,
        desconto_percentual: 100,
      });
    }

    if (entitlements.length === 0) {
      return respostaInativa("no_active_entitlement", 200, gestorCooperativa);
    }

    const planCodes = Array.from(
      new Set(entitlements.map((item) => item.plano))
    );

    const { data: catalogo, error: catalogError } = await service
      .from("planos")
      .select("codigo,nivel_ordem,ativo")
      .in("codigo", planCodes)
      .eq("ativo", true);

    if (catalogError) {
      console.error("[PLAN_STATUS][CATALOG]", catalogError.code);
      return respostaInativa("plan_catalog_unavailable", 503, gestorCooperativa);
    }

    const levels = new Map<string, number>();

    for (const item of (catalogo ?? []) as PlanoCatalogo[]) {
      levels.set(item.codigo, Number(item.nivel_ordem));
    }

    const validEntitlements = entitlements
      .map((item) => ({
        ...item,
        nivel: levels.get(item.plano) ?? 0,
      }))
      .filter((item) => item.nivel > 0);

    if (validEntitlements.length !== entitlements.length) {
      console.error("[PLAN_STATUS][CATALOG]", "active_plan_missing_from_catalog");
      return respostaInativa("plan_catalog_entry_missing", 503, gestorCooperativa);
    }

    // Não reduz um plano pago quando existe uma concessão simultânea
    // de nível inferior. Uma concessão de nível superior, aprovada pelo
    // Admin Master, libera o nível concedido enquanto estiver vigente.
    validEntitlements.sort((a, b) => {
      if (b.nivel !== a.nivel) return b.nivel - a.nivel;

      const expiryA = a.expires_at
        ? new Date(a.expires_at).getTime()
        : Number.MAX_SAFE_INTEGER;
      const expiryB = b.expires_at
        ? new Date(b.expires_at).getTime()
        : Number.MAX_SAFE_INTEGER;

      if (expiryB !== expiryA) return expiryB - expiryA;

      const priority = {
        assinatura: 0,
        concessao_gratuita: 1,
        patrocinio_cooperativa: 2,
        trial: 3,
      } satisfies Record<FonteEntitlement, number>;

      return priority[a.origem] - priority[b.origem];
    });

    const selected = validEntitlements[0];

    return respostaAtiva(
      selected.plano,
      selected.nivel,
      selected,
      assinaturaResult.data && Number(assinaturaResult.data.valor_pago) > 0
        ? normalizarPlano(assinaturaResult.data.plano)
        : null,
      gestorCooperativa
    );
  } catch (error) {
    console.error(
      "[PLAN_STATUS][UNHANDLED]",
      error instanceof Error ? error.message : "unknown_error"
    );
    return respostaInativa("subscription_status_unavailable", 503);
  }
}
