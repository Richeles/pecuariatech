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
  { id: "all", label: "Todos" },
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

function alertStyle(level: PreventiveAlert["level"]) {
  if (level === "critical") {
    return {
      border: "border-rose-400/30",
      surface: "bg-rose-500/[0.07]",
      badge: "border-rose-400/30 bg-rose-500/15 text-rose-200",
      dot: "bg-rose-300",
      label: "CRÍTICO",
    };
  }

  if (level === "attention") {
    return {
      border: "border-amber-300/30",
      surface: "bg-amber-500/[0.06]",
      badge: "border-amber-300/30 bg-amber-500/10 text-amber-100",
      dot: "bg-amber-300",
      label: "ATENÇÃO",
    };
  }

  return {
    border: "border-sky-300/20",
    surface: "bg-sky-500/[0.035]",
    badge: "border-sky-300/20 bg-sky-500/10 text-sky-100",
    dot: "bg-sky-300",
    label: "INFORMAÇÃO",
  };
}

/**
 * Datas oficiais com formato YYYY-MM-DD são apresentadas como datas civis,
 * sem conversão UTC que possa deslocar o dia no fuso do produtor.
 */
function formatDate(value?: string | null) {
  if (!value) return null;

  const civilDate = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (civilDate) {
    return `${civilDate[3]}/${civilDate[2]}/${civilDate[1]}`;
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

function statusLabel(status?: NuraPreventiva["status"]) {
  if (status === "READY") return "Evidências disponíveis";
  if (status === "UNAVAILABLE") return "Serviço indisponível";
  return "Análise parcial";
}

export default function CentroCognitivoRebanho({
  diagnostico,
  advisory = [],
  decisao,
  runtimeOnline,
  runtimeStatus,
  nuraPreventiva,
}: Props) {
  const [activeFilter, setActiveFilter] = useState<AlertCategory>("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const scoreBiologico =
    typeof diagnostico?.score_biologico === "number"
      ? diagnostico.score_biologico
      : "—";
  const risco = diagnostico?.risco?.trim() || "N/D";
  const compliance =
    typeof diagnostico?.compliance === "number"
      ? diagnostico.compliance
      : "—";
  const runtimeLabel =
    runtimeOnline === true
      ? "ONLINE"
      : runtimeOnline === false
        ? runtimeStatus?.toUpperCase() || "OFFLINE"
        : "INDISPONÍVEL";

  const alerts = nuraPreventiva?.alerts ?? [];
  const attentionCount = alerts.filter(
    (alert) => alert.level === "attention" || alert.level === "critical"
  ).length;
  const informationCount = alerts.filter((alert) => alert.level === "info").length;
  const dataGapCount = nuraPreventiva?.data_gaps?.length ?? 0;

  const filteredAlerts = useMemo(() => {
    if (activeFilter === "all") return alerts;
    return alerts.filter((alert) => categoryForAlert(alert) === activeFilter);
  }, [activeFilter, alerts]);

  const visibleAdvisory = advisory.filter(
    (item) => !alerts.some((alert) => alert.message === item)
  );

  const lastUpdated = formatDate(nuraPreventiva?.generated_at);
  const evidenceStatus = statusLabel(nuraPreventiva?.status);

  return (
    <section className="overflow-hidden rounded-[26px] border border-[#34D399]/20 bg-[#102F20]/85 shadow-[0_24px_70px_rgba(0,0,0,0.18)]">
      {/* Cognitive overview */}
      <div className="relative overflow-hidden border-b border-[#34D399]/10 bg-gradient-to-br from-[#1B4931] via-[#153B29] to-[#102F20] p-5 md:p-7">
        <div className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-[#34D399]/10 blur-3xl" />
        <div className="relative flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#34D399]/25 bg-[#34D399]/10 px-3 py-1.5 text-[10px] font-black tracking-[0.2em] text-[#6EE7B7]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#6EE7B7]" />
              CENTRO COGNITIVO BIOLÓGICO
            </div>
            <h2 className="mt-3 text-xl font-black tracking-tight text-white md:text-2xl">
              Governança Cognitiva do Rebanho
            </h2>
            <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-[#C1E6D0]/65">
              Inteligência preventiva organizada a partir dos registros da fazenda e das referências técnicas disponíveis.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold ${
                runtimeOnline === true
                  ? "border-emerald-300/25 bg-emerald-400/10 text-emerald-100"
                  : "border-amber-300/25 bg-amber-400/10 text-amber-100"
              }`}
              role="status"
            >
              <span className={`h-1.5 w-1.5 rounded-full ${runtimeOnline === true ? "bg-emerald-300" : "bg-amber-300"}`} />
              Motor {runtimeLabel}
            </span>
            <span className="rounded-full border border-white/10 bg-black/10 px-3 py-1.5 text-xs font-semibold text-white/65">
              {evidenceStatus}
            </span>
          </div>
        </div>

        <div className="relative mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label="Score biológico" value={scoreBiologico} />
          <MetricCard label="Risco operacional" value={risco} />
          <MetricCard label="Compliance" value={compliance === "—" ? "—" : `${compliance}%`} />
          <MetricCard label="Decisão recomendada" value={decisao || "Sem decisão"} compact />
        </div>
      </div>

      {/* Preventive intelligence */}
      <div className="p-4 md:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="text-[10px] font-black tracking-[0.24em] text-[#34D399]">
              NURA PREVENTIVA 360°
            </div>
            <h3 className="mt-1.5 text-lg font-extrabold text-white md:text-xl">
              Central de prevenção do rebanho
            </h3>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[#B8DCC8]/55">
              Prioridades, evidências e próximas ações em um só lugar.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-[11px] text-[#B8DCC8]/55">
            {lastUpdated && <span>Atualizado em {lastUpdated}</span>}
            {nuraPreventiva?.version && (
              <span className="rounded-md border border-white/10 px-2 py-0.5">
                {nuraPreventiva.version}
              </span>
            )}
          </div>
        </div>

        {/* Counts are derived from the existing alert payload only. */}
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <SummaryTile
            label="Alertas de atenção"
            value={attentionCount}
            description="Itens classificados para acompanhamento"
            tone="attention"
          />
          <SummaryTile
            label="Orientações"
            value={informationCount}
            description="Referências e recomendações informativas"
            tone="info"
          />
          <SummaryTile
            label="Dados pendentes"
            value={dataGapCount}
            description="Informações que ampliam a análise"
            tone="neutral"
          />
        </div>

        {/* Local filters — no API or payload changes. */}
        <div className="mt-6">
          <div className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-[#9BCBB0]/50">
            Filtrar por assunto
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filtrar alertas preventivos">
            {FILTERS.map((filter) => {
              const selected = activeFilter === filter.id;
              return (
                <button
                  key={filter.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setActiveFilter(filter.id)}
                  className={`shrink-0 rounded-full border px-3.5 py-2 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6EE7B7] ${
                    selected
                      ? "border-[#34D399]/50 bg-[#34D399]/15 text-[#A7F3D0]"
                      : "border-white/10 bg-white/[0.025] text-[#B8DCC8]/65 hover:border-[#34D399]/25 hover:text-white"
                  }`}
                >
                  {filter.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Alerts */}
        <div className="mt-4 space-y-3">
          {filteredAlerts.length > 0 ? (
            filteredAlerts.map((alert) => {
              const style = alertStyle(alert.level);
              const expanded = expandedId === alert.id;
              const category = FILTERS.find(
                (filter) => filter.id === categoryForAlert(alert)
              )?.label ?? "Manejo";

              return (
                <article
                  key={alert.id}
                  className={`overflow-hidden rounded-2xl border ${style.border} ${style.surface} transition-colors`}
                >
                  <div className="p-4 md:p-5">
                    <div className="flex items-start gap-3">
                      <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${style.dot}`} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="text-sm font-bold leading-snug text-white md:text-[15px]">
                            {alert.title}
                          </h4>
                          <span className={`rounded-full border px-2.5 py-1 text-[9px] font-black tracking-wide ${style.badge}`}>
                            {style.label}
                          </span>
                          <span className="rounded-full border border-white/10 bg-black/10 px-2 py-1 text-[9px] font-semibold text-[#B8DCC8]/55">
                            {category}
                          </span>
                        </div>

                        <p className={`mt-2 text-sm leading-relaxed text-[#D4E9DC]/80 ${expanded ? "" : "line-clamp-3"}`}>
                          {alert.message}
                        </p>

                        <button
                          type="button"
                          aria-expanded={expanded}
                          onClick={() => setExpandedId(expanded ? null : alert.id)}
                          className="mt-3 inline-flex items-center gap-2 text-xs font-bold text-[#6EE7B7] transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6EE7B7] rounded"
                        >
                          {expanded ? "Recolher detalhes" : "Ver evidências e próxima ação"}
                          <span aria-hidden="true" className={`transition-transform ${expanded ? "rotate-180" : ""}`}>⌄</span>
                        </button>
                      </div>
                    </div>

                    {expanded && (
                      <div className="mt-4 ml-5 space-y-3 border-l border-[#34D399]/20 pl-4 md:ml-6 md:pl-5">
                        {alert.action && (
                          <div className="rounded-xl border border-[#34D399]/15 bg-[#34D399]/[0.055] p-3.5">
                            <div className="text-[10px] font-black uppercase tracking-[0.16em] text-[#6EE7B7]">
                              Próxima ação
                            </div>
                            <p className="mt-1.5 text-sm leading-relaxed text-[#D5EADF]">
                              {alert.action}
                            </p>
                          </div>
                        )}

                        <div className="grid gap-2 sm:grid-cols-2">
                          <EvidenceField
                            label="Confiabilidade"
                            value={alert.confidence === "high" ? "Referência oficial" : "Parcial — dados incompletos"}
                          />
                          {alert.source_name && (
                            <EvidenceField label="Fonte" value={alert.source_name} />
                          )}
                          {alert.source_date && (
                            <EvidenceField label="Data da referência" value={formatDate(alert.source_date) ?? alert.source_date} />
                          )}
                          {nuraPreventiva?.generated_at && (
                            <EvidenceField label="Consulta gerada em" value={formatDate(nuraPreventiva.generated_at) ?? nuraPreventiva.generated_at} />
                          )}
                        </div>

                        {alert.source_url && (
                          <a
                            href={alert.source_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-2 rounded-lg border border-[#34D399]/25 px-3 py-2 text-xs font-bold text-[#6EE7B7] transition hover:bg-[#34D399]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6EE7B7]"
                          >
                            Consultar fonte original
                            <span aria-hidden="true">↗</span>
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })
          ) : (
            <div className="rounded-2xl border border-white/10 bg-white/[0.025] p-6 text-center">
              <div className="text-sm font-bold text-white">Nenhum alerta nesta categoria</div>
              <p className="mt-1 text-xs text-[#B8DCC8]/55">
                Selecione outro assunto para consultar as demais orientações.
              </p>
            </div>
          )}
        </div>

        {/* Data gaps */}
        {dataGapCount > 0 && (
          <details className="mt-5 rounded-2xl border border-amber-300/20 bg-amber-400/[0.045]">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200">
              <span>
                <span className="block text-xs font-extrabold text-amber-100">
                  O que falta para ampliar a análise
                </span>
                <span className="mt-1 block text-[11px] text-amber-100/55">
                  {dataGapCount} {dataGapCount === 1 ? "item pendente" : "itens pendentes"}
                </span>
              </span>
              <span aria-hidden="true" className="text-amber-200">＋</span>
            </summary>
            <ul className="space-y-2 border-t border-amber-300/10 px-4 py-3 text-xs leading-relaxed text-amber-50/75">
              {nuraPreventiva?.data_gaps?.map((gap) => (
                <li key={gap} className="flex gap-2">
                  <span className="text-amber-200">•</span>
                  <span>{gap}</span>
                </li>
              ))}
            </ul>
          </details>
        )}

        {nuraPreventiva?.disclaimer && (
          <p className="mt-4 rounded-xl border border-white/5 bg-black/10 px-4 py-3 text-[11px] leading-relaxed text-[#B8DCC8]/45">
            {nuraPreventiva.disclaimer}
          </p>
        )}
      </div>

      {/* Existing advisory remains available and unchanged in meaning. */}
      {visibleAdvisory.length > 0 && (
        <div className="border-t border-[#34D399]/10 px-4 py-4 md:px-6">
          <div className="mb-2 text-[10px] font-black uppercase tracking-[0.18em] text-[#9BCBB0]/45">
            Observações do motor
          </div>
          <div className="space-y-2">
            {visibleAdvisory.map((item, index) => (
              <div
                key={`${index}-${item.slice(0, 24)}`}
                className="rounded-xl border border-white/5 bg-white/[0.025] p-3 text-xs leading-relaxed text-[#D4E9DC]/75"
              >
                {item}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function MetricCard({
  label,
  value,
  compact = false,
}: {
  label: string;
  value: string | number;
  compact?: boolean;
}) {
  return (
    <div className="min-w-0 rounded-2xl border border-white/10 bg-[#0B281A]/45 p-3.5 md:p-4">
      <div className="text-[9px] font-bold uppercase tracking-[0.16em] text-[#A7F3D0]/45">
        {label}
      </div>
      <div className={`mt-2 break-words font-extrabold text-white ${compact ? "text-sm leading-snug" : "text-xl md:text-2xl"}`}>
        {value}
      </div>
    </div>
  );
}

function SummaryTile({
  label,
  value,
  description,
  tone,
}: {
  label: string;
  value: number;
  description: string;
  tone: "attention" | "info" | "neutral";
}) {
  const valueColor =
    tone === "attention"
      ? "text-amber-200"
      : tone === "info"
        ? "text-sky-100"
        : "text-[#D5EADF]";

  return (
    <div className="rounded-2xl border border-white/[0.075] bg-black/10 p-4">
      <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#A7F3D0]/50">
        {label}
      </div>
      <div className={`mt-1 text-2xl font-black tabular-nums ${valueColor}`}>
        {value.toLocaleString("pt-BR")}
      </div>
      <p className="mt-1 text-[10px] leading-relaxed text-[#A7F3D0]/40">
        {description}
      </p>
    </div>
  );
}

function EvidenceField({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-white/[0.07] bg-black/10 px-3 py-2.5">
      <div className="text-[9px] font-bold uppercase tracking-[0.13em] text-[#A7F3D0]/40">
        {label}
      </div>
      <div className="mt-1 break-words text-xs leading-relaxed text-[#D4E9DC]/80">
        {value}
      </div>
    </div>
  );
}
