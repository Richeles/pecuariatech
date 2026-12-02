import "server-only";

import { createClient } from "@supabase/supabase-js";

import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";

type SubscriptionRow = {
  status: string;
  plano: string;
};

type SubscriptionSource = {
  source: "public.assinaturas";
  status: "available" | "empty" | "partial" | "unavailable";
  totalRecords: number | null;
  analyzedRecords: number;
  complete: boolean;
  activeRecords: number | null;
  plans: Record<string, number> | null;
  issue?: string;
  note: string;
};

export type NuraDirectorOverview =
  | {
      authorized: false;
      status: 401 | 403 | 500;
      reason: string;
    }
  | {
      authorized: true;
      generatedAt: string;
      assinaturas: SubscriptionSource;
    };

function unavailable(issue: string): NuraDirectorOverview {
  return {
    authorized: true,
    generatedAt: new Date().toISOString(),
    assinaturas: {
      source: "public.assinaturas",
      status: "unavailable",
      totalRecords: null,
      analyzedRecords: 0,
      complete: false,
      activeRecords: null,
      plans: null,
      issue,
      note:
        "A fonte não pôde ser consultada. Nenhum indicador foi substituído por zero.",
    },
  };
}

export async function getNuraDirectorOverview(): Promise<NuraDirectorOverview> {
  // REGRA Z: validar Admin Master antes de utilizar Service Role.
  const authorization = await requireAdminMaster();

  if (authorization.status !== 200) {
    return {
      authorized: false,
      status: authorization.status,
      reason: "admin_master_authorization_required",
    };
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    return unavailable("supabase_server_config_missing");
  }

  try {
    // Cliente exclusivamente server-side.
    // Nenhuma chave é retornada ao navegador.
    const supabase = createClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      }
    );

    // Somente colunas necessárias aos indicadores agregados.
    // Limite explícito para não transformar a consulta em exportação irrestrita.
    const {
      data,
      error,
      count,
    } = await supabase
      .from("assinaturas")
      .select("status, plano", { count: "exact" })
      .limit(1000);

    if (error) {
      console.error(
        "[NURA_DIRETORIA][ASSINATURAS]",
        error.code ?? "query_failed"
      );

      return unavailable("subscriptions_query_failed");
    }

    const rows = (data ?? []) as SubscriptionRow[];

    const complete =
      typeof count === "number" &&
      count === rows.length;

    const totalRecords =
      typeof count === "number" ? count : null;

    const activeRecords = rows.filter(
      (row) => row.status === "ativo"
    ).length;

    const plans: Record<string, number> = {};

    for (const row of rows) {
      const plan =
        typeof row.plano === "string" && row.plano.trim()
          ? row.plano.trim()
          : "sem_plano";

      plans[plan] = (plans[plan] ?? 0) + 1;
    }

    const status =
      complete && totalRecords === 0
        ? "empty"
        : complete
          ? "available"
          : "partial";

    return {
      authorized: true,
      generatedAt: new Date().toISOString(),

      assinaturas: {
        source: "public.assinaturas",
        status,
        totalRecords,
        analyzedRecords: rows.length,
        complete,
        activeRecords: complete ? activeRecords : null,
        plans: complete ? plans : null,

        note:
          "Fonte de estado atual das assinaturas. Não representa histórico de pagamentos nem receita reconhecida.",
      },
    };

  } catch (error) {
    console.error(
      "[NURA_DIRETORIA][OVERVIEW]",
      error instanceof Error ? error.message : "unknown_error"
    );

    return unavailable("subscriptions_runtime_error");
  }
}