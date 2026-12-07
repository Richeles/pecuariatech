"use client";

import { useMemo, useState } from "react";

type PreventiveAlert = {
  id: string;
  level: "info" | "attention" | "critical";
  title: string;
  message: string;
  action: string;
  confidence: "high" | "partial";
  source_name?: string | null;
  source_url?: string | null;
  source_date?: string | null;
};

type NuraPreventiva = {
  version?: string;
  status?: "READY" | "PARTIAL" | "UNAVAILABLE";
  generated_at?: string | null;
  alerts?: PreventiveAlert[];
  data_gaps?: string[];
  disclaimer?: string;
};

type Props = {
  diagnostico?: {
    score_biologico?: number | null;
    risco?: string | null;
    compliance?: number | null;
    pressao?: number | null;
    temperatura?: number | null;
    sanidade?: number | null;
    peso?: number | null;
    ganho?: number | null;
  } | null;
  advisory?: string[];
  decisao?: string;
  runtimeOnline?: boolean;
  runtimeStatus?: string;
  nuraPreventiva?: NuraPreventiva | null;
};

type AlertCategory = "all" | "vaccination" | "health" | "climate" | "management";

const FILTERS: Array<{ id: AlertCategory; label: string }> = [
  { id: "all", label: "Visão geral" },
  { id: "vaccination", label: "Vacinação" },
  { id: "health", label: "Sanidade" },
  { id: "climate", label: "Clima" },
  { id: "management", label: "Manejo" },
];

function categoryForAlert(alert: PreventiveAlert): Exclude<AlertCategory, "all"> {
  const text = `${alert.id} ${alert.title} ${alert.message}`.toLowerCase();
  if (/brucelose|aftosa|raiva|vacina|vacin/.test(text)) return "vaccination";
  if (/sanidad|tratamento|histórico sanit|evento sanit|imun/.test(text)) return "health";
  if (/clima|temperatura|telemetria|térmic|termic|thi/.test(text)) return "climate";
  return "management";
}

function categoryLabel(category: Exclude<AlertCategory, "all">) {
  return FILTERS.find((filter) => filter.id === category)?.label ?? "Manejo";
}

function formatDate(value?: string | null) {
  if (!value) return null;

  // YYYY-MM-DD represents a civil date. Do not round-trip through UTC.
  const civil = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (civil) return `${civil[3]}/${civil[2]}/${civil[1]}`;

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(parsed);
}

function levelMeta(level: PreventiveAlert["level"]) {
  if (level === "critical") {
    return {
      label: "PRIORIDADE",
      dot: "bg-rose-300",
      border: "border-rose-300/30",
      badge: "border-rose-300/30 bg-rose-300/10 text-rose-100",
      tone: "text-rose-100",
      strip: "bg-rose-300",
    };
  }
  if (level === "attention") {
    return {
      label: "ATENÇÃO",
      dot: "bg-amber-300",
      border: "border-amber-300/30",
      badge: "border-amber-300/30 bg-amber-300/10 text-amber-100",
      tone: "text-amber-100",
      strip: "bg-amber-300",
    };
  }
  return {
    label: "ORIENTAÇÃO",
    dot: "bg-sky-300",
    border: "border-white/[0.08]",
    badge: "border-sky-300/20 bg-sky-300/[0.07] text-sky-100",
    tone: "text-sky-100",
    strip: "bg-sky-300/50",
  };
}

