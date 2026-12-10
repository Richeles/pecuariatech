import "server-only";

import { createHmac } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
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
        otherTenants: { records: number; holders: number; receipts: number; expenses: number; result: number; receiptsCount: number; expensesCount: number };
        combinedPlatform: { records: number; receipts: number; expenses: number; result: number };
      };
      legacy: {
        status: SourceStatus;
        totalRecords: number;
        receipts: number;
        expenses: number;
        result: number;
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
  receipts: number;
  expenses: number;
  result: number;
  records: LegacyMovement[];
  sources: SourceAudit[];
  note: string;
}> {
  const definitions = [
    {
      key: "financeiro",
      query: () => db.from("financeiro")
        .select("id,user_id,descricao,tipo,valor,data_lancamento,categoria,observacao,criado_em", { count: "exact" })
        .order("data_lancamento", { ascending: false }).limit(1000),
      map: (row: any): LegacyMovement => ({
        recordRef: reference("financeiro_legado", row.id),
        holderRef: reference("titular", row.user_id),
        ownerStatus: "not_available",
        scope: "legacy_unreconciled",
        source: "public.financeiro",
        date: row.data_lancamento ?? null,
        type: normalizedType(row.tipo),
        rawType: row.tipo ?? null,
        value: nullableNumber(row.valor),
        category: safeText(row.categoria, 100),
        description: safeText(row.descricao ?? row.observacao),
        createdAt: row.criado_em ?? null,
      }),
    },
    {
      key: "financeiro_receitas",
      query: () => db.from("financeiro_receitas")
        .select("id,data,tipo,valor,descricao,criado_em", { count: "exact" })
        .order("data", { ascending: false }).limit(1000),
      map: (row: any): LegacyMovement => ({
        recordRef: reference("receita_legada", row.id),
        holderRef: null,
        ownerStatus: "not_available",
        scope: "legacy_unreconciled",
        source: "public.financeiro_receitas",
        date: row.data ?? null,
        type: "receita",
        rawType: row.tipo ?? null,
        value: nullableNumber(row.valor),
        category: "receita_legada",
        description: safeText(row.descricao),
        createdAt: row.criado_em ?? null,
      }),
    },
    {
      key: "financeiro_custos",
      query: () => db.from("financeiro_custos")
        .select("id,data,descricao,valor,categoria,criado_em", { count: "exact" })
        .order("data", { ascending: false }).limit(1000),
      map: (row: any): LegacyMovement => ({
        recordRef: reference("custo_legado", row.id),
        holderRef: null,
        ownerStatus: "not_available",
        scope: "legacy_unreconciled",
        source: "public.financeiro_custos",
        date: row.data ?? null,
        type: "despesa",
        rawType: "custo",
        value: nullableNumber(row.valor),
        category: safeText(row.categoria, 100),
        description: safeText(row.descricao),
        createdAt: row.criado_em ?? null,
      }),
    },
    {
      key: "lancamentos_financeiros",
      query: () => db.from("lancamentos_financeiros")
        .select("id,tipo,valor,data_contabil,data_pagamento,categoria,centro_custo,descricao,criado_em", { count: "exact" })
        .order("data_contabil", { ascending: false }).limit(1000),
      map: (row: any): LegacyMovement => ({
        recordRef: reference("lancamento_legado", row.id),
        holderRef: null,
        ownerStatus: "not_available",
        scope: "legacy_unreconciled",
        source: "public.lancamentos_financeiros",
        date: row.data_pagamento ?? row.data_contabil ?? null,
        type: normalizedType(row.tipo),
        rawType: row.tipo ?? null,
        value: nullableNumber(row.valor),
        category: safeText(row.categoria ?? row.centro_custo, 100),
        description: safeText(row.descricao),
        createdAt: row.criado_em ?? null,
      }),
    },
  ] as const;

  const results = await Promise.all(definitions.map(async definition => {
    try {
      const { data, count, error } = await definition.query();
      if (error) {
        console.error("[NURA_DIRETORIA][FINANCEIRO_LEGADO]", definition.key, error.code ?? "query_failed");
        return {
          source: `public.${definition.key}`,
          result: sourceResult(`public.${definition.key}`, null, [], "Fonte legada indisponível para consulta."),
        };
      }
      const rows: LegacyMovementInternal[] = (data ?? []).map((row: any) => ({
        ...definition.map(row),
        ownerId: typeof row.user_id === "string" ? row.user_id : null,
      }));
      return {
        source: `public.${definition.key}`,
        result: sourceResult(`public.${definition.key}`, typeof count === "number" ? count : null, rows, "Fonte legada fora do razão unificado; não somar automaticamente ao financeiro oficial."),
      };
    } catch {
      return {
        source: `public.${definition.key}`,
        result: sourceResult(`public.${definition.key}`, null, [], "Fonte legada indisponível para consulta."),
      };
    }
  }));

  const rawRecords = results.flatMap(item => item.result.records as LegacyMovementInternal[]);
  const ownerIds = Array.from(new Set(rawRecords.map(row => row.ownerId).filter((id): id is string => Boolean(id))));
  let knownProfileIds = new Set<string>();
  let profileLookupAvailable = true;

  if (ownerIds.length > 0) {
    const { data: profiles, error: profileError } = await db
      .from("profiles")
      .select("id")
      .in("id", ownerIds);
    if (profileError) {
      profileLookupAvailable = false;
    } else {
      knownProfileIds = new Set((profiles ?? []).map((profile: { id: string }) => profile.id));
    }
  }

  const records: LegacyMovement[] = rawRecords.map(({ ownerId, ...row }) => ({
    ...row,
    ownerStatus: ownerId
      ? profileLookupAvailable
        ? knownProfileIds.has(ownerId) ? "profile_found" : "profile_missing"
        : "not_available"
      : "not_available",
  }));
  const receipts = records.reduce((sum, row) => sum + (row.type === "receita" ? toNumber(row.value) : 0), 0);
  const expenses = records.reduce((sum, row) => sum + (row.type === "despesa" ? toNumber(row.value) : 0), 0);
  const totalRecords = results.reduce((sum, item) => sum + (item.result.totalRecords ?? 0), 0);
  const unavailable = results.some(item => item.result.status === "unavailable" || item.result.status === "partial");
  const unresolvedOwnership = records.some(row => row.ownerStatus === "profile_missing");
  const status: SourceStatus = unavailable || unresolvedOwnership
    ? "partial"
    : totalRecords === 0 ? "empty" : "available";

  return {
    status,
    totalRecords,
    receipts,
    expenses,
    result: receipts - expenses,
    records,
    sources: results.map(item => ({
      source: item.source,
      status: item.result.status,
      totalRecords: item.result.totalRecords,
      includedRecords: item.result.records.length,
      note: item.result.note,
    })),
    note: unresolvedOwnership
      ? "Fontes legadas são mostradas à parte porque não fazem parte de public.financeiro_movimentos_unificados_view. Há pelo menos um registro cujo perfil do titular não foi localizado. Valores não são incluídos no resultado oficial da PecuariaTech."
      : "Fontes legadas são mostradas à parte porque não fazem parte de public.financeiro_movimentos_unificados_view e não possuem vínculo de titularidade consistente. Valores não são incluídos no resultado oficial da PecuariaTech.",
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
      .select("id,user_id,plano,periodo,valor,moeda,origem,evento,criado_em,validado,motivo_invalidacao", { count: "exact" })
      .order("criado_em", { ascending: false }).limit(1000);
    if (error) throw new Error(error.code ?? "gateway_query_failed");
    const rows = (data ?? []).map((row: any): GatewayEvent => ({
      eventRef: reference("gateway", row.id),
      holderRef: reference("titular", row.user_id),
      source: safeText(row.origem, 80),
      event: safeText(row.evento, 100),
      plan: safeText(row.plano, 80),
      period: safeText(row.periodo, 40),
      value: nullableNumber(row.valor),
      currency: safeText(row.moeda, 10),
      occurredAt: row.criado_em ?? null,
      validated: typeof row.validado === "boolean" ? row.validado : null,
      invalidationReason: safeText(row.motivo_invalidacao, 160),
    }));
    const total = typeof count === "number" ? count : null;
    return {
      status: total === 0 ? "empty" : total !== null && total === rows.length ? "available" : "partial",
      totalEvents: total,
      validatedEvents: total !== null && total === rows.length ? rows.filter(row => row.validated === true).length : null,
      unvalidatedEvents: total !== null && total === rows.length ? rows.filter(row => row.validated !== true).length : null,
      records: rows,
      note: "Eventos do gateway não são somados ao razão financeiro. Um evento aprovado ou marcado como validado não comprova sozinho liquidação e conciliação.",
    };
  } catch (error) {
    console.error("[NURA_DIRETORIA][GATEWAY_FINANCEIRO]", error instanceof Error ? error.message : "query_failed");
    return {
      status: "unavailable", totalEvents: null, validatedEvents: null, unvalidatedEvents: null, records: [],
      note: "Não foi possível consultar os eventos do gateway.",
    };
  }
}

