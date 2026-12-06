import "server-only";

import { createClient } from "@supabase/supabase-js";
import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";

type SourceStatus = "available" | "empty" | "partial" | "unavailable";

type CountMetric = {
  source: string;
  status: SourceStatus;
  records: number | null;
  analyzedRecords: number;
  complete: boolean;
  issue?: string;
  note: string;
};

type SubscriptionMetric = {
  source: "public.assinaturas";
  status: SourceStatus;
  totalRecords: number | null;
  analyzedRecords: number;
  complete: boolean;
  activeRecords: number | null;
  plans: Record<string, number> | null;
  byStatus: Record<string, number> | null;
  issue?: string;
  note: string;
};

type GatewayMetric = {
  source: "public.financeiro_logs";
  status: SourceStatus;
  totalEvents: number | null;
  analyzedEvents: number;
  validatedEvents: number | null;
  unvalidatedEvents: number | null;
  complete: boolean;
  issue?: string;
  note: string;
};

type TenantFinanceMetric = {
  source: "public.vw_financeiro_resumo";
  status: SourceStatus;
  holders: number | null;
  totalReceitas: number | null;
  totalDespesas: number | null;
  resultado: number | null;
  volumeMovimentado: number | null;
  quantidadeReceitas: number | null;
  quantidadeDespesas: number | null;
  totalMovimentacoes: number | null;
  complete: boolean;
  issue?: string;
  note: string;
};

type AdminFinanceMetric = {
  source: "public.vw_financeiro_resumo";
  status: SourceStatus;
  receitaBruta: number | null;
  despesas: number | null;
  resultadoOperacional: number | null;
  volumeMovimentado: number | null;
  quantidadeReceitas: number | null;
  quantidadeDespesas: number | null;
  totalMovimentacoes: number | null;
  complete: boolean;
  issue?: string;
  note: string;
};

type ProducerAccountsMetric = {
  source: "public.animais";
  status: SourceStatus;
  accountsWithHerd: number | null;
  animals: number | null;
  analyzedAnimals: number;
  complete: boolean;
  issue?: string;
  note: string;
};

type CheckoutLeadMetric = {
  source: "public.leads_checkout_abandonado";
  status: SourceStatus;
  total: number | null;
  recovered: number | null;
  pending: number | null;
  unknownStatus: number | null;
  analyzedRecords: number;
  complete: boolean;
  issue?: string;
  note: string;
};

type ApplicationMetric = {
  source: "vercel_runtime_environment";
  environment: string;
  host: string | null;
  branch: string | null;
  commit: string | null;
  nuraGatewayConfigured: boolean;
  note: string;
};

type PricingMetric = {
  source: "public.planos_precos";
  status: SourceStatus;
  complete: boolean;
  records: Array<{
    codigo: string;
    precoAtual: number | null;
    precoMensal: number | null;
  }> | null;
  issue?: string;
  note: string;
};

export type NuraOperationalSnapshot =
  | {
      authorized: false;
      status: 401 | 403 | 500 | 503;
      reason: string;
    }
  | {
      authorized: true;
      generatedAt: string;
      scope: "aggregated_operational_snapshot";
      aplicacao: ApplicationMetric;
      assinaturas: SubscriptionMetric;
      modulos: Record<string, CountMetric>;
      perfis: CountMetric;
      pagamentosGateway: GatewayMetric;
      precosConfigurados: PricingMetric;
      financeiroTitulares: TenantFinanceMetric;
      financeiroAdmin: AdminFinanceMetric;
      produtores: ProducerAccountsMetric;
      leadsCheckout: CheckoutLeadMetric;
      rtv: {
        colaboradoresAtivos: CountMetric;
        carteira: CountMetric;
        atribuicoes: CountMetric;
        comissoes: CountMetric;
      };
      telemetria: {
        status: "not_connected";
        applicationLogs: false;
        apiLatency: false;
        pageUsage: false;
        authFailureEvents: false;
        note: string;
      };
      alertas: string[];
    };

function toFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function emptyCount(source: string, status: SourceStatus = "unavailable", issue?: string): CountMetric {
  return {
    source,
    status,
    records: null,
    analyzedRecords: 0,
    complete: false,
    ...(issue ? { issue } : {}),
    note: "A fonte não foi consolidada. Ausência de dados não foi convertida em zero.",
  };
}