export default function CentroCognitivoRebanho({
  advisory = [],
  runtimeOnline,
  runtimeStatus,
  nuraPreventiva,
}: Props) {
  const [activeFilter, setActiveFilter] = useState<AlertCategory>("all");

  const alerts = nuraPreventiva?.alerts ?? [];
  const filteredAlerts = useMemo(
    () =>
      activeFilter === "all"
        ? alerts
        : alerts.filter((alert) => categoryForAlert(alert) === activeFilter),
    [activeFilter, alerts]
  );

  const priorityAlerts = filteredAlerts.filter(
    (alert) => alert.level === "attention" || alert.level === "critical"
  );
  const informationAlerts = filteredAlerts.filter((alert) => alert.level === "info");

  const attentionCount = alerts.filter(
    (alert) => alert.level === "attention" || alert.level === "critical"
  ).length;
  const infoCount = alerts.filter((alert) => alert.level === "info").length;
  const dataGaps = nuraPreventiva?.data_gaps ?? [];
  const dataGapCount = dataGaps.length;

  const categoryCounts = FILTERS.filter((filter) => filter.id !== "all").map((filter) => ({
    ...filter,
    count: alerts.filter((alert) => categoryForAlert(alert) === filter.id).length,
  }));

  const runtimeLabel =
    runtimeOnline === true
      ? "Motor conectado"
      : runtimeOnline === false
        ? runtimeStatus?.toUpperCase() || "Motor indisponível"
        : "Status não confirmado";

  const statusLabel =
    nuraPreventiva?.status === "READY"
      ? "Análise completa"
      : nuraPreventiva?.status === "UNAVAILABLE"
        ? "Serviço indisponível"
        : "Análise parcial";

  const visibleAdvisory = advisory.filter(
    (item) => !alerts.some((alert) => alert.message === item)
  );

  const lastUpdated = formatDate(nuraPreventiva?.generated_at);

  return (
    <section className="overflow-hidden rounded-[28px] border border-[#34D399]/20 bg-[#0D2A1C] shadow-[0_28px_80px_rgba(0,0,0,0.24)]">
      {/* Premium executive header */}
      <div className="relative isolate overflow-hidden border-b border-white/[0.07] bg-[radial-gradient(ellipse_at_85%_0%,rgba(52,211,153,0.18),transparent_38%),linear-gradient(125deg,#194A31_0%,#123824_55%,#0D2A1C_100%)] px-5 py-6 md:px-7 md:py-7">
        <div className="pointer-events-none absolute -right-14 -top-24 -z-10 h-72 w-72 rounded-full bg-emerald-300/[0.08] blur-3xl" />
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-300/25 bg-emerald-300/[0.08] px-3 py-1.5 text-[10px] font-black tracking-[0.22em] text-emerald-200">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-300 shadow-[0_0_10px_rgba(110,231,183,0.8)]" />
              PECUARIATECH INTELLIGENCE
            </div>
            <h2 className="mt-4 text-2xl font-black tracking-tight text-white md:text-[30px]">
              NURA Preventiva <span className="text-emerald-300">360°</span>
            </h2>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-emerald-50/65">
              Central inteligente de sanidade, vacinação, clima e manejo do rebanho.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-300/25 bg-emerald-300/[0.08] px-3 py-2 text-xs font-bold text-emerald-100">
              <span className={`h-2 w-2 rounded-full ${runtimeOnline === true ? "bg-emerald-300" : "bg-amber-300"}`} />
              {runtimeLabel}
            </span>
            <span className="rounded-full border border-white/10 bg-black/10 px-3 py-2 text-xs font-semibold text-white/65">
              {statusLabel}
            </span>
          </div>
        </div>

        <div className="mt-7 grid gap-3 sm:grid-cols-3">
          <HeroStat
            label="Atenções prioritárias"
            value={attentionCount}
            note="Exigem acompanhamento"
            tone="attention"
          />
          <HeroStat
            label="Orientações técnicas"
            value={infoCount}
            note="Referências e prevenção"
            tone="info"
          />
          <HeroStat
            label="Dados para completar"
            value={dataGapCount}
            note="Ampliam a precisão da análise"
            tone="neutral"
          />
        </div>
      </div>

      <div className="grid gap-0 xl:grid-cols-[minmax(0,1fr)_310px]">
        {/* Main column */}
        <div className="min-w-0 p-4 md:p-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="text-[10px] font-black uppercase tracking-[0.2em] text-emerald-300/75">
                Acompanhamento inteligente
              </div>
              <h3 className="mt-1 text-lg font-extrabold text-white">
                O que merece sua atenção
              </h3>
            </div>
            {lastUpdated && (
              <span className="text-[11px] text-emerald-50/40">
                Atualizado em {lastUpdated}
              </span>
            )}
          </div>

          <div className="mt-4 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filtrar alertas preventivos">
            {FILTERS.map((filter) => {
              const selected = activeFilter === filter.id;
              const count =
                filter.id === "all"
                  ? alerts.length
                  : categoryCounts.find((item) => item.id === filter.id)?.count ?? 0;
              return (
                <button
                  key={filter.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setActiveFilter(filter.id)}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 ${
                    selected
                      ? "border-emerald-300/45 bg-emerald-300/15 text-emerald-100 shadow-[inset_0_0_0_1px_rgba(110,231,183,0.08)]"
                      : "border-white/[0.08] bg-white/[0.025] text-emerald-50/55 hover:border-emerald-300/25 hover:text-white"
                  }`}
                >
                  {filter.label}
                  <span className={`rounded-md px-1.5 py-0.5 text-[10px] tabular-nums ${selected ? "bg-emerald-200/15 text-emerald-100" : "bg-black/15 text-emerald-50/40"}`}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {priorityAlerts.length > 0 && (
            <section className="mt-6">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[10px] font-black uppercase tracking-[0.18em] text-amber-200/80">
                    Prioridade da fazenda
                  </div>
                  <p className="mt-1 text-xs text-emerald-50/45">
                    Itens classificados para acompanhamento primeiro
                  </p>
                </div>
                <span className="rounded-full border border-amber-200/20 bg-amber-200/[0.06] px-2.5 py-1 text-[10px] font-bold text-amber-100">
                  {priorityAlerts.length} {priorityAlerts.length === 1 ? "item" : "itens"}
                </span>
              </div>

              <div className="grid gap-3">
                {priorityAlerts.map((alert) => (
                  <PriorityAlertCard key={alert.id} alert={alert} generatedAt={nuraPreventiva?.generated_at} />
                ))}
              </div>
            </section>
          )}

          {informationAlerts.length > 0 && (
            <section className="mt-7">
              <div className="mb-3">
                <div className="text-[10px] font-black uppercase tracking-[0.18em] text-sky-200/75">
                  Biblioteca de orientações
                </div>
                <p className="mt-1 text-xs text-emerald-50/45">
                  Conteúdos técnicos e referências para consulta
                </p>
              </div>
              <div className="grid gap-3 lg:grid-cols-2">
                {informationAlerts.map((alert) => (
                  <InformationAlertCard key={alert.id} alert={alert} generatedAt={nuraPreventiva?.generated_at} />
                ))}
              </div>
            </section>
          )}

          {filteredAlerts.length === 0 && (
            <div className="mt-5 rounded-2xl border border-white/10 bg-white/[0.025] p-8 text-center">
              <div className="text-sm font-bold text-white">Nenhum item nesta categoria</div>
              <p className="mt-1 text-xs text-emerald-50/45">Escolha outro filtro para consultar as demais informações.</p>
            </div>
          )}

          {visibleAdvisory.length > 0 && (
            <details className="mt-6 rounded-2xl border border-white/[0.08] bg-white/[0.025]">
              <summary className="cursor-pointer px-4 py-3 text-xs font-bold text-emerald-100/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300">
                Observações adicionais do motor ({visibleAdvisory.length})
              </summary>
              <div className="space-y-2 border-t border-white/[0.06] p-4">
                {visibleAdvisory.map((item, index) => (
                  <p key={`${index}-${item.slice(0, 20)}`} className="rounded-lg bg-black/10 p-3 text-xs leading-relaxed text-emerald-50/65">
                    {item}
                  </p>
                ))}
              </div>
            </details>
          )}
        </div>

        {/* Context / data quality rail */}
        <aside className="border-t border-white/[0.07] bg-black/[0.12] p-4 md:p-6 xl:border-l xl:border-t-0">
          <div className="text-[10px] font-black uppercase tracking-[0.2em] text-emerald-300/75">
            Visão da propriedade
          </div>
          <h3 className="mt-1 text-base font-extrabold text-white">
            Cobertura das informações
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-emerald-50/45">
            Distribuição dos alertas recebidos pelo motor atual.
          </p>

          <div className="mt-5 space-y-4">
            {categoryCounts.map((item) => {
              const percentage = alerts.length
                ? Math.round((item.count / alerts.length) * 100)
                : 0;
              return (
                <div key={item.id}>
                  <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
                    <span className="font-semibold text-emerald-50/70">{item.label}</span>
                    <span className="tabular-nums text-emerald-50/45">{item.count}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-300 transition-[width]"
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-7 rounded-2xl border border-amber-200/20 bg-amber-200/[0.045] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[10px] font-black uppercase tracking-[0.14em] text-amber-100/85">
                Completar os dados
              </div>
              <span className="rounded-lg bg-amber-200/10 px-2 py-1 text-xs font-black tabular-nums text-amber-100">
                {dataGapCount}
              </span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-amber-50/60">
              Informações que ainda limitam a precisão das recomendações.
            </p>
            {dataGapCount > 0 ? (
              <ul className="mt-3 space-y-2">
                {dataGaps.map((gap) => (
                  <li key={gap} className="flex gap-2 text-[11px] leading-relaxed text-amber-50/75">
                    <span className="mt-0.5 text-amber-200">•</span>
                    <span>{gap}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-xs text-emerald-100">Nenhuma pendência informada pelo motor.</p>
            )}
          </div>

          <div className="mt-5 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-4">
            <div className="text-[10px] font-black uppercase tracking-[0.14em] text-emerald-100/55">
              Estado da inteligência
            </div>
            <div className="mt-2 flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${runtimeOnline === true ? "bg-emerald-300" : "bg-amber-300"}`} />
              <span className="text-xs font-bold text-white">{runtimeLabel}</span>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-emerald-50/45">
              {statusLabel}. A disponibilidade do motor e a completude dos dados são indicadores diferentes.
            </p>
          </div>
        </aside>
      </div>

      {nuraPreventiva?.disclaimer && (
        <div className="border-t border-white/[0.07] px-4 py-4 md:px-6">
          <p className="text-[10px] leading-relaxed text-emerald-50/40">
            {nuraPreventiva.disclaimer}
          </p>
        </div>
      )}
    </section>
  );
}

function HeroStat({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: number;
  note: string;
  tone: "attention" | "info" | "neutral";
}) {
  const palette = {
    attention: {
      value: "text-amber-100",
      accent: "bg-amber-200/80",
      glow: "from-amber-200/[0.10]",
    },
    info: {
      value: "text-sky-100",
      accent: "bg-sky-200/70",
      glow: "from-sky-200/[0.08]",
    },
    neutral: {
      value: "text-emerald-100",
      accent: "bg-emerald-200/60",
      glow: "from-emerald-200/[0.07]",
    },
  }[tone];

  return (
    <div className={`relative overflow-hidden rounded-2xl border border-white/[0.09] bg-gradient-to-br ${palette.glow} to-black/10 p-4 md:p-5`}>
      <div className={`absolute inset-y-0 left-0 w-0.5 ${palette.accent}`} />
      <div className="text-[9px] font-black uppercase tracking-[0.16em] text-emerald-50/50">
        {label}
      </div>
      <div className={`mt-2 text-3xl font-black tabular-nums ${palette.value}`}>
        {value.toLocaleString("pt-BR")}
      </div>
      <div className="mt-1 text-[10px] text-emerald-50/40">{note}</div>
    </div>
  );
}

function PriorityAlertCard({
  alert,
  generatedAt,
}: {
  alert: PreventiveAlert;
  generatedAt?: string | null;
}) {
  const meta = levelMeta(alert.level);
  const category = categoryLabel(categoryForAlert(alert));

  return (
    <article className={`relative overflow-hidden rounded-2xl border ${meta.border} bg-gradient-to-br from-white/[0.045] to-black/[0.12]`}>
      <div className={`absolute inset-y-0 left-0 w-1 ${meta.strip}`} />
      <div className="p-4 pl-5 md:p-5 md:pl-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full border px-2.5 py-1 text-[9px] font-black tracking-[0.12em] ${meta.badge}`}>
            {meta.label}
          </span>
          <span className="rounded-full border border-white/[0.08] px-2.5 py-1 text-[9px] font-semibold text-emerald-50/50">
            {category}
          </span>
          <span className="ml-auto text-[10px] text-emerald-50/35">
            {alert.confidence === "high" ? "Fonte oficial" : "Evidência parcial"}
          </span>
        </div>
        <h4 className="mt-3 text-base font-extrabold leading-snug text-white">
          {alert.title}
        </h4>
        <p className="mt-2 max-w-4xl text-sm leading-relaxed text-emerald-50/70">
          {alert.message}
        </p>
        {alert.action && (
          <div className="mt-4 rounded-xl border border-emerald-300/15 bg-emerald-300/[0.055] p-3.5">
            <div className="text-[9px] font-black uppercase tracking-[0.16em] text-emerald-200/75">
              Próxima ação recomendada
            </div>
            <p className="mt-1.5 text-sm font-semibold leading-relaxed text-emerald-50/85">
              {alert.action}
            </p>
          </div>
        )}
        <details className="mt-4 border-t border-white/[0.07] pt-3">
          <summary className="cursor-pointer text-xs font-bold text-emerald-200 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300">
            Consultar evidências e fonte
          </summary>
          <EvidenceDetails alert={alert} generatedAt={generatedAt} />
        </details>
      </div>
    </article>
  );
}

function InformationAlertCard({
  alert,
  generatedAt,
}: {
  alert: PreventiveAlert;
  generatedAt?: string | null;
}) {
  const category = categoryLabel(categoryForAlert(alert));

  return (
    <article className="rounded-2xl border border-sky-200/15 bg-gradient-to-br from-sky-200/[0.045] to-black/[0.10] p-4 transition-colors hover:border-sky-200/25">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full border border-sky-200/20 bg-sky-200/[0.07] px-2.5 py-1 text-[9px] font-black tracking-[0.12em] text-sky-100">
          ORIENTAÇÃO TÉCNICA
        </span>
        <span className="text-[9px] text-emerald-50/40">{category}</span>
      </div>
      <h4 className="mt-3 text-sm font-extrabold leading-snug text-white">
        {alert.title}
      </h4>
      <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-emerald-50/65">
        {alert.message}
      </p>
      {alert.action && (
        <p className="mt-3 border-l-2 border-sky-200/30 pl-3 text-xs leading-relaxed text-emerald-50/70">
          {alert.action}
        </p>
      )}
      <details className="mt-4 border-t border-white/[0.07] pt-3">
        <summary className="cursor-pointer text-[11px] font-bold text-sky-100/85 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-200">
          Fonte e evidências
        </summary>
        <EvidenceDetails alert={alert} generatedAt={generatedAt} />
      </details>
    </article>
  );
}

function EvidenceDetails({
  alert,
  generatedAt,
}: {
  alert: PreventiveAlert;
  generatedAt?: string | null;
}) {
  return (
    <div className="mt-3 grid gap-2 sm:grid-cols-2">
      <EvidenceField
        label="Confiabilidade"
        value={alert.confidence === "high" ? "Referência oficial" : "Parcial — dados incompletos"}
      />
      {alert.source_name && <EvidenceField label="Fonte" value={alert.source_name} />}
      {alert.source_date && (
        <EvidenceField label="Data da referência" value={formatDate(alert.source_date) ?? alert.source_date} />
      )}
      {generatedAt && (
        <EvidenceField label="Consulta gerada em" value={formatDate(generatedAt) ?? generatedAt} />
      )}
      {alert.source_url && (
        <div className="sm:col-span-2">
          <a
            href={alert.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-xl border border-emerald-300/25 px-3 py-2 text-xs font-bold text-emerald-200 transition hover:bg-emerald-300/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
          >
            Abrir referência oficial <span aria-hidden="true">↗</span>
          </a>
        </div>
      )}
    </div>
  );
}

function EvidenceField({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-white/[0.07] bg-black/10 px-3 py-2.5">
      <div className="text-[9px] font-bold uppercase tracking-[0.13em] text-emerald-50/40">
        {label}
      </div>
      <div className="mt-1 break-words text-xs leading-relaxed text-emerald-50/80">
        {value}
      </div>
    </div>
  );
}
