"use client";

import { useEffect, useMemo, useState } from "react";
import { useDashboard } from "../DashboardContext";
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

type ModuleKey = "financeiro" | "rebanho" | "pastagem" | "engorda" | "nutricao" | "sensores" | "icbc";
type TimelineEvent = {
  id: string;
  occurredAt: string;
  module: ModuleKey;
  kind: string;
  title: string;
  description: string;
  amount: number | null;
  records: number;
  scope: "tenant" | "platform";
  nature: "operational" | "demonstration";
};
type SourceInfo = {
  status: "available" | "empty" | "locked" | "unavailable";
  records: number | null;
  note: string;
};
type TimelineResponse = {
  ok: boolean;
  scope?: "tenant" | "platform";
  actor?: "admin_master" | "non_rtv";
  generatedAt?: string;
  summary?: {
    totalEvents: number;
    byModule: Record<ModuleKey, number>;
  };
  events?: TimelineEvent[];
  sources?: Record<string, SourceInfo>;
  demonstrationDataset?: {
    status: string;
    records: number | null;
    linkedToCurrentAnimals?: number | null;
    note: string;
  } | null;
  note?: string;
  error?: string;
};

const FILTERS: Array<{ value: ModuleKey | "todos"; label: string }> = [
  { value: "todos", label: "Todos os módulos" },
  { value: "financeiro", label: "Financeiro" },
  { value: "rebanho", label: "Rebanho" },
  { value: "pastagem", label: "Pastagem e piquetes" },
  { value: "engorda", label: "Engorda" },
  { value: "nutricao", label: "Nutrição" },
  { value: "sensores", label: "Sensores" },
  { value: "icbc", label: "ICBC" },
];

function moduleLabel(module: ModuleKey) {
  return FILTERS.find((item) => item.value === module)?.label ?? module;
}

function moduleClass(module: ModuleKey) {
  switch (module) {
    case "financeiro": return "border-emerald-400/30 bg-emerald-400/10 text-emerald-200";
    case "rebanho": return "border-sky-400/30 bg-sky-400/10 text-sky-200";
    case "pastagem": return "border-lime-400/30 bg-lime-400/10 text-lime-200";
    case "engorda": return "border-amber-400/30 bg-amber-400/10 text-amber-200";
    case "nutricao": return "border-pink-400/30 bg-pink-400/10 text-pink-200";
    case "sensores": return "border-cyan-400/30 bg-cyan-400/10 text-cyan-200";
    default: return "border-violet-400/30 bg-violet-400/10 text-violet-200";
  }
}

function formatDate(value: string, includeTime = true) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(includeTime ? { hour: "2-digit", minute: "2-digit" } : {}),
    timeZone: "America/Cuiaba",
  }).format(date);
}

function formatCurrency(value: number | null) {
  if (value === null || !Number.isFinite(value)) return "—";
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 2,
  });
}

function dateMonth(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    timeZone: "America/Cuiaba",
  }).format(date);
}

function monthCaption(month: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    month: "short",
    year: "2-digit",
    timeZone: "America/Cuiaba",
  }).format(new Date(`${month}-01T12:00:00-04:00`));
}

function Card({ title, value, note }: { title: string; value: string; note: string }) {
  return (
    <article className="rounded-2xl border border-[#34D399]/15 bg-[#153A27]/75 p-4">
      <p className="text-xs text-[#A7F3D0]/55">{title}</p>
      <p className="mt-2 text-2xl font-black text-white">{value}</p>
      <p className="mt-1 text-[10px] text-[#A7F3D0]/40">{note}</p>
    </article>
  );
}

