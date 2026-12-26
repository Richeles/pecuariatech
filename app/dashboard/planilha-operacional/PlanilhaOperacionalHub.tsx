"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useDashboard } from "../DashboardContext";
import UploadPlanilha from "../components/UploadPlanilha";
import FinanceiroAtalho from "../financeiro/components/FinanceiroAtalho";

type FlowRow = {
  data?: string;
  valor?: number | string | null;
  saldo_acumulado?: number | string | null;
  status_caixa?: string | null;
};

type AnimalRow = {
  animal_id?: string;
  animal_brinco?: string | null;
  brinco?: string | null;
  raca?: string | null;
  sexo?: string | null;
  peso?: number | string | null;
  movimentacao_local?: string | null;
  status_biologico?: string | null;
};

type PiqueteRow = {
  id: string;
  nome?: string | null;
  numero?: number | null;
  area_ha?: number | string | null;
  capacidade_ua?: number | string | null;
  status?: string | null;
  tipo_pasto?: string | null;
  pastagem_id?: string | null;
};

type EngordaRow = {
  id: string;
  lote?: string | null;
  peso_inicial?: number | string | null;
  peso_final?: number | string | null;
  gmd?: number | string | null;
  duracao_dias?: number | null;
  data_inicio?: string | null;
  data_fim?: string | null;
};

type FeatureKey = "financeiro" | "rebanho" | "pastagem" | "engorda_base";

type HubState = {
  loading: boolean;
  plan: string;
  active: boolean;
  isAdmin: boolean;
  benefits: Record<string, boolean>;
  adminSnapshot: any | null;
  finance: Record<string, unknown> | null;
  flow: FlowRow[];
  animals: AnimalRow[];
  pastureSummary: Record<string, unknown> | null;
  piquetes: PiqueteRow[];
  pastagens: Array<Record<string, unknown>>;
  lots: EngordaRow[];
  errors: Record<string, string>;
  loadedAt: string | null;
};

const initialState: HubState = {
  loading: true,
  plan: "—",
  active: false,
  isAdmin: false,
  benefits: {},
  adminSnapshot: null,
  finance: null,
  flow: [],
  animals: [],
  pastureSummary: null,
  piquetes: [],
  pastagens: [],
  lots: [],
  errors: {},
  loadedAt: null,
};

async function getJson(url: string): Promise<any> {
  const response = await fetch(url, {
    method: "GET",
    cache: "no-store",
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(
      payload?.error ||
      payload?.message ||
      payload?.reason ||
      `HTTP ${response.status}`
    );
  }

  return payload;
}

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const valueNumber = Number(value);
  return Number.isFinite(valueNumber) ? valueNumber : null;
}

function formatNumber(value: number | null, digits = 1) {
  if (value === null) return "—";
  return value.toLocaleString("pt-BR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function formatCurrency(value: number | null) {
  if (value === null) return "—";
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 2,
  });
}

function formatDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(`${value.slice(0, 10)}T12:00:00-04:00`);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "America/Cuiaba",
  }).format(date);
}

function monthLabel(value: string) {
  const date = new Date(`${value}-01T12:00:00-04:00`);
  return new Intl.DateTimeFormat("pt-BR", {
    month: "short",
    year: "2-digit",
    timeZone: "America/Cuiaba",
  }).format(date);
}

function MetricCard({
  title,
  value,
  note,
  locked = false,
  loading = false,
}: {
  title: string;
  value: string;
  note: string;
  locked?: boolean;
  loading?: boolean;
}) {
  const isLocked = !loading && locked;

  return (
    <article className="rounded-2xl border border-[#34D399]/15 bg-[#153A27]/80 p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-[#A7F3D0]/65">{title}</p>
        {loading ? (
          <span className="text-[10px] text-[#A7F3D0]/50">VALIDANDO</span>
        ) : isLocked ? (
          <span className="text-[10px] text-amber-300">BLOQUEADO NO PLANO</span>
        ) : null}
      </div>
      <p className="mt-2 text-2xl font-black tracking-tight text-white">{loading || isLocked ? "—" : value}</p>
      <p className="mt-1 text-[11px] text-[#A7F3D0]/45">
        {loading ? "Validando assinatura e benefício do módulo…" : note}
      </p>
    </article>
  );
}

function SectionTitle({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div>
      <p className="text-[10px] font-black uppercase tracking-[0.22em] text-[#34D399]">{eyebrow}</p>
      <h2 className="mt-1 text-lg font-bold text-white">{title}</h2>
      <p className="mt-1 text-xs text-[#A7F3D0]/50">{description}</p>
    </div>
  );
}