async function countRows(
  db: any,
  table: string,
  filters: Record<string, string | boolean> = {}
): Promise<CountMetric> {
  try {
    let query = db.from(table).select("id", { count: "exact", head: true });
    for (const [column, value] of Object.entries(filters)) {
      query = query.eq(column, value);
    }

    const { count, error } = await query;
    if (error || typeof count !== "number") {
      console.error("[NURA_DIRETORIA][COUNT]", table, error?.code ?? "count_unavailable");
      return emptyCount(`public.${table}`, "unavailable", "count_query_failed");
    }

    return {
      source: `public.${table}`,
      status: count === 0 ? "empty" : "available",
      records: count,
      analyzedRecords: count,
      complete: true,
      note: "Contagem agregada somente para leitura.",
    };
  } catch {
    return emptyCount(`public.${table}`, "unavailable", "count_runtime_error");
  }
}

async function readSubscriptions(db: any): Promise<SubscriptionMetric> {
  try {
    const { data, error, count } = await db
      .from("assinaturas")
      .select("status, plano", { count: "exact" })
      .limit(5000);

    if (error) {
      console.error("[NURA_DIRETORIA][ASSINATURAS]", error.code ?? "query_failed");
      return {
        source: "public.assinaturas", status: "unavailable", totalRecords: null,
        analyzedRecords: 0, complete: false, activeRecords: null, plans: null,
        byStatus: null, issue: "subscriptions_query_failed",
        note: "A fonte não pôde ser consultada; não representa receita nem pagamentos.",
      };
    }

    const rows = (data ?? []) as Array<{ status?: string | null; plano?: string | null }>;
    const complete = typeof count === "number" && count === rows.length;
    const plans: Record<string, number> = {};
    const byStatus: Record<string, number> = {};

    for (const row of rows) {
      const plan = row.plano?.trim() || "sem_plano";
      const status = row.status?.trim().toLowerCase() || "sem_status";
      plans[plan] = (plans[plan] ?? 0) + 1;
      byStatus[status] = (byStatus[status] ?? 0) + 1;
    }

    const totalRecords = typeof count === "number" ? count : null;
    return {
      source: "public.assinaturas",
      status: totalRecords === 0 && complete ? "empty" : complete ? "available" : "partial",
      totalRecords,
      analyzedRecords: rows.length,
      complete,
      activeRecords: complete ? rows.filter((row) => row.status?.toLowerCase() === "ativo").length : null,
      plans: complete ? plans : null,
      byStatus: complete ? byStatus : null,
      note: "Estado atual da fonte de assinaturas. Não representa histórico de pagamentos nem receita reconhecida.",
    };
  } catch {
    return {
      source: "public.assinaturas", status: "unavailable", totalRecords: null,
      analyzedRecords: 0, complete: false, activeRecords: null, plans: null,
      byStatus: null, issue: "subscriptions_runtime_error",
      note: "Falha de execução ao consultar assinaturas.",
    };
  }
}

async function readGatewayEvents(db: any): Promise<GatewayMetric> {
  try {
    const { data, error, count } = await db
      .from("financeiro_logs")
      .select("validado", { count: "exact" })
      .limit(5000);

    if (error) {
      console.error("[NURA_DIRETORIA][GATEWAY]", error.code ?? "query_failed");
      return {
        source: "public.financeiro_logs", status: "unavailable", totalEvents: null,
        analyzedEvents: 0, validatedEvents: null, unvalidatedEvents: null,
        complete: false, issue: "gateway_logs_query_failed",
        note: "Logs de pagamento indisponíveis; nenhum valor foi reconhecido como receita.",
      };
    }

    const rows = (data ?? []) as Array<{ validado?: boolean | null }>;
    const complete = typeof count === "number" && count === rows.length;
    const validated = rows.filter((row) => row.validado === true).length;
    const total = typeof count === "number" ? count : null;

    return {
      source: "public.financeiro_logs",
      status: total === 0 && complete ? "empty" : complete ? "available" : "partial",
      totalEvents: total,
      analyzedEvents: rows.length,
      validatedEvents: complete ? validated : null,
      unvalidatedEvents: complete && total !== null ? total - validated : null,
      complete,
      note: "O campo validado é um marcador do log. Não equivale, isoladamente, a receita contábil reconhecida ou conciliação bancária.",
    };
  } catch {
    return {
      source: "public.financeiro_logs", status: "unavailable", totalEvents: null,
      analyzedEvents: 0, validatedEvents: null, unvalidatedEvents: null,
      complete: false, issue: "gateway_logs_runtime_error",
      note: "Falha de execução ao consultar logs de pagamento.",
    };
  }
}