export async function getNuraDirectorFinancialReport(options?: {
  page?: number;
  pageSize?: number;
  scope?: NuraFinanceScope;
  includeAllForNura?: boolean;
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
  const db = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }) as any;

  try {
    const [summaryResult, countResult, legacy, gateway] = await Promise.all([
      db.from("vw_financeiro_resumo")
        .select("user_id,total_receitas,total_despesas,lucro,qtde_receitas,qtde_despesas", { count: "exact" })
        .limit(5000),
      db.from("financeiro_movimentos_unificados_view").select("id", { count: "exact", head: true }),
      readLegacyMovements(db),
      readGatewayEvents(db),
    ]);

    if (summaryResult.error) throw new Error(summaryResult.error.code ?? "finance_summary_query_failed");
    if (countResult.error) throw new Error(countResult.error.code ?? "finance_movements_count_failed");

    const summaryRows = summaryResult.data ?? [];
    const adminRow = summaryRows.find((row: any) => row.user_id === authorization.userId);
    const producerRows = summaryRows.filter((row: any) => row.user_id !== authorization.userId);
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
      receipts: sum.receipts + toNumber(row.total_receitas),
      expenses: sum.expenses + toNumber(row.total_despesas),
      result: sum.result + toNumber(row.lucro),
      receiptsCount: sum.receiptsCount + toNumber(row.qtde_receitas),
      expensesCount: sum.expensesCount + toNumber(row.qtde_despesas),
    }), { records: 0, holders: 0, receipts: 0, expenses: 0, result: 0, receiptsCount: 0, expensesCount: 0 });

    const totalRecords = typeof countResult.count === "number" ? countResult.count : 0;
    const requestedSize = includeAllForNura ? Math.min(500, Math.max(totalRecords, 1)) : pageSize;
    const effectivePage = includeAllForNura ? 1 : page;
    const filterScope = includeAllForNura ? "all" : scope;
    let movementQuery: any = db.from("financeiro_movimentos_unificados_view")
      .select("id,user_id,data,tipo,valor,categoria,descricao,criado_em,origem", { count: "exact" })
      .order("data", { ascending: false, nullsFirst: false })
      .order("criado_em", { ascending: false, nullsFirst: false })
      .order("id", { ascending: false })
      .order("origem", { ascending: true });

    if (filterScope === "admin_master") movementQuery = movementQuery.eq("user_id", authorization.userId);
    if (filterScope === "other_tenants") {
      movementQuery = movementQuery.or(`user_id.neq.${authorization.userId},user_id.is.null`);
    }
    if (filterScope === "legacy") {
      movementQuery = null;
    }

    let pageRows: any[] = [];
    let filteredCount = 0;
    if (movementQuery) {
      const { data, error, count } = await movementQuery.range(
        (effectivePage - 1) * requestedSize,
        (effectivePage * requestedSize) - 1,
      );
      if (error) throw new Error(error.code ?? "finance_movements_query_failed");
      pageRows = data ?? [];
      filteredCount = typeof count === "number" ? count : 0;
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
      totalRecords <= 500 &&
      records.length === totalRecords;
    let officialDateRange: { firstDate: string | null; lastDate: string | null } = { firstDate: null, lastDate: null };
    if (allOfficialRecords && records.length) {
      const dates = records.map(row => row.date).filter((value): value is string => Boolean(value)).sort();
      officialDateRange = { firstDate: dates[0] ?? null, lastDate: dates[dates.length - 1] ?? null };
    } else {
      const [oldest, newest] = await Promise.all([
        db.from("financeiro_movimentos_unificados_view").select("data").not("data", "is", null).order("data", { ascending: true }).limit(1),
        db.from("financeiro_movimentos_unificados_view").select("data").not("data", "is", null).order("data", { ascending: false }).limit(1),
      ]);
      if (!oldest.error && !newest.error) {
        officialDateRange = {
          firstDate: oldest.data?.[0]?.data ?? null,
          lastDate: newest.data?.[0]?.data ?? null,
        };
      }
    }

    const legacyRecords = scope === "admin_master" || scope === "other_tenants"
      ? []
      : scope === "legacy"
        ? legacy.records.slice((effectivePage - 1) * requestedSize, effectivePage * requestedSize)
        : legacy.records;
    const officialStatus: SourceStatus = typeof countResult.count !== "number"
      ? "unavailable"
      : totalRecords === 0 ? "empty" : "available";
    const summaryComplete = typeof summaryResult.count === "number" && summaryResult.count === summaryRows.length;
    // A integridade do razão só é verdadeira quando todos os registros oficiais
    // estão carregados, sem filtro de titularidade e desde a primeira página.
    // Uma página válida não significa que o histórico inteiro foi consultado.
    const officialComplete = typeof countResult.count === "number" &&
      filterScope === "all" &&
      effectivePage === 1 &&
      pageRows.length === totalRecords;

    const coverage: SourceAudit[] = [
      {
        source: "public.financeiro_movimentos_unificados_view",
        status: officialStatus,
        totalRecords,
        includedRecords: pageRows.length,
        note: "Razão oficial sem filtro de data. View une public.financeiro_lancamentos e public.movimentacoes.",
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
        totalRecords: typeof countResult.count === "number" ? totalRecords : null,
        pageRecords: scope === "legacy" ? 0 : pageRows.length,
        complete: officialComplete,
        records,
        note: includeAllForNura
          ? allOfficialRecords
            ? "Histórico integral enviado à NURA, sem restrição temporal."
            : `O histórico contém ${totalRecords} movimentos; ${pageRows.length} foram incluídos no contexto da IA. O relatório consolidado continua completo, mas a listagem enviada à IA é parcial; use a paginação para consultar todos os itens.`
          : "Histórico sem filtro de datas; esta tela mostra a página atual e permite percorrer todas as páginas.",
      },
      summary: {
        adminMaster: adminSummary,
        otherTenants: otherSummary,
        combinedPlatform: {
          records: adminSummary.records + otherSummary.records,
          receipts: adminSummary.receipts + otherSummary.receipts,
          expenses: adminSummary.expenses + otherSummary.expenses,
          result: adminSummary.result + otherSummary.result,
        },
      },
      legacy: {
        status: legacy.status,
        totalRecords: legacy.totalRecords,
        receipts: legacy.receipts,
        expenses: legacy.expenses,
        result: legacy.result,
        records: legacyRecords,
        sources: legacy.sources,
        note: legacy.note,
      },
      gateway: {
        ...gateway,
      },
      coverage,
      notes: [
        "Não há filtro de data aplicado ao razão oficial. A data inicial e final refletem o histórico encontrado na fonte.",
        "Admin Master e outros titulares são apresentados separadamente. O resultado dos produtores não é receita, caixa ou lucro da PecuariaTech.",
        "Fontes legadas são exibidas fora do razão oficial; não são somadas a ele até conciliação de titularidade e duplicidade.",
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
