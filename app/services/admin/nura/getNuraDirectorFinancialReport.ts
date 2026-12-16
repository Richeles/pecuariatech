import { getReceitaComercial, type ReceitaComercial } from "./getReceitaComercial";
import "server-only";

import { createHmac } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";

export type NuraFinanceScope = "all" | "admin_master" | "other_tenants" | "legacy";

type SourceStatus = "available" | "empty" | "partial" | "unavailable";

type FinanceMovement = {
  recordRef: string | null;
  holderRef: string | null;
  scope: "admin_master" | "other_tenants";
  date: string | null;
  type: string | null;
  value: number | null;
  category: string | null;
  description: string | null;
  origin: string;
  createdAt: string | null;
};

type LegacyMovement = {
  recordRef: string | null;
  holderRef: string | null;
  ownerStatus: "profile_found" | "profile_missing" | "not_available";
  scope: "legacy_unreconciled";
  source: string;
  date: string | null;
  type: string | null;
  rawType: string | null;
  value: number | null;
  category: string | null;
  description: string | null;
  createdAt: string | null;
};

type LegacyMovementInternal = LegacyMovement & { ownerId?: string | null };

type GatewayEvent = {
  eventRef: string | null;
  holderRef: string | null;
  source: string | null;
  event: string | null;
  plan: string | null;
  period: string | null;
  value: number | null;
  currency: string | null;
  occurredAt: string | null;
  validated: boolean | null;
  invalidationReason: string | null;
};

type SourceAudit = {
  source: string;
  status: SourceStatus;
  totalRecords: number | null;
  includedRecords: number;
  note: string;
};

export type NuraDirectorFinancialReport =
  | {
      authorized: false;
      status: 401 | 403 | 500 | 503;
      reason: string;
    }
  | {
      authorized: true;
      generatedAt: string;
      scope: NuraFinanceScope;
      competencia?: { mes: string; receitas: number | null; despesas: number | null; resultado: number | null };
      complete: boolean;
      period: { firstDate: string | null; lastDate: string | null };
      page: { current: number; pageSize: number; totalPages: number; totalRecords: number };
      officialLedger: {
        source: "public.financeiro_movimentos_unificados_view";
        status: SourceStatus;
        totalRecords: number | null;
        pageRecords: number;
        complete: boolean;
        records: FinanceMovement[];
        note: string;
      };
      summary: {
        adminMaster: { records: number; receipts: number; expenses: number; result: number; receiptsCount: number; expensesCount: number };
        otherTenants: { records: number; holders: number; receiptsCount: number; expensesCount: number };
        combinedPlatform: { records: number };
      };
      legacy: {
        status: SourceStatus;
        totalRecords: number;
        records: LegacyMovement[];
        sources: SourceAudit[];
        note: string;
      };
      gateway: {
        status: SourceStatus;
        totalEvents: number | null;
        validatedEvents: number | null;
        unvalidatedEvents: number | null;
        records: GatewayEvent[];
        note: string;
      };
      receitaComercial?: ReceitaComercial;
  cooperativeCheckout: {
        status: "available" | "empty" | "unavailable";
        confirmedPackages: number | null;
        totalCentavos: string | null;
        note: string;
      };
      coverage: SourceAudit[];
      notes: string[];
    };

type QueryResult<T> = {
  status: SourceStatus;
  totalRecords: number | null;
  records: T[];
  note: string;
};

function toNumber(value: unknown): number {
  if (value === null || value === undefined || value === "") return 0;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function nullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function safeText(value: unknown, maxLength = 180): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  return value.trim()
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[e-mail omitido]")
    .slice(0, maxLength);
}

function reference(prefix: string, value: unknown): string | null {
  if ((typeof value !== "string" && typeof value !== "number") || !String(value).trim()) return null;
  const secret = process.env.NURA_INTERNAL_TOKEN || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) return null;
  return `${prefix}_${createHmac("sha256", secret).update(String(value)).digest("hex").slice(0, 12)}`;
}

function normalizedType(value: unknown, defaultType?: "receita" | "despesa"): string | null {
  const type = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (["receita", "entrada", "income", "credit", "venda_animal"].includes(type)) return "receita";
  if (["despesa", "saída", "saida", "custo", "expense", "debit"].includes(type)) return "despesa";
  return type || defaultType || null;
}