async function readCheckoutLeads(db: any): Promise<CheckoutLeadMetric> {
  try {
    // Somente contagens agregadas. Nunca ler nem enviar e-mails ou dados pessoais à NURA.
    const { data, error, count } = await db
      .from("leads_checkout_abandonado")
      .select("recuperado", { count: "exact" })
      .limit(5000);

    if (error) {
      console.error("[NURA_DIRETORIA][CHECKOUT_LEADS]", error.code ?? "query_failed");
      return {
        source: "public.leads_checkout_abandonado",
        status: "unavailable",
        total: null,
        recovered: null,
        pending: null,
        unknownStatus: null,
        analyzedRecords: 0,
        complete: false,
        issue: "checkout_leads_query_failed",
        note: "Contagem de checkouts abandonados indisponível.",
      };
    }

    const rows = (data ?? []) as Array<{ recuperado?: boolean | null }>;
    const complete = typeof count === "number" && count === rows.length;
    const recovered = rows.filter((row) => row.recuperado === true).length;
    const pending = rows.filter((row) => row.recuperado === false).length;
    const unknownStatus = rows.filter((row) => row.recuperado == null).length;

    return {
      source: "public.leads_checkout_abandonado",
      status: !complete ? "partial" : rows.length === 0 ? "empty" : "available",
      total: complete ? count : null,
      recovered: complete ? recovered : null,
      pending: complete ? pending : null,
      unknownStatus: complete ? unknownStatus : null,
      analyzedRecords: rows.length,
      complete,
      note: "Registros de checkout abandonado, não representam todos os leads, prospects, vendas ou conversões de marketing. Somente contagens agregadas; dados pessoais não são enviados à NURA.",
    };
  } catch {
    return {
      source: "public.leads_checkout_abandonado",
      status: "unavailable",
      total: null,
      recovered: null,
      pending: null,
      unknownStatus: null,
      analyzedRecords: 0,
      complete: false,
      issue: "checkout_leads_runtime_error",
      note: "Falha ao contar checkouts abandonados.",
    };
  }
}

async function readProducerAccounts(db: any): Promise<ProducerAccountsMetric> {
  try {
    const { data, error, count } = await db
      .from("animais")
      .select("user_id", { count: "exact" })
      .not("user_id", "is", null)
      .limit(5000);

    if (error) {
      console.error("[NURA_DIRETORIA][PRODUTORES]", error.code ?? "query_failed");
      return {
        source: "public.animais",
        status: "unavailable",
        accountsWithHerd: null,
        animals: null,
        analyzedAnimals: 0,
        complete: false,
        issue: "producer_accounts_query_failed",
        note: "Não foi possível contar titulares com rebanho cadastrado.",
      };
    }

    const rows = (data ?? []) as Array<{ user_id?: string | null }>;
    const complete = typeof count === "number" && count === rows.length;
    const distinctAccounts = new Set(
      rows.map((row) => row.user_id).filter((value): value is string => Boolean(value))
    );

    return {
      source: "public.animais",
      status: !complete ? "partial" : rows.length === 0 ? "empty" : "available",
      accountsWithHerd: complete ? distinctAccounts.size : null,
      animals: complete ? rows.length : null,
      analyzedAnimals: rows.length,
      complete,
      note: "Conta distinta com ao menos um animal cadastrado. É um indicador operacional de titulares com rebanho, não uma classificação cadastral de todos os pecuaristas.",
    };
  } catch {
    return {
      source: "public.animais",
      status: "unavailable",
      accountsWithHerd: null,
      animals: null,
      analyzedAnimals: 0,
      complete: false,
      issue: "producer_accounts_runtime_error",
      note: "Falha de execução ao contar titulares com rebanho.",
    };
  }
}