export default function LinhaDoTempo() {
  const { data, loading: dashboardLoading, dashboardRefreshKey } = useDashboard();
  const [timeline, setTimeline] = useState<TimelineResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [moduleFilter, setModuleFilter] = useState<ModuleKey | "todos">("todos");
  const [period, setPeriod] = useState("all");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch("/api/linha-do-tempo", {
          method: "GET",
          cache: "no-store",
          credentials: "include",
          signal: controller.signal,
        });
        const result = await response.json().catch(() => null) as TimelineResponse | null;

        if (!response.ok || result?.ok !== true) {
          throw new Error(result?.error || "Não foi possível atualizar a Linha do Tempo.");
        }
        setTimeline(result);
      } catch (cause) {
        if (controller.signal.aborted) return;
        setTimeline(null);
        setError(cause instanceof Error ? cause.message : "Falha ao consultar eventos.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void load();
    return () => controller.abort();
  }, [dashboardRefreshKey, refreshKey]);

  const events = timeline?.events ?? [];
  const filteredEvents = useMemo(() => {
    const cutoff = period === "all"
      ? null
      : Date.now() - Number(period) * 24 * 60 * 60 * 1000;

    return events.filter((item) => {
      if (moduleFilter !== "todos" && item.module !== moduleFilter) return false;
      const timestamp = new Date(item.occurredAt).getTime();
      return cutoff === null || (Number.isFinite(timestamp) && timestamp >= cutoff);
    });
  }, [events, moduleFilter, period]);

  const activityChart = useMemo(() => {
    const monthly = new Map<string, { month: string; financeiro: number; operacao: number }>();
    for (const item of events) {
      const month = dateMonth(item.occurredAt);
      if (!month) continue;
      const row = monthly.get(month) ?? {
        month: monthCaption(month), financeiro: 0, operacao: 0,
      };
      if (item.module === "financeiro" || item.module === "icbc") row.financeiro += item.records;
      else row.operacao += item.records;
      monthly.set(month, row);
    }
    return Array.from(monthly.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-12)
      .map(([, row]) => row);
  }, [events]);

  const financialChart = useMemo(() => {
    const monthly = new Map<string, { month: string; receitas: number; despesas: number }>();
    for (const item of events) {
      if (item.module !== "financeiro" || item.amount === null) continue;
      if (item.kind !== "receita" && item.kind !== "despesa") continue;
      const month = dateMonth(item.occurredAt);
      if (!month) continue;
      const row = monthly.get(month) ?? {
        month: monthCaption(month), receitas: 0, despesas: 0,
      };
      if (item.kind === "receita") row.receitas += Math.max(0, item.amount);
      if (item.kind === "despesa") row.despesas += Math.abs(item.amount);
      monthly.set(month, row);
    }
    return Array.from(monthly.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-12)
      .map(([, row]) => row);
  }, [events]);

  const byModule = timeline?.summary?.byModule;
  const sources = timeline?.sources ?? {};
  const metrics = [
    { label: "Score π atual", value: data?.score_pi, suffix: " pts" },
    { label: "ROI atual", value: data?.roi, suffix: "%" },
    { label: "Margem atual", value: data?.margem, suffix: "%" },
    { label: "GMD atual", value: data?.gmd, suffix: " kg/dia" },
    { label: "Lotação atual", value: data?.lotacao, suffix: " UA/ha" },
    { label: "Capital Score", value: data?.capital_score, suffix: " pts" },
  ];

  const sourceRows = Object.entries(sources);
  const recentEvents = filteredEvents.slice(0, 120);

  return (
    <main className="min-h-screen space-y-8 bg-gradient-to-br from-[#0F2A1A] via-[#1A3F2A] to-[#0F2A1A] p-4 md:p-8">
      <div className="mx-auto max-w-7xl space-y-8">
        <header className="rounded-2xl border border-[#34D399]/20 bg-gradient-to-br from-[#1A3F2A]/90 to-[#0F2A1A] p-6 shadow-xl">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.25em] text-[#34D399]">
                Histórico integrado • Equação Y • ESR 360°
              </p>
              <h1 className="mt-2 text-2xl font-bold text-white">Linha do Tempo Operacional</h1>
              <p className="mt-2 max-w-3xl text-sm text-[#A7F3D0]/60">
                Registros financeiros, zootécnicos e logísticos sincronizados com as fontes já existentes.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <select
                className="rounded-xl border border-[#34D399]/20 bg-[#0F2A1A]/70 px-3 py-2 text-sm text-white"
                value={period}
                onChange={(event) => setPeriod(event.target.value)}
              >
                <option value="30">Últimos 30 dias</option>
                <option value="90">Últimos 90 dias</option>
                <option value="365">Últimos 12 meses</option>
                <option value="all">Todo o histórico</option>
              </select>
              <button
                type="button"
                onClick={() => setRefreshKey((value) => value + 1)}
                disabled={loading}
                className="rounded-xl border border-[#34D399]/30 px-4 py-2 text-xs font-bold text-[#A7F3D0] disabled:opacity-50"
              >
                {loading ? "Atualizando…" : "↻ Atualizar eventos"}
              </button>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            <span className="rounded-full border border-amber-300/30 bg-amber-300/10 px-3 py-1.5 text-[10px] font-black text-amber-100">
              BASE DEMONSTRATIVA • DADOS FICTÍCIOS
            </span>
            <span className="rounded-full border border-[#34D399]/20 bg-[#34D399]/10 px-3 py-1.5 text-[10px] font-bold text-[#A7F3D0]">
              {timeline?.scope === "platform" ? "VISÃO AGREGADA ADMIN MASTER" : "CONTA AUTENTICADA"}
            </span>
            <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[10px] text-white/55">
              Somente leitura • sem gravações
            </span>
          </div>
        </header>

        <div className="rounded-xl border border-amber-300/25 bg-amber-300/10 p-4 text-xs leading-relaxed text-amber-100/85">
          Os registros carregados foram identificados como fictícios e servem para demonstração e homologação. Não representam operação rural, receita, movimentação bancária ou apuração fiscal real.
        </div>

        {error && (
          <div className="rounded-xl border border-red-400/30 bg-red-400/10 p-4 text-sm text-red-100">{error}</div>
        )}

        <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          <Card title="Eventos disponíveis" value={timeline ? String(timeline.summary?.totalEvents ?? 0) : "—"} note="Fontes integradas e vinculadas" />
          <Card title="Financeiro" value={timeline ? String(byModule?.financeiro ?? 0) : "—"} note={sources.financeiro?.status ?? "Consultando"} />
          <Card title="Rebanho" value={timeline ? String(byModule?.rebanho ?? 0) : "—"} note={sources.rebanho?.status ?? "Consultando"} />
          <Card title="Pastagem e piquetes" value={timeline ? String(byModule?.pastagem ?? 0) : "—"} note={sources.pastagem?.status ?? "Consultando"} />
          <Card title="Engorda" value={timeline ? String(byModule?.engorda ?? 0) : "—"} note={sources.engorda?.status ?? "Consultando"} />
          <Card title="Nutrição" value={timeline ? String(byModule?.nutricao ?? 0) : "—"} note={sources.nutricao?.status ?? "Consultando"} />
          <Card title="Sensores" value={timeline ? String(byModule?.sensores ?? 0) : "—"} note={sources.sensores?.status ?? "Consultando"} />
        </section>

        <section className="space-y-3">
          <div>
            <h2 className="text-sm font-black uppercase tracking-[0.2em] text-[#34D399]">Indicadores atuais</h2>
            <p className="mt-1 text-xs text-[#A7F3D0]/50">Snapshot atual do Dashboard HUB; não representa evolução histórica.</p>
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            {metrics.map((item) => {
              const numeric = item.value === null || item.value === undefined
                ? null : Number(item.value);
              const display = numeric === null || !Number.isFinite(numeric)
                ? "—"
                : `${numeric.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}${item.suffix}`;
              return <Card key={item.label} title={item.label} value={display} note="Indicador atual do HUB" />;
            })}
          </div>
        </section>

        <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <article className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 p-5">
            <h2 className="text-base font-bold text-white">Atividade registrada por competência</h2>
            <p className="mt-1 text-xs text-[#A7F3D0]/45">Contagem de eventos por domínio; não mede produtividade.</p>
            {activityChart.length > 0 ? (
              <div className="mt-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={activityChart}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#2A5A3A" />
                    <XAxis dataKey="month" stroke="#A7F3D0" />
                    <YAxis stroke="#A7F3D0" allowDecimals={false} />
                    <Tooltip contentStyle={{ backgroundColor: "#1A3F2A", borderColor: "#34D399", borderRadius: 12, color: "#fff" }} />
                    <Legend />
                    <Bar dataKey="financeiro" name="Financeiro / ICBC" fill="#34D399" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="operacao" name="Operação rural" fill="#60A5FA" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="mt-4 flex h-64 items-center justify-center text-sm text-[#A7F3D0]/40">
                Nenhum evento para montar o gráfico.
              </div>
            )}
          </article>

          <article className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 p-5">
            <h2 className="text-base font-bold text-white">Receitas e despesas registradas</h2>
            <p className="mt-1 text-xs text-[#A7F3D0]/45">Disponível para contas com detalhamento financeiro individual.</p>
            {financialChart.length > 0 ? (
              <div className="mt-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={financialChart}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#2A5A3A" />
                    <XAxis dataKey="month" stroke="#A7F3D0" />
                    <YAxis stroke="#A7F3D0" tickFormatter={(value) => `R$ ${Number(value).toLocaleString("pt-BR")}`} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#1A3F2A", borderColor: "#34D399", borderRadius: 12, color: "#fff" }}
                      formatter={(value) => formatCurrency(Number(value))}
                    />
                    <Legend />
                    <Bar dataKey="receitas" name="Receitas" fill="#34D399" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="despesas" name="Despesas" fill="#FBBF24" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="mt-4 flex h-64 items-center justify-center text-center text-sm text-[#A7F3D0]/40">
                {timeline?.scope === "platform"
                  ? "Na visão Admin Master, os movimentos financeiros são agregados por segurança e não exibem valores individuais."
                  : "Sem lançamentos financeiros individuais no período."}
              </div>
            )}
          </article>
        </section>

        <section className="space-y-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div>
              <h2 className="text-lg font-bold text-white">Eventos e alterações registradas</h2>
              <p className="mt-1 text-xs text-[#A7F3D0]/45">Últimos 120 eventos do recorte selecionado.</p>
            </div>
            <select
              className="rounded-xl border border-[#34D399]/20 bg-[#0F2A1A]/70 px-3 py-2 text-sm text-white"
              value={moduleFilter}
              onChange={(event) => setModuleFilter(event.target.value as ModuleKey | "todos")}
            >
              {FILTERS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </div>

          {loading && !timeline && (
            <div className="rounded-xl border border-white/10 p-5 text-sm text-[#A7F3D0]/50">Consultando fontes integradas...</div>
          )}
          {!loading && recentEvents.length === 0 && (
            <div className="rounded-2xl border border-dashed border-[#34D399]/20 p-8 text-center">
              <h3 className="font-bold text-white">Nenhum evento associado ao filtro</h3>
              <p className="mt-2 text-xs text-[#A7F3D0]/50">
                A fonte pode estar vazia, bloqueada pelo plano ou sem vínculo verificável com esta conta.
              </p>
            </div>
          )}

          <div className="space-y-3">
            {recentEvents.map((item) => (
              <article key={item.id} className="rounded-xl border border-[#34D399]/15 bg-[#153A27]/75 p-4">
                <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full border px-2.5 py-1 text-[10px] font-bold ${moduleClass(item.module)}`}>
                        {moduleLabel(item.module)}
                      </span>
                      <span className="text-[10px] text-[#A7F3D0]/40">
                        {item.scope === "platform" ? "Agregado da plataforma" : "Conta autenticada"}
                      </span>
                    </div>
                    <h3 className="mt-2 font-bold text-white">{item.title}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#A7F3D0]/60">{item.description}</p>
                  </div>
                  <div className="shrink-0 text-left md:text-right">
                    <p className="text-xs font-semibold text-[#A7F3D0]/75">{formatDate(item.occurredAt)}</p>
                    {item.amount !== null && (
                      <p className="mt-1 text-sm font-bold text-white">{formatCurrency(item.amount)}</p>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        {timeline?.demonstrationDataset && (
          <section className="rounded-2xl border border-amber-300/25 bg-amber-300/5 p-5">
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-200">Base demonstrativa legada • não operacional</p>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Card title="Registros legados" value={timeline.demonstrationDataset.records?.toLocaleString("pt-BR") ?? "—"} note="Tabela animal_movimentacoes" />
              <Card title="Vinculados aos animais atuais" value={timeline.demonstrationDataset.linkedToCurrentAnimals?.toLocaleString("pt-BR") ?? "Não verificado"} note="Associação pelo animal_id" />
              <Card title="Classificação" value="DEMO" note="Não entram no histórico operacional" />
            </div>
            <p className="mt-3 text-xs leading-relaxed text-amber-100/70">{timeline.demonstrationDataset.note}</p>
          </section>
        )}

        <section className="rounded-2xl border border-[#34D399]/15 bg-[#153A27]/65 p-5">
          <h2 className="text-sm font-bold text-white">Estado das fontes</h2>
          <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
            {sourceRows.map(([name, source]) => (
              <div key={name} className="flex items-center justify-between gap-3 rounded-lg bg-black/10 p-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#A7F3D0]/80">{name.replaceAll("_", " ")}</p>
                  <p className="mt-0.5 text-[10px] text-[#A7F3D0]/40">{source.note}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-xs font-bold text-white">{source.records === null ? "—" : source.records.toLocaleString("pt-BR")}</p>
                  <p className={`text-[10px] ${
                    source.status === "available" ? "text-emerald-300" :
                    source.status === "empty" ? "text-amber-200" :
                    source.status === "locked" ? "text-slate-300" : "text-red-300"
                  }`}>{source.status.toUpperCase()}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <p className="text-[10px] leading-relaxed text-[#A7F3D0]/35">
          {timeline?.note ?? "A Linha do Tempo utiliza somente registros associados às fontes consultadas."}
          {timeline?.generatedAt ? ` Consulta: ${formatDate(timeline.generatedAt)}.` : ""}
        </p>
      </div>
    </main>
  );
}