function sourceResult<T>(source: string, count: number | null, rows: T[], note: string): QueryResult<T> {
  if (count === null) return { status: "partial", totalRecords: null, records: rows, note: `${note} A fonte não forneceu contagem exata.` };
  if (count === 0) return { status: "empty", totalRecords: 0, records: [], note };
  return {
    status: count === rows.length ? "available" : "partial",
    totalRecords: count,
    records: rows,
    note: count === rows.length ? note : `${note} Foram incluídos ${rows.length} de ${count} registros.`,
  };
}

async function readLegacyMovements(db: any): Promise<{
  status: SourceStatus;
  totalRecords: number;
  records: LegacyMovement[];
  sources: SourceAudit[];
  note: string;
}> {
  const tables = ["financeiro", "financeiro_receitas", "financeiro_custos", "lancamentos_financeiros"];
  const results = await Promise.all(tables.map(async table => {
    try {
      const { count, error } = await db.from(table).select("id", { count: "exact", head: true });
      if (error || typeof count !== "number") {
        return { source: `public.${table}`, status: "unavailable" as SourceStatus, totalRecords: null, includedRecords: 0, note: "Fonte legada indisponível para contagem." };
      }
      return {
        source: `public.${table}`,
        status: count === 0 ? "empty" as SourceStatus : "available" as SourceStatus,
        totalRecords: count,
        includedRecords: 0,
        note: "Somente contagem agregada. Titularidade e detalhes financeiros não são expostos na Diretoria.",
      };
    } catch {
      return { source: `public.${table}`, status: "unavailable" as SourceStatus, totalRecords: null, includedRecords: 0, note: "Falha ao consultar a contagem da fonte legada." };
    }
  }));
  const totalRecords = results.reduce((sum, item) => sum + (item.totalRecords ?? 0), 0);
  const unavailable = results.some(item => item.status === "unavailable");
  return {
    status: unavailable ? "partial" : totalRecords === 0 ? "empty" : "partial",
    totalRecords,
    records: [],
    sources: results,
    note: "Fontes históricas legadas são apresentadas somente por quantidade. Valores, descrições e titulares não são exibidos porque a titularidade ainda não foi conciliada.",
  };
}

async function readGatewayEvents(db: any): Promise<{
  status: SourceStatus;
  totalEvents: number | null;
  validatedEvents: number | null;
  unvalidatedEvents: number | null;
  records: GatewayEvent[];
  note: string;
}> {
  try {
    const { data, error, count } = await db.from("financeiro_logs")
      .select("validado", { count: "exact" })
      .limit(5000);
    if (error) throw new Error(error.code ?? "gateway_query_failed");
    const rows = (data ?? []) as Array<{ validado?: boolean | null }>;
    const total = typeof count === "number" ? count : null;
    const complete = total !== null && total === rows.length;
    const validated = rows.filter(row => row.validado === true).length;
    return {
      status: total === 0 && complete ? "empty" : complete ? "available" : "partial",
      totalEvents: total,
      validatedEvents: complete ? validated : null,
      unvalidatedEvents: complete && total !== null ? total - validated : null,
      records: [],
      note: "Somente contagens agregadas de eventos. Detalhes, valores e identificadores individuais não são expostos. Marcador de validação não comprova liquidação ou conciliação.",
    };
  } catch (error) {
    console.error("[NURA_DIRETORIA][GATEWAY_FINANCEIRO]", error instanceof Error ? error.message : "query_failed");
    return {
      status: "unavailable", totalEvents: null, validatedEvents: null, unvalidatedEvents: null,
      records: [], note: "Não foi possível consultar as contagens agregadas do gateway.",
    };
  }
}

async function readCooperativeCheckout(
  db: SupabaseClient,
  inicio: string | null,
  fim: string | null,
): Promise<Extract<NuraDirectorFinancialReport, { authorized: true }>["cooperativeCheckout"]> {
  try {
    const { data, error } = await db.rpc("cooperativa_receita_checkout", { p_inicio: inicio, p_fim: fim });
    if (!error && Number.isSafeInteger(data?.pacotes_confirmados) && data.pacotes_confirmados >= 0 &&
        typeof data.total_centavos === "string" && /^\d+$/.test(data.total_centavos)) {
      return {
        status: data.pacotes_confirmados === 0 ? "empty" : "available",
        confirmedPackages: data.pacotes_confirmados,
        totalCentavos: data.total_centavos,
        note: "Valor bruto de pacotes confirmados no checkout, com exclusão de estornos. Fonte independente do razão oficial.",
      };
    }
  } catch {
    // A indisponibilidade desta fonte não impede o relatório das integrações existentes.
  }
  return {
    status: "unavailable", confirmedPackages: null, totalCentavos: null,
    note: "A receita de convênios pelo checkout não pôde ser consultada.",
  };
}