async function readAdminFinance(
  db: any,
  adminUserId: string
): Promise<AdminFinanceMetric> {
  try {
    // Mesma view financeira oficial do CFO, limitada à identidade Admin Master autenticada.
    const { data, error, count } = await db
      .from("vw_financeiro_resumo")
      .select(
        "total_receitas, total_despesas, lucro, qtde_receitas, qtde_despesas",
        { count: "exact" }
      )
      .eq("user_id", adminUserId)
      .maybeSingle();

    if (error) {
      console.error("[NURA_DIRETORIA][FINANCEIRO_ADMIN]", error.code ?? "query_failed");
      return {
        source: "public.vw_financeiro_resumo",
        status: "unavailable",
        receitaBruta: null,
        despesas: null,
        resultadoOperacional: null,
        volumeMovimentado: null,
        quantidadeReceitas: null,
        quantidadeDespesas: null,
        totalMovimentacoes: null,
        complete: false,
        issue: "admin_finance_query_failed",
        note: "Financeiro da conta Admin Master indisponível.",
      };
    }

    if (!data) {
      return {
        source: "public.vw_financeiro_resumo",
        status: count === 0 ? "empty" : "unavailable",
        receitaBruta: null,
        despesas: null,
        resultadoOperacional: null,
        volumeMovimentado: null,
        quantidadeReceitas: null,
        quantidadeDespesas: null,
        totalMovimentacoes: null,
        complete: count === 0,
        ...(count === 0 ? {} : { issue: "admin_finance_count_unavailable" }),
        note: "A view foi consultada para a identidade Admin Master e não encontrou lançamentos. Isso não prova receita corporativa zero fora desta fonte.",
      };
    }

    const row = data as Record<string, unknown>;
    const receitaBruta = toFiniteNumber(row.total_receitas);
    const despesas = toFiniteNumber(row.total_despesas);
    const resultadoOperacional = toFiniteNumber(row.lucro);
    const volumeMovimentado =
      receitaBruta !== null && despesas !== null
        ? Number((receitaBruta + despesas).toFixed(2))
        : null;
    const quantidadeReceitas = toFiniteNumber(row.qtde_receitas);
    const quantidadeDespesas = toFiniteNumber(row.qtde_despesas);
    const complete = [
      receitaBruta,
      despesas,
      resultadoOperacional,
      volumeMovimentado,
      quantidadeReceitas,
      quantidadeDespesas,
    ].every((value) => value !== null);

    return {
      source: "public.vw_financeiro_resumo",
      status: complete ? "available" : "partial",
      receitaBruta,
      despesas,
      resultadoOperacional,
      volumeMovimentado,
      quantidadeReceitas,
      quantidadeDespesas,
      totalMovimentacoes:
        complete ? (quantidadeReceitas ?? 0) + (quantidadeDespesas ?? 0) : null,
      complete,
      ...(complete ? {} : { issue: "admin_finance_partial" }),
      note: "Indicadores da conta vinculada à identidade Admin Master. O volume lançado soma receitas e despesas, não é fluxo de caixa liquidado. Só representa escrituração corporativa se os lançamentos forem destinados à própria PecuariaTech; não misturar com finanças dos titulares.",
    };
  } catch {
    return {
      source: "public.vw_financeiro_resumo",
      status: "unavailable",
      receitaBruta: null,
      despesas: null,
      resultadoOperacional: null,
      volumeMovimentado: null,
      quantidadeReceitas: null,
      quantidadeDespesas: null,
      totalMovimentacoes: null,
      complete: false,
      issue: "admin_finance_runtime_error",
      note: "Falha ao consultar o financeiro da conta Admin Master.",
    };
  }
}