function AdminMasterOperationalView({
  snapshot,
  loading,
  onRefresh,
}: {
  snapshot: any | null;
  loading: boolean;
  onRefresh: () => void;
}) {
  const modules = snapshot?.modulos ?? {};
  const producers = snapshot?.produtores ?? {};
  const tenantFinance = snapshot?.financeiroTitulares ?? {};
  const adminFinance = snapshot?.financeiroAdmin ?? {};

  const readCount = (metric: any) =>
    metric?.records === null || metric?.records === undefined
      ? "Indisponível"
      : Number(metric.records).toLocaleString("pt-BR");

  const readStatus = (metric: any) =>
    metric?.status === "available"
      ? "Disponível"
      : metric?.status === "empty"
        ? "Sem registros"
        : metric?.status === "partial"
          ? "Parcial"
          : "Indisponível";

  const bars = [
    { name: "Animais", value: numberOrNull(modules.rebanho?.records) },
    { name: "Engorda", value: numberOrNull(modules.engorda?.records) },
    { name: "Pastagens", value: numberOrNull(modules.pastagens?.records) },
    { name: "Piquetes", value: numberOrNull(modules.piquetes?.records) },
  ].filter((item) => item.value !== null);

  return (
    <main className="min-h-screen space-y-8 bg-gradient-to-br from-[#0F2A1A] via-[#123622] to-[#0A2117] p-4 md:p-8">
      <div className="mx-auto max-w-7xl space-y-8">
        <header className="rounded-3xl border border-[#34D399]/20 bg-gradient-to-br from-[#1A3F2A] to-[#0B2418] p-6 shadow-xl md:p-8">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.28em] text-[#34D399]">
                ADMIN MASTER • NURA • FONTES AGREGADAS
              </p>
              <h1 className="mt-2 text-3xl font-black text-white md:text-4xl">
                Centro Operacional 360°
              </h1>
              <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[#A7F3D0]/70">
                Visão administrativa agregada das fontes operacionais e financeiras já conectadas.
                Valores dos titulares permanecem separados dos registros da própria PecuariaTech.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-[#34D399]/25 bg-[#34D399]/10 px-3 py-2 text-xs font-bold text-[#A7F3D0]">
                ADMIN MASTER • SOMENTE LEITURA
              </span>
              <button
                onClick={onRefresh}
                disabled={loading}
                className="rounded-xl border border-[#34D399]/30 px-4 py-2 text-xs font-bold text-[#A7F3D0] disabled:opacity-50"
              >
                {loading ? "Atualizando…" : "↻ Atualizar leitura"}
              </button>
            </div>
          </div>
        </header>

        {!snapshot?.ok && (
          <div className="rounded-xl border border-amber-300/30 bg-amber-300/10 p-4 text-sm text-amber-100">
            A leitura agregada da NURA não está disponível nesta consulta.
          </div>
        )}

        <section className="space-y-3">
          <SectionTitle
            eyebrow="Operação • titulares e propriedades"
            title="Estrutura agropecuária da plataforma"
            description="Contagens consolidadas pelas fontes administrativas existentes; cada cartão preserva o estado de disponibilidade da fonte."
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <MetricCard title="Contas com rebanho" value={producers.accountsWithHerd == null ? "Indisponível" : Number(producers.accountsWithHerd).toLocaleString("pt-BR")} note={readStatus(producers)} />
            <MetricCard title="Animais cadastrados" value={producers.animals == null ? readCount(modules.rebanho) : Number(producers.animals).toLocaleString("pt-BR")} note={readStatus(modules.rebanho)} />
            <MetricCard title="Lotes de engorda" value={readCount(modules.engorda)} note={readStatus(modules.engorda)} />
            <MetricCard title="Pastagens" value={readCount(modules.pastagens)} note={readStatus(modules.pastagens)} />
            <MetricCard title="Piquetes" value={readCount(modules.piquetes)} note={readStatus(modules.piquetes)} />
            <MetricCard title="Movimentações de titulares" value={readCount(modules.movimentacoesTitulares)} note={readStatus(modules.movimentacoesTitulares)} />
          </div>
        </section>

        <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <article className="rounded-2xl border border-[#34D399]/15 bg-[#153A27]/70 p-5">
            <SectionTitle
              eyebrow="Fontes operacionais"
              title="Contagem por domínio"
              description="Comparação de registros atuais; não representa evolução temporal nem produtividade."
            />
            {bars.length > 0 ? (
              <div className="mt-5 h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={bars} layout="vertical" margin={{ left: 12, right: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#28563D" />
                    <XAxis type="number" stroke="#A7F3D0" allowDecimals={false} />
                    <YAxis type="category" dataKey="name" stroke="#A7F3D0" width={95} />
                    <Tooltip contentStyle={{ backgroundColor: "#102D1F", border: "1px solid #2A7050", borderRadius: 12, color: "#fff" }} />
                    <Bar dataKey="value" name="Registros" fill="#34D399" radius={[0, 5, 5, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="mt-5 flex h-64 items-center justify-center rounded-xl border border-dashed border-[#34D399]/15 text-sm text-[#A7F3D0]/45">
                Sem contagens operacionais consolidadas para gerar o gráfico.
              </div>
            )}
          </article>

          <article className="space-y-4 rounded-2xl border border-[#34D399]/15 bg-[#153A27]/70 p-5">
            <SectionTitle
              eyebrow="Financeiro • clientes"
              title="Agregado financeiro dos titulares"
              description="Indicadores das propriedades clientes. Não representam faturamento nem caixa da PecuariaTech."
            />
            <div className="grid grid-cols-2 gap-3">
              <MetricCard title="Titulares com registros" value={tenantFinance.holders == null ? "Indisponível" : Number(tenantFinance.holders).toLocaleString("pt-BR")} note={readStatus(tenantFinance)} />
              <MetricCard title="Volume movimentado" value={formatCurrency(numberOrNull(tenantFinance.volumeMovimentado))} note="Receitas + despesas dos titulares" />
              <MetricCard title="Receitas declaradas" value={formatCurrency(numberOrNull(tenantFinance.totalReceitas))} note="Contas de clientes" />
              <MetricCard title="Despesas declaradas" value={formatCurrency(numberOrNull(tenantFinance.totalDespesas))} note="Contas de clientes" />
              <MetricCard title="Resultado informado" value={formatCurrency(numberOrNull(tenantFinance.resultado))} note="Receitas menos despesas classificadas" />
              <MetricCard title="Lançamentos" value={tenantFinance.totalMovimentacoes == null ? "Indisponível" : Number(tenantFinance.totalMovimentacoes).toLocaleString("pt-BR")} note="Quantidade agregada" />
            </div>
            <p className="text-[11px] leading-relaxed text-[#A7F3D0]/45">{tenantFinance.note ?? "Fonte financeira dos titulares."}</p>
          </article>
        </section>

        <section className="rounded-2xl border border-sky-300/20 bg-sky-300/5 p-5">
          <SectionTitle
            eyebrow="Controladoria • empresa"
            title="Financeiro da conta Admin Master"
            description="Separado do dinheiro movimentado pelos produtores e propriedades clientes."
          />
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <MetricCard title="Receita da conta administrativa" value={formatCurrency(numberOrNull(adminFinance.receitaBruta))} note={readStatus(adminFinance)} />
            <MetricCard title="Despesas da conta administrativa" value={formatCurrency(numberOrNull(adminFinance.despesas))} note="Registros vinculados ao Admin Master" />
            <MetricCard title="Resultado operacional" value={formatCurrency(numberOrNull(adminFinance.resultadoOperacional))} note="Não equivale automaticamente ao caixa liquidado" />
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-sky-100/60">{adminFinance.note ?? "Fonte financeira da conta Admin Master."}</p>
        </section>

        <section className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/70 p-5 md:p-7">
          <SectionTitle
            eyebrow="Integração preservada"
            title="Detalhamento e importações por propriedade"
            description="A visão agregada do Admin Master é somente leitura. A importação operacional permanece vinculada à sessão autenticada do produtor."
          />
          <p className="mt-3 text-sm leading-relaxed text-[#A7F3D0]/70">
            Para evitar gravar dados de um cliente na identidade administrativa, o Admin Master não recebe aqui um formulário de importação sem seleção explícita de uma propriedade. A NURA Diretoria mantém a visão empresarial consolidada.
          </p>
          <a
            href="/pt/dashboard/admin/nura"
            className="mt-4 inline-flex rounded-xl border border-[#34D399]/30 px-4 py-2 text-xs font-bold text-[#A7F3D0] hover:bg-[#34D399]/10"
          >
            Abrir NURA Diretoria Executiva
          </a>
        </section>

        <p className="text-[10px] text-[#A7F3D0]/35">
          Fonte: GET /api/admin/nura • somente leitura • {snapshot?.generatedAt ? new Date(snapshot.generatedAt).toLocaleString("pt-BR", { timeZone: "America/Cuiaba" }) : "consulta não concluída"}
        </p>
      </div>
    </main>
  );
}

export default function PlanilhaOperacionalHub() {
  const { dashboardRefreshKey } = useDashboard();
  const [state, setState] = useState<HubState>(initialState);
  const [manualRefresh, setManualRefresh] = useState(0);
  const [exporting, setExporting] = useState<"xlsx" | "pdf" | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    setManualRefresh((value) => value + 1);
  }, []);

  const downloadReport = useCallback(async (format: "xlsx" | "pdf") => {
    setExporting(format);
    setExportError(null);

    try {
      const response = await fetch(
        format === "xlsx" ? "/api/relatorio/excel-completo" : "/api/relatorio/pdf",
        {
          method: format === "xlsx" ? "POST" : "GET",
          credentials: "include",
          cache: "no-store",
          headers: format === "xlsx"
            ? { Accept: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }
            : { Accept: "application/pdf" },
        }
      );

      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error || `Falha ao gerar relatório (HTTP ${response.status}).`);
      }

      const blob = await response.blob();
      const objectUrl = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = format === "xlsx"
        ? `relatorio_pecuariatech_${new Date().toISOString().slice(0, 10)}.xlsx`
        : `relatorio_operacional_360_${new Date().toISOString().slice(0, 10)}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.URL.revokeObjectURL(objectUrl);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "Não foi possível gerar o relatório.");
    } finally {
      setExporting(null);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setState((current) => ({ ...current, loading: true, errors: {} }));

      try {
        const status = await getJson("/api/assinaturas/status");
        const benefits = (status?.beneficios ?? {}) as Record<string, boolean>;

        if (status?.is_admin === true) {
          try {
            const snapshot = await getJson("/api/admin/nura");
            if (controller.signal.aborted) return;
            setState({
              ...initialState,
              loading: false,
              plan: "Admin Master",
              active: true,
              isAdmin: true,
              benefits,
              adminSnapshot: snapshot?.ok === true ? snapshot : null,
              errors: snapshot?.ok === true ? {} : { admin: snapshot?.error ?? "NURA snapshot indisponível" },
              loadedAt: new Date().toISOString(),
            });
          } catch (error) {
            if (controller.signal.aborted) return;
            setState({
              ...initialState,
              loading: false,
              plan: "Admin Master",
              active: true,
              isAdmin: true,
              benefits,
              errors: { admin: error instanceof Error ? error.message : "NURA snapshot indisponível" },
              loadedAt: new Date().toISOString(),
            });
          }
          return;
        }

        const jobs: Array<Promise<{ key: string; payload?: any; error?: string }>> = [];
        const add = (key: string, enabled: boolean, url: string) => {
          if (!enabled) return;
          jobs.push(
            getJson(url)
              .then((payload) => ({ key, payload }))
              .catch((error) => ({
                key,
                error: error instanceof Error ? error.message : "Fonte indisponível",
              }))
          );
        };

        add("finance", benefits.financeiro === true, "/api/financeiro?limit=300");
        add("flow", benefits.financeiro === true, "/api/financeiro/fluxo");
        add("animals", benefits.rebanho === true, "/api/rebanho");
        add("pasture", benefits.pastagem === true, "/api/pastagem");
        add("paddocks", benefits.pastagem === true, "/api/pastagem/piquetes");
        add("lots", benefits.engorda_base === true, "/api/engorda");

        const results = await Promise.all(jobs);
        if (controller.signal.aborted) return;

        const next: HubState = {
          loading: false,
          plan: String(status?.is_admin ? "Admin Master" : status?.plano ?? "—"),
          active: status?.ativo === true,
          isAdmin: status?.is_admin === true,
          benefits,
          adminSnapshot: null,
          finance: null,
          flow: [],
          animals: [],
          pastureSummary: null,
          piquetes: [],
          pastagens: [],
          lots: [],
          errors: {},
          loadedAt: new Date().toISOString(),
        };

        for (const result of results) {
          if (result.error) {
            next.errors[result.key] = result.error;
            continue;
          }

          const payload = result.payload ?? {};
          if (result.key === "finance") {
            const rows = Array.isArray(payload?.data) ? payload.data : [];
            next.finance = rows.length > 0 ? rows[0] : null;
          } else if (result.key === "flow") {
            next.flow = Array.isArray(payload?.fluxo) ? payload.fluxo : [];
          } else if (result.key === "animals") {
            next.animals = Array.isArray(payload?.rows) ? payload.rows : [];
          } else if (result.key === "pasture") {
            const rows = Array.isArray(payload?.data) ? payload.data : [];
            next.pastureSummary = rows.length > 0 ? rows[0] : null;
          } else if (result.key === "paddocks") {
            next.piquetes = Array.isArray(payload?.data?.piquetes) ? payload.data.piquetes : [];
            next.pastagens = Array.isArray(payload?.data?.pastagens) ? payload.data.pastagens : [];
          } else if (result.key === "lots") {
            next.lots = Array.isArray(payload?.rows) ? payload.rows : [];
          }
        }

        setState(next);
      } catch (error) {
        if (controller.signal.aborted) return;
        setState({
          ...initialState,
          loading: false,
          errors: {
            status: error instanceof Error ? error.message : "Não foi possível validar o plano.",
          },
        });
      }
    }

    void load();
    return () => controller.abort();
  }, [dashboardRefreshKey, manualRefresh]);

  const flowChart = useMemo(() => {
    const monthly = new Map<string, { month: string; receipts: number; expenses: number }>();

    for (const row of state.flow) {
      if (!row.data) continue;
      const month = row.data.slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(month)) continue;
      const entry = monthly.get(month) ?? {
        month: monthLabel(month),
        receipts: 0,
        expenses: 0,
      };
      const amount = numberOrNull(row.valor) ?? 0;
      if (amount >= 0) entry.receipts += amount;
      else entry.expenses += Math.abs(amount);
      monthly.set(month, entry);
    }

    return Array.from(monthly.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-12)
      .map(([, value]) => value);
  }, [state.flow]);

  const locationChart = useMemo(() => {
    const groups = new Map<string, number>();
    for (const animal of state.animals) {
      const location = String(animal.movimentacao_local ?? "Sem localização").trim() || "Sem localização";
      groups.set(location, (groups.get(location) ?? 0) + 1);
    }
    return Array.from(groups.entries())
      .map(([name, animals]) => ({ name, animals }))
      .sort((a, b) => b.animals - a.animals)
      .slice(0, 8);
  }, [state.animals]);

  const animalWeights = useMemo(() => {
    const weights = state.animals
      .map((animal) => numberOrNull(animal.peso))
      .filter((value): value is number => value !== null && value > 0);
    const total = weights.reduce((sum, value) => sum + value, 0);
    return {
      count: weights.length,
      average: weights.length > 0 ? total / weights.length : null,
      total,
    };
  }, [state.animals]);

  const financeHasData = state.finance !== null;
  const revenue = financeHasData
    ? numberOrNull(state.finance?.total_receitas ?? state.finance?.receita_bruta)
    : null;
  const expenses = financeHasData
    ? numberOrNull(state.finance?.total_despesas ?? state.finance?.custo_operacional)
    : null;
  const operatingResult = financeHasData
    ? numberOrNull(state.finance?.lucro ?? state.finance?.lucro_liquido)
    : null;
  const pastureArea = numberOrNull(
    state.pastureSummary?.area_total_ha ??
    state.piquetes.reduce((sum, row) => sum + (numberOrNull(row.area_ha) ?? 0), 0)
  );

  const featureCards: Array<{ key: FeatureKey; label: string }> = [
    { key: "financeiro", label: "Financeiro" },
    { key: "rebanho", label: "Rebanho" },
    { key: "pastagem", label: "Pastagem e piquetes" },
    { key: "engorda_base", label: "Engorda" },
  ];

  const enabledCount = featureCards.filter((item) => state.benefits[item.key] === true).length;

  if (!state.loading && state.isAdmin) {
    return (
      <AdminMasterOperationalView
        snapshot={state.adminSnapshot}
        loading={state.loading}
        onRefresh={refresh}
      />
    );
  }

  return (
    <main className="min-h-screen space-y-8 bg-gradient-to-br from-[#0F2A1A] via-[#123622] to-[#0A2117] p-4 md:p-8">
      <div className="mx-auto max-w-7xl space-y-8">
        <header className="rounded-3xl border border-[#34D399]/20 bg-gradient-to-br from-[#1A3F2A] to-[#0B2418] p-6 shadow-xl md:p-8">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.28em] text-[#34D399]">
                PECUARIATECH • CENTRO OPERACIONAL 360°
              </p>
              <h1 className="mt-2 text-3xl font-black text-white md:text-4xl">
                Planilha Operacional Inteligente
              </h1>
              <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[#A7F3D0]/70">
                Visão consolidada dos dados registrados em Financeiro, Rebanho, Pastagem,
                Piquetes e Engorda. Os gráficos usam somente movimentações existentes nas fontes oficiais.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-[#34D399]/25 bg-[#34D399]/10 px-3 py-2 text-xs font-bold text-[#A7F3D0]">
                {state.loading ? "CONSULTANDO FONTES" : state.active ? state.plan.toUpperCase() : "PLANO INATIVO"}
              </span>
              <button
                onClick={refresh}
                disabled={state.loading}
                className="rounded-xl border border-[#34D399]/30 px-4 py-2 text-xs font-bold text-[#A7F3D0] transition hover:bg-[#34D399]/10 disabled:opacity-50"
              >
                {state.loading ? "Atualizando…" : "↻ Atualizar leitura"}
              </button>
            </div>
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            {featureCards.map((item) => {
              const included = state.benefits[item.key] === true;
              return (
                <span
                  key={item.key}
                  className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold ${
                    state.loading
                      ? "border-white/10 bg-white/5 text-white/50"
                      : included
                        ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200"
                        : "border-white/10 bg-white/5 text-white/40"
                  }`}
                >
                  {state.loading ? "◌" : included ? "✓" : "🔒"} {item.label}
                  {state.loading ? " · verificando" : ""}
                </span>
              );
            })}
            <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] text-[#A7F3D0]/55">
              {state.loading ? "Validando benefícios…" : `${enabledCount}/4 eixos incluídos`}
            </span>
          </div>
        </header>

        {state.errors.status && (
          <div className="rounded-xl border border-amber-300/30 bg-amber-300/10 p-4 text-sm text-amber-100">
            Não foi possível validar o plano e a sessão: {state.errors.status}
          </div>
        )}

        {state.isAdmin && (
          <div className="rounded-xl border border-sky-300/20 bg-sky-300/5 p-4 text-xs leading-relaxed text-sky-100/80">
            Visão do Admin Master: este painel consulta o contexto da conta autenticada.
            Não soma automaticamente dados de produtores diferentes. A consolidação multiempresa
            exige seleção e autorização explícita do produtor/unidade.
          </div>
        )}

        <section className="space-y-3">
          <SectionTitle
            eyebrow="Equação Y • fontes existentes"
            title="Indicadores operacionais e financeiros"
            description="Sem dados artificiais: uma fonte vazia aparece como ausência de registros, não como resultado financeiro zero."
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <MetricCard
              title="Animais cadastrados"
              value={state.benefits.rebanho ? state.animals.length.toLocaleString("pt-BR") : "—"}
              note={state.errors.animals || (state.animals.length ? "Fonte: /api/rebanho" : "Nenhum animal registrado nesta conta")}
              loading={state.loading}
              locked={!state.benefits.rebanho}
            />
            <MetricCard
              title="Peso médio registrado"
              value={state.benefits.rebanho && animalWeights.average !== null ? `${formatNumber(animalWeights.average, 1)} kg` : "—"}
              note={state.benefits.rebanho ? `${animalWeights.count} animal(is) com peso válido` : "Requer benefício Rebanho"}
              loading={state.loading}
              locked={!state.benefits.rebanho}
            />
            <MetricCard
              title="Piquetes cadastrados"
              value={state.benefits.pastagem ? state.piquetes.length.toLocaleString("pt-BR") : "—"}
              note={state.errors.paddocks || (state.piquetes.length ? "Fonte: /api/pastagem/piquetes" : "Nenhum piquete registrado nesta conta")}
              loading={state.loading}
              locked={!state.benefits.pastagem}
            />
            <MetricCard
              title="Área total de pastagem"
              value={state.benefits.pastagem && pastureArea !== null ? `${formatNumber(pastureArea, 2)} ha` : "—"}
              note={state.benefits.pastagem ? "Área consolidada da fonte Pastagem" : "Requer benefício Pastagem"}
              loading={state.loading}
              locked={!state.benefits.pastagem}
            />
            <MetricCard
              title="Lotes de engorda"
              value={state.benefits.engorda_base ? state.lots.length.toLocaleString("pt-BR") : "—"}
              note={state.errors.lots || (state.lots.length ? "Fonte: /api/engorda" : "Nenhum lote registrado nesta conta")}
              loading={state.loading}
              locked={!state.benefits.engorda_base}
            />
            <MetricCard
              title="GMD médio dos lotes"
              value={state.benefits.engorda_base && state.lots.some((row) => numberOrNull(row.gmd) !== null)
                ? `${formatNumber(
                    state.lots.reduce((sum, row) => sum + (numberOrNull(row.gmd) ?? 0), 0) /
                    state.lots.filter((row) => numberOrNull(row.gmd) !== null).length,
                    3
                  )} kg/dia`
                : "—"}
              note={state.benefits.engorda_base ? "Calculado somente sobre GMD informado" : "Requer benefício Engorda"}
              loading={state.loading}
              locked={!state.benefits.engorda_base}
            />
            <MetricCard
              title="Receita bruta registrada"
              value={state.benefits.financeiro && revenue !== null ? formatCurrency(revenue) : "—"}
              note={state.errors.finance || (financeHasData ? "Consolidado da fonte vw_financeiro_resumo" : "Sem lançamentos financeiros nesta conta")}
              loading={state.loading}
              locked={!state.benefits.financeiro}
            />
            <MetricCard
              title="Despesas registradas"
              value={state.benefits.financeiro && expenses !== null ? formatCurrency(expenses) : "—"}
              note={state.benefits.financeiro ? "Consolidado da fonte financeira" : "Requer benefício Financeiro"}
              loading={state.loading}
              locked={!state.benefits.financeiro}
            />
            <MetricCard
              title="Resultado registrado"
              value={state.benefits.financeiro && operatingResult !== null ? formatCurrency(operatingResult) : "—"}
              note={state.benefits.financeiro ? "Receitas menos despesas registradas; não é conciliação bancária" : "Requer benefício Financeiro"}
              loading={state.loading}
              locked={!state.benefits.financeiro}
            />
          </div>
        </section>

        <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <article className="rounded-2xl border border-[#34D399]/15 bg-[#153A27]/70 p-5">
            <SectionTitle
              eyebrow="Financeiro • registros reais"
              title="Movimentação por competência"
              description="Entradas e saídas agrupadas por mês a partir da view de fluxo existente."
            />
            {state.benefits.financeiro && flowChart.length > 0 ? (
              <div className="mt-5 h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={flowChart}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#28563D" />
                    <XAxis dataKey="month" stroke="#A7F3D0" />
                    <YAxis stroke="#A7F3D0" tickFormatter={(value) => `R$ ${Number(value).toLocaleString("pt-BR")}`} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#102D1F", border: "1px solid #2A7050", borderRadius: 12, color: "#fff" }}
                      formatter={(value) => formatCurrency(Number(value))}
                    />
                    <Legend />
                    <Bar dataKey="receipts" name="Entradas" fill="#34D399" radius={[5, 5, 0, 0]} />
                    <Bar dataKey="expenses" name="Saídas" fill="#FBBF24" radius={[5, 5, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="mt-5 flex h-64 items-center justify-center rounded-xl border border-dashed border-[#34D399]/15 text-center text-sm text-[#A7F3D0]/45">
                {state.benefits.financeiro ? "Sem movimentações financeiras registradas para gerar o gráfico." : "Este recurso não está incluído no plano atual."}
              </div>
            )}
          </article>

          <article className="rounded-2xl border border-[#34D399]/15 bg-[#153A27]/70 p-5">
            <SectionTitle
              eyebrow="Logística • rastreabilidade"
              title="Distribuição do rebanho por localização"
              description="Agrupamento dos animais pelo piquete ou lote atualmente informado no cadastro."
            />
            {state.benefits.rebanho && locationChart.length > 0 ? (
              <div className="mt-5 h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={locationChart} layout="vertical" margin={{ left: 10, right: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#28563D" />
                    <XAxis type="number" stroke="#A7F3D0" allowDecimals={false} />
                    <YAxis type="category" dataKey="name" stroke="#A7F3D0" width={105} tick={{ fontSize: 11 }} />
                    <Tooltip contentStyle={{ backgroundColor: "#102D1F", border: "1px solid #2A7050", borderRadius: 12, color: "#fff" }} />
                    <Bar dataKey="animals" name="Animais" fill="#60A5FA" radius={[0, 5, 5, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="mt-5 flex h-64 items-center justify-center rounded-xl border border-dashed border-[#34D399]/15 text-center text-sm text-[#A7F3D0]/45">
                {state.benefits.rebanho ? "Sem animais/localizações cadastrados para gerar o gráfico." : "Este recurso não está incluído no plano atual."}
              </div>
            )}
          </article>
        </section>

        <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <article className="overflow-hidden rounded-2xl border border-[#34D399]/15 bg-[#153A27]/70">
            <div className="p-5">
              <SectionTitle
                eyebrow="Rebanho • fonte oficial"
                title="Animais e localização atual"
                description="Dados lidos da API já integrada ao módulo Rebanho."
              />
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-[620px] w-full text-left text-xs">
                <thead className="bg-[#0D2B1D] text-[#A7F3D0]/60">
                  <tr>
                    <th className="p-3">Brinco</th>
                    <th className="p-3">Raça</th>
                    <th className="p-3 text-right">Peso</th>
                    <th className="p-3">Piquete / lote</th>
                  </tr>
                </thead>
                <tbody>
                  {state.animals.slice(0, 8).map((animal, index) => (
                    <tr key={animal.animal_id ?? index} className="border-t border-[#34D399]/10 text-[#E6FFF2]/85">
                      <td className="p-3 font-semibold">{animal.animal_brinco ?? animal.brinco ?? "—"}</td>
                      <td className="p-3">{animal.raca ?? "—"}</td>
                      <td className="p-3 text-right">
                        {numberOrNull(animal.peso) === null ? "—" : `${formatNumber(numberOrNull(animal.peso), 1)} kg`}
                      </td>
                      <td className="p-3">{animal.movimentacao_local ?? "Sem localização"}</td>
                    </tr>
                  ))}
                  {state.animals.length === 0 && (
                    <tr><td colSpan={4} className="p-6 text-center text-[#A7F3D0]/40">
                      {state.benefits.rebanho ? "Nenhum animal registrado nesta conta." : "Módulo não incluído no plano."}
                    </td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </article>

          <article className="overflow-hidden rounded-2xl border border-[#34D399]/15 bg-[#153A27]/70">
            <div className="p-5">
              <SectionTitle
                eyebrow="Pastagem • piquetes"
                title="Estrutura de ocupação"
                description="Piquetes retornados pelo cadastro existente, com área, capacidade e status."
              />
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-[560px] w-full text-left text-xs">
                <thead className="bg-[#0D2B1D] text-[#A7F3D0]/60">
                  <tr>
                    <th className="p-3">Piquete</th>
                    <th className="p-3 text-right">Área</th>
                    <th className="p-3 text-right">Capacidade (UA)</th>
                    <th className="p-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {state.piquetes.slice(0, 8).map((piquete) => (
                    <tr key={piquete.id} className="border-t border-[#34D399]/10 text-[#E6FFF2]/85">
                      <td className="p-3 font-semibold">{piquete.nome ?? (piquete.numero ? `Piquete ${piquete.numero}` : "—")}</td>
                      <td className="p-3 text-right">{numberOrNull(piquete.area_ha) === null ? "—" : `${formatNumber(numberOrNull(piquete.area_ha), 2)} ha`}</td>
                      <td className="p-3 text-right">{formatNumber(numberOrNull(piquete.capacidade_ua), 1)}</td>
                      <td className="p-3">{piquete.status ?? "—"}</td>
                    </tr>
                  ))}
                  {state.piquetes.length === 0 && (
                    <tr><td colSpan={4} className="p-6 text-center text-[#A7F3D0]/40">
                      {state.benefits.pastagem ? "Nenhum piquete registrado nesta conta." : "Módulo não incluído no plano."}
                    </td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </article>
        </section>

        <section className="overflow-hidden rounded-2xl border border-[#34D399]/15 bg-[#153A27]/70">
          <div className="p-5">
            <SectionTitle
              eyebrow="Engorda • desempenho zootécnico"
              title="Lotes e evolução de peso"
              description="Somente valores informados no cadastro de Engorda; nenhum ganho médio é estimado."
            />
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-[700px] w-full text-left text-xs">
              <thead className="bg-[#0D2B1D] text-[#A7F3D0]/60">
                <tr>
                  <th className="p-3">Lote</th>
                  <th className="p-3 text-right">Peso inicial</th>
                  <th className="p-3 text-right">Peso final</th>
                  <th className="p-3 text-right">GMD</th>
                  <th className="p-3">Início</th>
                  <th className="p-3">Término</th>
                </tr>
              </thead>
              <tbody>
                {state.lots.slice(0, 10).map((lot) => (
                  <tr key={lot.id} className="border-t border-[#34D399]/10 text-[#E6FFF2]/85">
                    <td className="p-3 font-semibold">{lot.lote ?? "—"}</td>
                    <td className="p-3 text-right">{numberOrNull(lot.peso_inicial) === null ? "—" : `${formatNumber(numberOrNull(lot.peso_inicial), 1)} kg`}</td>
                    <td className="p-3 text-right">{numberOrNull(lot.peso_final) === null ? "—" : `${formatNumber(numberOrNull(lot.peso_final), 1)} kg`}</td>
                    <td className="p-3 text-right">{numberOrNull(lot.gmd) === null ? "—" : `${formatNumber(numberOrNull(lot.gmd), 3)} kg/dia`}</td>
                    <td className="p-3">{formatDate(lot.data_inicio)}</td>
                    <td className="p-3">{formatDate(lot.data_fim)}</td>
                  </tr>
                ))}
                {state.lots.length === 0 && (
                  <tr><td colSpan={6} className="p-6 text-center text-[#A7F3D0]/40">
                    {state.benefits.engorda_base ? "Nenhum lote de engorda registrado nesta conta." : "Engorda não está incluída neste plano."}
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-[#34D399]/15 bg-[#153A27]/70">
          <div className="p-5">
            <SectionTitle
              eyebrow="Financeiro • lançamentos"
              title="Fluxo registrado mais recente"
              description="Últimos lançamentos registrados. O acumulado não é saldo bancário conciliado nem previsão de caixa."
            />
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-[620px] w-full text-left text-xs">
              <thead className="bg-[#0D2B1D] text-[#A7F3D0]/60">
                <tr>
                  <th className="p-3">Data</th>
                  <th className="p-3 text-right">Movimento</th>
                  <th className="p-3 text-right">Acumulado dos lançamentos</th>
                  <th className="p-3">Sinal do acumulado</th>
                </tr>
              </thead>
              <tbody>
                {[...state.flow].reverse().slice(0, 10).map((row, index) => {
                  const value = numberOrNull(row.valor);
                  return (
                    <tr key={`${row.data ?? "row"}-${index}`} className="border-t border-[#34D399]/10 text-[#E6FFF2]/85">
                      <td className="p-3">{formatDate(row.data)}</td>
                      <td className={`p-3 text-right font-semibold ${value !== null && value < 0 ? "text-amber-200" : "text-emerald-200"}`}>
                        {formatCurrency(value)}
                      </td>
                      <td className="p-3 text-right">{formatCurrency(numberOrNull(row.saldo_acumulado))}</td>
                      <td className="p-3">{row.status_caixa === "ACUMULADO_NEGATIVO" ? "Negativo" : row.status_caixa === "ACUMULADO_NAO_NEGATIVO" ? "Não negativo" : "—"}</td>
                    </tr>
                  );
                })}
                {state.flow.length === 0 && (
                  <tr><td colSpan={4} className="p-6 text-center text-[#A7F3D0]/40">
                    {state.benefits.financeiro ? "Nenhum movimento disponível na view de fluxo." : "Financeiro não está incluído neste plano."}
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="space-y-4 rounded-3xl border border-[#34D399]/20 bg-[#153A27]/75 p-5 md:p-7">
          <div>
            <SectionTitle
              eyebrow="Relatórios • documentos da fazenda"
              title="Gerar relatórios inteligentes"
              description="Documentos montados no servidor a partir das fontes oficiais. Cada módulo respeita os benefícios do plano ativo."
            />
          </div>
          {state.benefits.financeiro_profissional ? (
            <>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => void downloadReport("xlsx")}
                  disabled={exporting !== null || state.loading}
                  className="rounded-xl bg-[#34D399] px-5 py-3 text-sm font-black text-[#0F2A1A] transition hover:bg-[#6EE7B7] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {exporting === "xlsx" ? "Gerando Excel…" : "↓ Baixar Excel completo"}
                </button>
                <button
                  type="button"
                  onClick={() => void downloadReport("pdf")}
                  disabled={exporting !== null || state.loading}
                  className="rounded-xl border border-[#34D399]/40 px-5 py-3 text-sm font-bold text-[#A7F3D0] transition hover:bg-[#34D399]/10 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {exporting === "pdf" ? "Gerando PDF…" : "↓ Baixar PDF executivo"}
                </button>
              </div>
              <p className="text-[11px] leading-relaxed text-[#A7F3D0]/45">
                O Excel inclui abas financeiras e, quando os benefícios correspondentes estiverem ativos, Rebanho, Pastagens, Piquetes e Engorda. O PDF apresenta resumo executivo e gráficos financeiros mensais. São documentos gerenciais, não declarações fiscais oficiais.
              </p>
            </>
          ) : (
            <div className="rounded-xl border border-amber-300/20 bg-amber-300/5 p-4 text-sm text-amber-100">
              A geração do relatório integrado exige o benefício Financeiro Profissional. O acesso a Rebanho, Pastagem e Engorda também é verificado individualmente no servidor.
            </div>
          )}
          {exportError && (
            <div className="rounded-xl border border-red-300/20 bg-red-300/5 p-3 text-xs text-red-100">
              {exportError}
            </div>
          )}
        </section>

        <section className="space-y-4 rounded-3xl border border-[#34D399]/20 bg-[#1A3F2A]/70 p-5 md:p-7">
          <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
            <div>
              <SectionTitle
                eyebrow="Motor π • importação inteligente"
                title="Importar, validar e consolidar dados"
                description="Excel, CSV e demais formatos permitidos pelo plano passam pelo gateway autenticado e pela validação do Motor π."
              />
            </div>
            <span className="text-[10px] font-bold text-[#A7F3D0]/45">
              Destinos atualmente homologados: Financeiro e Rebanho
            </span>
          </div>
          {state.benefits.financeiro && <FinanceiroAtalho />}
          <UploadPlanilha tipo="auto" />
          <p className="text-[11px] leading-relaxed text-[#A7F3D0]/45">
            Pastagem, piquetes e Engorda já são consultados nas APIs próprias acima.
            A persistência de arquivos nesses dois domínios não será anunciada como disponível até que
            seus adaptadores do Motor π sejam homologados. Os limites de acesso continuam definidos
            pelo status e pelos benefícios reais do plano.
          </p>
          {Object.keys(state.errors).length > 0 && (
            <div className="rounded-xl border border-amber-300/20 bg-amber-300/5 p-3">
              <p className="text-xs font-bold text-amber-100">Fontes com leitura indisponível</p>
              <ul className="mt-2 space-y-1 text-[11px] text-amber-100/70">
                {Object.entries(state.errors).map(([key, message]) => (
                  <li key={key}>{key}: {message}</li>
                ))}
              </ul>
            </div>
          )}
          {state.loadedAt && (
            <p className="text-[10px] text-[#A7F3D0]/35">
              Última leitura: {new Intl.DateTimeFormat("pt-BR", {
                dateStyle: "short",
                timeStyle: "medium",
                timeZone: "America/Cuiaba",
              }).format(new Date(state.loadedAt))} • Leitura somente dos endpoints existentes.
            </p>
          )}
        </section>
      </div>
    </main>
  );
}