export async function getNuraDirectorFinancialReport(options?: {
  page?: number;
  pageSize?: number;
  scope?: NuraFinanceScope;
  includeAllForNura?: boolean;
  competencia?: string;
}): Promise<NuraDirectorFinancialReport> {
  const authorization = await requireAdminMaster();
  if (authorization.status !== 200) {
    return {
      authorized: false,
      status: authorization.status as 401 | 403 | 500 | 503,
      reason: "admin_master_authorization_required",
    };
  }

  const generatedAt = new Date().toISOString();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    return {
      authorized: false,
      status: 503,
      reason: "supabase_server_config_missing",
    };
  }

  const requestedPage = Number(options?.page ?? 1);
  const requestedPageSize = Number(options?.pageSize ?? 50);
  const page = Number.isFinite(requestedPage) && requestedPage > 0
    ? Math.min(100_000, Math.floor(requestedPage))
    : 1;
  const pageSize = Number.isFinite(requestedPageSize) && requestedPageSize > 0
    ? Math.min(100, Math.max(10, Math.floor(requestedPageSize)))
    : 50;
  const scope: NuraFinanceScope = ["all", "admin_master", "other_tenants", "legacy"].includes(options?.scope ?? "")
    ? options!.scope!
    : "all";
  const includeAllForNura = options?.includeAllForNura === true;
  const mes = !includeAllForNura && (scope === "all" || scope === "admin_master") ? options?.competencia : undefined;
  const primeiroDia = mes ? `${mes}-01` : null;
  const proximoMes = primeiroDia ? new Date(`${primeiroDia}T00:00:00Z`) : null;
  if (proximoMes) proximoMes.setUTCMonth(proximoMes.getUTCMonth() + 1);
  const fimExclusivo = proximoMes?.toISOString().slice(0, 10);
  const filtrarMes = (query: any) => primeiroDia && fimExclusivo
    ? query.gte("data", primeiroDia).lt("data", fimExclusivo)
    : query;
  const db = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }) as any;

  try {
    const [adminSummaryResult, producerSummaryResult, totalCountResult, adminCountResult, legacy, gateway, cooperativeCheckout, totalMes, receitaComercial] = await Promise.all([
      db.from("vw_financeiro_resumo")
        .select("total_receitas,total_despesas,lucro,qtde_receitas,qtde_despesas", { count: "exact" })
        .eq("user_id", authorization.userId)
        .limit(1),
      db.from("vw_financeiro_resumo")
        .select("user_id,qtde_receitas,qtde_despesas", { count: "exact" })
        .neq("user_id", authorization.userId)
        .limit(5000),
      db.from("financeiro_movimentos_unificados_view").select("id", { count: "exact", head: true }),
      filtrarMes(db.from("financeiro_movimentos_unificados_view").select("id", { count: "exact", head: true }).eq("user_id", authorization.userId)),
      readLegacyMovements(db),
      readGatewayEvents(db),
      readCooperativeCheckout(db, primeiroDia, fimExclusivo ?? null),
      mes ? db.from("financeiro_mensal_view").select("receita_total,custo_total,resultado_operacional")
        .eq("user_id", authorization.userId).eq("periodo", mes).maybeSingle() : null,
      primeiroDia && fimExclusivo ? getReceitaComercial(db, primeiroDia, fimExclusivo) : null,
    ]);

    if (adminSummaryResult.error) throw new Error(adminSummaryResult.error.code ?? "admin_finance_summary_query_failed");
    if (producerSummaryResult.error) throw new Error(producerSummaryResult.error.code ?? "producer_activity_count_query_failed");
    if (totalCountResult.error) throw new Error(totalCountResult.error.code ?? "finance_movements_count_failed");
    if (adminCountResult.error) throw new Error(adminCountResult.error.code ?? "admin_finance_movements_count_failed");

    const adminRow = adminSummaryResult.data?.[0] ?? null;
    const producerRows = producerSummaryResult.data ?? [];
    const adminSummary = {
      records: toNumber(adminRow?.qtde_receitas) + toNumber(adminRow?.qtde_despesas),
      receipts: toNumber(adminRow?.total_receitas),
      expenses: toNumber(adminRow?.total_despesas),
      result: toNumber(adminRow?.lucro),
      receiptsCount: toNumber(adminRow?.qtde_receitas),
      expensesCount: toNumber(adminRow?.qtde_despesas),
    };
    const otherSummary = producerRows.reduce((sum: any, row: any) => ({
      records: sum.records + toNumber(row.qtde_receitas) + toNumber(row.qtde_despesas),
      holders: sum.holders + 1,
      receiptsCount: sum.receiptsCount + toNumber(row.qtde_receitas),
      expensesCount: sum.expensesCount + toNumber(row.qtde_despesas),
    }), { records: 0, holders: 0, receiptsCount: 0, expensesCount: 0 });

    const totalRecords = typeof totalCountResult.count === "number" ? totalCountResult.count : 0;
    const adminMovementCount = typeof adminCountResult.count === "number" ? adminCountResult.count : 0;
    const requestedSize = includeAllForNura ? Math.min(500, Math.max(totalRecords, 1)) : pageSize;
    const effectivePage = includeAllForNura ? 1 : page;
    const filterScope = includeAllForNura ? "all" : scope;
    let movementQuery: any = db.from("financeiro_movimentos_unificados_view")
      .select("id,user_id,data,tipo,valor,categoria,descricao,criado_em,origem", { count: "exact" })
      .order("data", { ascending: false, nullsFirst: false })
      .order("criado_em", { ascending: false, nullsFirst: false })
      .order("id", { ascending: false })
      .order("origem", { ascending: true });

    if (filterScope === "all" || filterScope === "admin_master") {
      movementQuery = filtrarMes(movementQuery.eq("user_id", authorization.userId));
    } else {
      movementQuery = null;
    }

    let pageRows: any[] = [];
    let filteredCount = adminMovementCount;
    if (movementQuery) {
      const { data, error, count } = await movementQuery.range(
        (effectivePage - 1) * requestedSize,
        (effectivePage * requestedSize) - 1,
      );
      if (error) throw new Error(error.code ?? "finance_movements_query_failed");
      pageRows = data ?? [];
      filteredCount = typeof count === "number" ? count : adminMovementCount;
    } else if (filterScope === "other_tenants") {
      filteredCount = otherSummary.records;
    } else {
      filteredCount = legacy.totalRecords;
    }

    const records = pageRows.map((row: any): FinanceMovement => ({
      recordRef: reference("movimento", row.id),
      holderRef: row.user_id === authorization.userId ? "admin_master" : reference("titular", row.user_id),
      scope: row.user_id === authorization.userId ? "admin_master" : "other_tenants",
      date: row.data ?? null,
      type: normalizedType(row.tipo),
      value: nullableNumber(row.valor),
      category: safeText(row.categoria, 100),
      description: safeText(row.descricao, 180),
      origin: row.origem ?? "origem_nao_informada",
      createdAt: row.criado_em ?? null,
    }));

    const allOfficialRecords = includeAllForNura &&
      adminMovementCount <= 500 &&
      records.length === adminMovementCount;
    let officialDateRange: { firstDate: string | null; lastDate: string | null } = { firstDate: null, lastDate: null };
    if (allOfficialRecords && records.length) {
      const dates = records.map(row => row.date).filter((value): value is string => Boolean(value)).sort();
      officialDateRange = { firstDate: dates[0] ?? null, lastDate: dates[dates.length - 1] ?? null };
    } else {
      const [oldest, newest] = await Promise.all([
        filtrarMes(db.from("financeiro_movimentos_unificados_view").select("data").eq("user_id", authorization.userId).not("data", "is", null).order("data", { ascending: true }).limit(1)),
        filtrarMes(db.from("financeiro_movimentos_unificados_view").select("data").eq("user_id", authorization.userId).not("data", "is", null).order("data", { ascending: false }).limit(1)),
      ]);
      if (!oldest.error && !newest.error) {
        officialDateRange = {
          firstDate: oldest.data?.[0]?.data ?? null,
          lastDate: newest.data?.[0]?.data ?? null,
        };
      }
    }

    const legacyRecords: LegacyMovement[] = [];
    const officialStatus: SourceStatus = typeof totalCountResult.count !== "number"
      ? "unavailable"
      : totalRecords === 0 ? "empty" : "available";
    const summaryComplete =
      typeof adminSummaryResult.count === "number" &&
      adminSummaryResult.count === (adminSummaryResult.data ?? []).length &&
      typeof producerSummaryResult.count === "number" &&
      producerSummaryResult.count === producerRows.length;
    const officialComplete =
      typeof adminCountResult.count === "number" &&
      (filterScope === "all" || filterScope === "admin_master") &&
      effectivePage === 1 &&
      pageRows.length === adminMovementCount;

    const coverage: SourceAudit[] = [
      {
        source: "public.financeiro_movimentos_unificados_view",
        status: officialStatus,
        totalRecords,
        includedRecords: pageRows.length,
        note: "Contagem global da plataforma; detalhes listados nesta consulta são exclusivos da identidade Admin Master. Produtores aparecem somente por contagens agregadas.",
      },
      {
        source: "public.financeiro",
        status: legacy.sources.find(item => item.source === "public.financeiro")?.status ?? "unavailable",
        totalRecords: legacy.sources.find(item => item.source === "public.financeiro")?.totalRecords ?? null,
        includedRecords: legacy.sources.find(item => item.source === "public.financeiro")?.includedRecords ?? 0,
        note: "Tabela legada separada; titularidade precisa de conciliação antes de somar.",
      },
      ...legacy.sources.filter(item => item.source !== "public.financeiro"),
      {
        source: "public.financeiro_logs",
        status: gateway.status,
        totalRecords: gateway.totalEvents,
        includedRecords: gateway.records.length,
        note: gateway.note,
      },
    ];

    const totalPages = Math.max(1, Math.ceil(filteredCount / requestedSize));
    const report: NuraDirectorFinancialReport = {
      authorized: true,
      generatedAt,
      scope,
      ...(mes ? { competencia: {
        mes,
        receitas: nullableNumber(totalMes?.data?.receita_total),
        despesas: nullableNumber(totalMes?.data?.custo_total),
        resultado: nullableNumber(totalMes?.data?.resultado_operacional),
      } } : {}),
      complete: summaryComplete && officialComplete &&
        legacy.status !== "partial" && gateway.status !== "unavailable",
      period: officialDateRange,
      page: {
        current: effectivePage,
        pageSize: requestedSize,
        totalPages,
        totalRecords: filteredCount,
      },
      officialLedger: {
        source: "public.financeiro_movimentos_unificados_view",
        status: officialStatus,
        totalRecords: typeof totalCountResult.count === "number" ? totalRecords : null,
        pageRecords: scope === "legacy" ? 0 : pageRows.length,
        complete: officialComplete,
        records,
        note: includeAllForNura
          ? allOfficialRecords
            ? "Histórico próprio do Admin Master enviado à NURA. Os demais titulares são representados somente por contagens agregadas."
            : `A conta Admin Master possui ${adminMovementCount} movimentos; ${pageRows.length} foram incluídos no contexto da IA. Nenhum lançamento individual de produtor foi enviado.`
          : filterScope === "other_tenants"
            ? "Produtores: visualização exclusivamente agregada. Lançamentos, titulares identificáveis, descrições e valores individuais não são disponibilizados."
            : mes
              ? "Lançamentos do Admin Master na competência selecionada."
              : "Histórico próprio do Admin Master, sem filtro de datas; produtores são apresentados somente por contagens agregadas.",
      },
      summary: {
        adminMaster: adminSummary,
        otherTenants: otherSummary,
        combinedPlatform: {
          records: adminSummary.records + otherSummary.records,
        },
      },
      legacy: {
        status: legacy.status,
        totalRecords: legacy.totalRecords,
        records: legacyRecords,
        sources: legacy.sources,
        note: legacy.note,
      },
      gateway: {
        ...gateway,
      },
      cooperativeCheckout,
      ...(receitaComercial ? { receitaComercial } : {}),
      coverage,
      notes: [
        mes ? "A competência filtra os lançamentos próprios. Os demais resumos são históricos." : "Não há filtro de data aplicado ao razão oficial. A data inicial e final refletem o histórico encontrado na fonte.",
        "Dados financeiros individuais dos produtores são restritos. A Diretoria recebe somente quantidade de registros, titulares, receitas e despesas; valores, descrições e lançamentos não são expostos.",
        "Fontes legadas aparecem apenas por contagem, sem valores ou descrições, até conciliação de titularidade e duplicidade.",
        "Eventos do Mercado Pago são evidências de gateway, não lançamentos contábeis ou comprovação automática de liquidação.",
        "NURA é consultiva e somente leitura. Toda alteração exige autorização explícita do CEO e execução por handler controlado.",
      ],
    };

    return report;
  } catch (error) {
    console.error("[NURA_DIRETORIA][FINANCEIRO]", error instanceof Error ? error.message : "query_failed");
    return {
      authorized: false,
      status: 500,
      reason: "nura_financial_report_query_failed",
    };
  }
}