async function readTenantFinance(
  db: any,
  excludedAdminUserId: string
): Promise<TenantFinanceMetric> {
  try {
    const { data, error, count } = await db
      .from("vw_financeiro_resumo")
      .select("user_id, total_receitas, total_despesas, lucro, receita_bruta, custo_operacional, lucro_liquido, qtde_receitas, qtde_despesas", { count: "exact" })
      .neq("user_id", excludedAdminUserId)
      .limit(500);

    if (error) {
      console.error("[NURA_DIRETORIA][FINANCEIRO_TITULARES]", error.code ?? "query_failed");
      return {
        source: "public.vw_financeiro_resumo", status: "unavailable", holders: null,
        totalReceitas: null, totalDespesas: null, resultado: null,
        quantidadeReceitas: null, quantidadeDespesas: null, totalMovimentacoes: null, volumeMovimentado: null, complete: false,
        issue: "tenant_finance_query_failed",
        note: "Visão financeira dos titulares indisponível.",
      };
    }

    const rows = (data ?? []) as Array<Record<string, unknown>>;
    const complete = typeof count === "number" && count === rows.length;
    const sum = (key: string): number | null => {
      const values = rows.map((row) => toFiniteNumber(row[key]));
      if (values.some((value) => value === null)) return null;
      return values.reduce<number>((total, value) => total + (value ?? 0), 0);
    };
    const holders = new Set(rows.map((row) => row.user_id).filter(Boolean)).size;

    return {
      source: "public.vw_financeiro_resumo",
      status: count === 0 && complete ? "empty" : complete ? "available" : "partial",
      holders: complete ? holders : null,
      totalReceitas: complete ? sum("total_receitas") : null,
      totalDespesas: complete ? sum("total_despesas") : null,
      resultado: complete ? sum("lucro") : null,
      quantidadeReceitas: complete ? sum("qtde_receitas") : null,
      quantidadeDespesas: complete ? sum("qtde_despesas") : null,
      totalMovimentacoes:
        complete && sum("qtde_receitas") !== null && sum("qtde_despesas") !== null
          ? (sum("qtde_receitas") ?? 0) + (sum("qtde_despesas") ?? 0)
          : null,
      volumeMovimentado:
        complete && sum("total_receitas") !== null && sum("total_despesas") !== null
          ? (sum("total_receitas") ?? 0) + (sum("total_despesas") ?? 0)
          : null,
      complete,
      note: "Agregação financeira de outros titulares, excluindo a identidade Admin Master. Volume movimentado soma receitas e despesas registradas; resultado é receita menos despesa classificada. Não representa faturamento, caixa ou lucro contábil da PecuariaTech.",
    };
  } catch {
    return {
      source: "public.vw_financeiro_resumo", status: "unavailable", holders: null,
      totalReceitas: null, totalDespesas: null, resultado: null,
      quantidadeReceitas: null, quantidadeDespesas: null, totalMovimentacoes: null, volumeMovimentado: null, complete: false,
      issue: "tenant_finance_runtime_error",
      note: "Falha de execução ao consultar a visão financeira dos titulares.",
    };
  }
}

async function readConfiguredPrices(db: any): Promise<PricingMetric> {
  try {
    const { data, error, count } = await db
      .from("planos_precos")
      .select("plano_codigo, preco_atual, preco_mensal", { count: "exact" })
      .eq("ativo", true)
      .limit(100);

    if (error) {
      console.error("[NURA_DIRETORIA][PRECOS]", error.code ?? "query_failed");
      return {
        source: "public.planos_precos", status: "unavailable", complete: false,
        records: null, issue: "pricing_query_failed",
        note: "Preços configurados indisponíveis.",
      };
    }

    const rows = (data ?? []) as Array<Record<string, unknown>>;
    const complete = typeof count === "number" && count === rows.length;
    return {
      source: "public.planos_precos",
      status: count === 0 && complete ? "empty" : complete ? "available" : "partial",
      complete,
      records: complete ? rows.map((row) => ({
        codigo: typeof row.plano_codigo === "string" ? row.plano_codigo : "plano_sem_codigo",
        precoAtual: toFiniteNumber(row.preco_atual),
        precoMensal: toFiniteNumber(row.preco_mensal),
      })) : null,
      note: "Tabela de preços configurados. Preço de tabela não é pagamento recebido nem faturamento reconhecido.",
    };
  } catch {
    return {
      source: "public.planos_precos", status: "unavailable", complete: false,
      records: null, issue: "pricing_runtime_error",
      note: "Falha de execução ao consultar preços configurados.",
    };
  }
}

function getApplicationMetric(): ApplicationMetric {
  const nuraGatewayConfigured = Boolean(
    process.env.NURA_PYTHON_URL?.trim() &&
    process.env.NURA_INTERNAL_TOKEN?.trim()
  );

  return {
    source: "vercel_runtime_environment",
    environment: process.env.VERCEL_ENV || process.env.NODE_ENV || "unknown",
    host: process.env.VERCEL_URL || null,
    branch: process.env.VERCEL_GIT_COMMIT_REF || null,
    commit: process.env.VERCEL_GIT_COMMIT_SHA || null,
    nuraGatewayConfigured,
    note: "Metadados do deployment que atende esta consulta. Identificam o artefato web atual; não comprovam disponibilidade ponta a ponta, histórico de deploy ou conexão funcional de serviços externos. A presença das configurações do gateway não substitui um teste de execução.",
  };
}

export async function getNuraDirectorOperationalSnapshot(): Promise<NuraOperationalSnapshot> {
  const authorization = await requireAdminMaster();
  if (authorization.status !== 200) {
    return {
      authorized: false,
      status: authorization.status,
      reason: "admin_master_authorization_required",
    };
  }

  const generatedAt = new Date().toISOString();
  const unavailable = (source: string): CountMetric => emptyCount(source, "unavailable", "supabase_server_config_missing");
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    return {
      authorized: true,
      generatedAt,
      scope: "aggregated_operational_snapshot",
      aplicacao: getApplicationMetric(),
      assinaturas: {
        source: "public.assinaturas", status: "unavailable", totalRecords: null,
        analyzedRecords: 0, complete: false, activeRecords: null, plans: null,
        byStatus: null, issue: "supabase_server_config_missing",
        note: "Configuração server-side do Supabase ausente.",
      },
      modulos: {
        rebanho: unavailable("public.animais"), engorda: unavailable("public.engorda"),
        lotesEngorda: unavailable("public.lotes_engorda"), pastagens: unavailable("public.pastagens"),
        piquetes: unavailable("public.piquetes"), itensNutricao: unavailable("public.nutricao_itens"),
        aplicacoesNutricao: unavailable("public.nutricao_aplicacoes"),
        movimentacoesTitulares: unavailable("public.movimentacoes"),
      },
      perfis: unavailable("public.profiles"),
      pagamentosGateway: {
        source: "public.financeiro_logs", status: "unavailable", totalEvents: null,
        analyzedEvents: 0, validatedEvents: null, unvalidatedEvents: null,
        complete: false, issue: "supabase_server_config_missing",
        note: "Logs de pagamento indisponíveis.",
      },
      precosConfigurados: {
        source: "public.planos_precos", status: "unavailable", complete: false,
        records: null, issue: "supabase_server_config_missing",
        note: "Preços configurados indisponíveis.",
      },
      financeiroTitulares: {
        source: "public.vw_financeiro_resumo", status: "unavailable", holders: null,
        totalReceitas: null, totalDespesas: null, resultado: null,
        quantidadeReceitas: null, quantidadeDespesas: null, totalMovimentacoes: null,
        volumeMovimentado: null, complete: false,
        issue: "supabase_server_config_missing",
        note: "Visão financeira dos titulares indisponível.",
      },
      financeiroAdmin: {
        source: "public.vw_financeiro_resumo", status: "unavailable",
        receitaBruta: null, despesas: null, resultadoOperacional: null,
        volumeMovimentado: null,
        quantidadeReceitas: null, quantidadeDespesas: null, totalMovimentacoes: null,
        complete: false, issue: "supabase_server_config_missing",
        note: "Financeiro da conta Admin Master indisponível.",
      },
      produtores: {
        source: "public.animais", status: "unavailable", accountsWithHerd: null,
        animals: null, analyzedAnimals: 0, complete: false,
        issue: "supabase_server_config_missing",
        note: "Base de titulares com rebanho indisponível.",
      },
      leadsCheckout: {
        source: "public.leads_checkout_abandonado", status: "unavailable",
        total: null, recovered: null, pending: null, unknownStatus: null,
        analyzedRecords: 0, complete: false,
        issue: "supabase_server_config_missing",
        note: "Contagem de checkouts abandonados indisponível.",
      },
      rtv: {
        colaboradoresAtivos: unavailable("public.rtv_colaboradores"),
        carteira: unavailable("public.rtv_carteira"),
        atribuicoes: unavailable("public.rtv_atribuicoes_vendas"),
        comissoes: unavailable("public.rtv_comissoes"),
      },
      telemetria: {
        status: "not_connected", applicationLogs: false, apiLatency: false,
        pageUsage: false, authFailureEvents: false,
        note: "Logs de aplicação, latência de APIs, uso de páginas e falhas de autenticação ainda não estão conectados a esta Diretoria.",
      },
      alertas: ["Supabase server-side não configurado; o relatório operacional está incompleto."],
    };
  }

  try {
    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const db = supabase as any;

    const moduleSources = [
      ["rebanho", "animais"],
      ["engorda", "engorda"],
      ["lotesEngorda", "lotes_engorda"],
      ["pastagens", "pastagens"],
      ["piquetes", "piquetes"],
      ["itensNutricao", "nutricao_itens"],
      ["aplicacoesNutricao", "nutricao_aplicacoes"],
      ["movimentacoesTitulares", "movimentacoes"],
    ] as const;

    const [
      assinaturas,
      pagamentosGateway,
      financeiroTitulares,
      financeiroAdmin,
      produtores,
      leadsCheckout,
      precosConfigurados,
      perfis,
      moduleResults,
      colaboradoresAtivos,
      carteira,
      atribuicoes,
      comissoes,
    ] = await Promise.all([
      readSubscriptions(db),
      readGatewayEvents(db),
      readTenantFinance(db, authorization.userId),
      readAdminFinance(db, authorization.userId),
      readProducerAccounts(db),
      readCheckoutLeads(db),
      readConfiguredPrices(db),
      countRows(db, "profiles"),
      Promise.all(moduleSources.map(async ([key, table]) => [key, await countRows(db, table)] as const)),
      countRows(db, "rtv_colaboradores", { ativo: true }),
      countRows(db, "rtv_carteira"),
      countRows(db, "rtv_atribuicoes_vendas"),
      countRows(db, "rtv_comissoes"),
    ]);

    const modulos = Object.fromEntries(moduleResults) as Record<string, CountMetric>;
    const alertas: string[] = [];

    if (assinaturas.status === "empty") {
      alertas.push("A tabela de assinaturas não possui registros atuais; isso não comprova ausência de usuários ou de pagamentos fora dessa fonte.");
    }
    if (pagamentosGateway.status === "empty" || pagamentosGateway.validatedEvents === 0) {
      alertas.push("Não há eventos de pagamento marcados como validados na fonte consultada.");
    }
    if (leadsCheckout.status === "empty") {
      alertas.push("A fonte de checkouts abandonados foi consultada e não possui registros; não há base para estimar leads ou taxa de recuperação de campanhas.");
    }
    if (precosConfigurados.status === "empty") {
      alertas.push("Nenhum preço ativo foi encontrado em planos_precos.");
    }
    for (const [moduleName, metric] of Object.entries(modulos)) {
      if (metric.status === "unavailable" || metric.status === "partial") {
        alertas.push(`Fonte do módulo ${moduleName} indisponível ou parcial; não interpretar como zero.`);
      }
    }
    if (financeiroTitulares.status === "available") {
      alertas.push("Os totais financeiros disponíveis pertencem aos titulares/propriedades clientes, não à contabilidade da PecuariaTech.");
    }
    alertas.push("Telemetria de erros, latência, navegação, sessões e falhas de autenticação ainda não está conectada.");

    return {
      authorized: true,
      generatedAt,
      scope: "aggregated_operational_snapshot",
      aplicacao: getApplicationMetric(),
      assinaturas,
      modulos,
      perfis,
      pagamentosGateway,
      precosConfigurados,
      financeiroTitulares,
      financeiroAdmin,
      produtores,
      leadsCheckout,
      rtv: { colaboradoresAtivos, carteira, atribuicoes, comissoes },
      telemetria: {
        status: "not_connected",
        applicationLogs: false,
        apiLatency: false,
        pageUsage: false,
        authFailureEvents: false,
        note: "O snapshot reflete registros persistidos nas fontes listadas; não é um fluxo de eventos em tempo real.",
      },
      alertas,
    };
  } catch (error) {
    console.error("[NURA_DIRETORIA][OVERVIEW]", error instanceof Error ? error.name : "unknown_error");
    return {
      authorized: false,
      status: 500,
      reason: "nura_operational_snapshot_runtime_error",
    };
  }
}