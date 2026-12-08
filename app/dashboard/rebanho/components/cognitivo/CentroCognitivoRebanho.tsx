"use client";

import Link from "next/link";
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
  records?: {
    vaccinations?: Array<{ animal_id: string | null; brinco: string | null; lote: string | null; tipo: string | null; descricao: string | null; data_aplicacao: string | null }>;
    generic_vaccination_dates?: Array<{ animal_id: string; brinco: string | null; lote: string | null; data_vacina: string; imunogeno_identificado: false }>;
    treatments?: Array<{ animal_id: string | null; brinco: string | null; lote: string | null; tipo: string | null; descricao: string | null; data_aplicacao: string | null }>;
    sanitary_events?: Array<{ animal_id: string | null; brinco: string | null; lote: string | null; tipo: string | null; descricao: string | null; data_evento: string | null }>;
    management?: {
      animals_with_paddock_label?: Array<{ animal_id: string; brinco: string | null; lote: string | null; piquete_informado: string; nome_correspondente_no_cadastro: string | null; correspondencia_exata_por_nome: boolean; area_ha: number | string | null; capacidade_ua: number | string | null }>;
      animals_with_exact_paddock_name_match?: number;
      animals_without_exact_paddock_name_match?: number;
      paddocks?: Array<{ id: string; nome: string; area_ha: number | string | null; capacidade_ua: number | string | null; status: string | null }>;
      relationship_note?: string;
    };
    climate?: { provider_configured?: boolean; data_available?: boolean; source_name?: string | null; source_url?: string | null; locations?: Array<{ nome: string; latitude: number | string; longitude: number | string }> };
  };
  status?: "READY" | "PARTIAL" | "UNAVAILABLE";
  generated_at?: string | null;
  alerts?: PreventiveAlert[];
  data_gaps?: string[];
  evidence?: {
    animals?: number | null;
    females?: number | null;
    females_with_generic_vaccine_date?: number | null;
    birth_date_available?: boolean | null;
    vaccine_type_available?: boolean | null;
    treatment_records?: number | null;
    sanitary_event_records?: number | null;
    temperature_sensor_records?: number | null;
    pastures?: number | null;
    paddocks?: number | null;
  };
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
  gmdRecordsWithoutValidatedUnit?: number | null;
  advisory?: string[];
  decisao?: string;
  runtimeOnline?: boolean;
  runtimeStatus?: string;
  nuraPreventiva?: NuraPreventiva | null;
  engordaRows?: Array<{
    id: string;
    lote: string | null;
    peso_inicial: number | string | null;
    peso_final: number | string | null;
    data_inicio: string | null;
    data_fim: string | null;
    duracao_dias: number | null;
  }>;
  engordaStatus?: "loading" | "available" | "not_included" | "error";
};

type TopicId = "vaccination" | "health" | "climate" | "management" | "gmd" | "data";

type Topic = {
  id: TopicId;
  label: string;
  subtitle: string;
  emoji: string;
  accent: "teal" | "green" | "lime" | "blue" | "amber";
};

const TOPICS: Topic[] = [
  {
    id: "vaccination",
    label: "Vacinação",
    subtitle: "Calendário e campanhas",
    emoji: "💉",
    accent: "teal",
  },
  {
    id: "health",
    label: "Sanidade",
    subtitle: "Tratamentos e ocorrências",
    emoji: "🩺",
    accent: "green",
  },
  {
    id: "climate",
    label: "Clima",
    subtitle: "Temperatura e conforto",
    emoji: "🌤️",
    accent: "blue",
  },
  {
    id: "management",
    label: "Manejo",
    subtitle: "Pastagem e lotação",
    emoji: "🌱",
    accent: "lime",
  },
  {
    id: "gmd",
    label: "GMD",
    subtitle: "Ganho e evolução do peso",
    emoji: "📈",
    accent: "lime",
  },
  {
    id: "data",
    label: "Dados pendentes",
    subtitle: "Completar informações",
    emoji: "📋",
    accent: "amber",
  },
];

function categoryForAlert(alert: PreventiveAlert): Exclude<TopicId, "data"> {
  const text = `${alert.id} ${alert.title} ${alert.message}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  if (/brucelose|aftosa|raiva|vacina|vacin/.test(text)) return "vaccination";
  if (/\bgmd\b|ganho medio|ganho de peso|peso evolutivo/.test(text)) return "gmd";
  if (/sanidade|sanitario|tratamento|historico sanit|evento sanit|imun/.test(text)) return "health";
  if (/clima|temperatura|telemetria|termic|thi/.test(text)) return "climate";
  return "management";
}

function civilDate(value?: string | null) {
  if (!value) return null;

  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (match) return `${match[3]}/${match[2]}/${match[1]}`;

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(parsed);
}

type EngordaRow = {
  id: string;
  lote: string | null;
  peso_inicial: number | string | null;
  peso_final: number | string | null;
  data_inicio: string | null;
  data_fim: string | null;
  duracao_dias: number | null;
};

function dateOrdinal(value?: string | null): number | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const timestamp = Date.UTC(year, month - 1, day);
  const date = new Date(timestamp);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return Math.floor(timestamp / 86_400_000);
}

function calculateGmd(row: EngordaRow): number | null {
  const initial = Number(row.peso_inicial);
  const final = Number(row.peso_final);
  const start = dateOrdinal(row.data_inicio);
  const end = dateOrdinal(row.data_fim);
  if (!Number.isFinite(initial) || !Number.isFinite(final) || initial <= 0 || final <= 0 || start === null || end === null) return null;
  const days = end - start;
  if (days <= 0) return null;
  return Number(((final - initial) / days).toFixed(3));
}

function gapDestination(gap: string): { href: string; label: string } {
  const value = gap.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/gmd|pesagem|peso|engorda/.test(value)) return { href: "/pt/dashboard/engorda", label: "Abrir Engorda" };
  if (/clima|coordenada|latitude|longitude|pastagem|piquete|lotacao|capacidade|area/.test(value)) return { href: "/pt/dashboard/pastagem", label: "Abrir Pastagem" };
  if (/sanidade|tratamento|evento/.test(value)) return { href: "/pt/dashboard/rebanho#sanidade-animal", label: "Ver sanidade" };
  return { href: "/pt/dashboard/rebanho#cadastro-animal", label: "Atualizar rebanho" };
}

function IndividualRecord({
  title,
  identifier,
  lot,
  date,
  description,
}: {
  title: string;
  identifier?: string | null;
  lot?: string | null;
  date?: string | null;
  description?: string | null;
}) {
  return (
    <article className="rounded-xl border border-[#355C46] bg-[#183D2C] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-bold text-[#F0F7F2]">{title}</div>
        <div className="text-[10px] font-semibold text-[#8DE0BF]">
          {identifier ? \`Brinco \${identifier}\` : "Animal sem brinco identificado"}
          {lot ? \` · Lote \${lot}\` : ""}
        </div>
      </div>
      {description && <p className="mt-1 text-[11px] leading-relaxed text-[#BBD2C4]">{description}</p>}
      {date && <p className="mt-2 text-[10px] text-[#8FAF9C]">Data registrada: {civilDate(date)}</p>}
    </article>
  );
}

function levelLabel(level: PreventiveAlert["level"]) {
  if (level === "critical") return "Prioridade";
  if (level === "attention") return "Atenção";
  return "Orientação";
}

function topicPalette(accent: Topic["accent"], selected: boolean) {
  const palettes = {
    teal: {
      icon: "bg-[#D7F3EE] text-[#087F72]",
      ring: "border-[#40BFB0]",
      count: "bg-[#E0F5F1] text-[#087F72]",
      bar: "bg-[#20A99B]",
    },
    green: {
      icon: "bg-[#DFF3E5] text-[#27824B]",
      ring: "border-[#54B77A]",
      count: "bg-[#E5F5E9] text-[#27824B]",
      bar: "bg-[#36A65F]",
    },
    lime: {
      icon: "bg-[#EFF6D7] text-[#6B8E23]",
      ring: "border-[#9FBF4A]",
      count: "bg-[#F1F7DF] text-[#68851F]",
      bar: "bg-[#91B83C]",
    },
    blue: {
      icon: "bg-[#DDEFFA] text-[#2776A8]",
      ring: "border-[#70AED7]",
      count: "bg-[#E6F2FA] text-[#2776A8]",
      bar: "bg-[#4E9ACD]",
    },
    amber: {
      icon: "bg-[#FFF0D5] text-[#A86A10]",
      ring: "border-[#D7A34A]",
      count: "bg-[#FFF3DE] text-[#A86A10]",
      bar: "bg-[#D69A36]",
    },
  }[accent];

  return {
    ...palettes,
    border: selected ? palettes.ring : "border-[#DCE8E1]",
    shadow: selected ? "shadow-[0_8px_24px_rgba(20,100,70,0.12)]" : "shadow-sm",
  };
}

export default function CentroCognitivoRebanho({
  diagnostico,
  advisory = [],
  runtimeOnline,
  runtimeStatus,
  nuraPreventiva,
  gmdRecordsWithoutValidatedUnit,
  engordaRows = [],
  engordaStatus = "loading",
}: Props) {
  const [activeTopic, setActiveTopic] = useState<TopicId | null>(null);
  const [expandedAlert, setExpandedAlert] = useState<string | null>(null);

  const alerts = nuraPreventiva?.alerts ?? [];
  const dataGaps = nuraPreventiva?.data_gaps ?? [];
  const records = nuraPreventiva?.records;
  const validatedEngorda = useMemo(
    () => engordaRows.map((row) => ({ ...row, calculated_gmd: calculateGmd(row) })),
    [engordaRows]
  );
  const validatedEngordaCount = validatedEngorda.filter((row) => row.calculated_gmd !== null).length;

  const topicCounts = useMemo(
    () =>
      TOPICS.map((topic) => ({
        ...topic,
        count:
          topic.id === "data"
            ? dataGaps.length
            : topic.id === "gmd"
              ? engordaStatus === "available" ? validatedEngordaCount : gmdRecordsWithoutValidatedUnit ?? "—"
              : alerts.filter((alert) => categoryForAlert(alert) === topic.id).length,
      })),
    [alerts, dataGaps, gmdRecordsWithoutValidatedUnit, engordaStatus, validatedEngordaCount]
  );

  const selectedTopic = TOPICS.find((topic) => topic.id === activeTopic) ?? null;

  const selectedAlerts = useMemo(
    () =>
      activeTopic && activeTopic !== "data"
        ? alerts.filter((alert) => categoryForAlert(alert) === activeTopic)
        : [],
    [activeTopic, alerts]
  );

  const runtimeLabel =
    runtimeOnline === true
      ? "Motor conectado"
      : runtimeOnline === false
        ? runtimeStatus?.toUpperCase() || "Motor indisponível"
        : "Status não confirmado";

  const analysisLabel =
    nuraPreventiva?.status === "READY"
      ? "Dados disponíveis"
      : nuraPreventiva?.status === "UNAVAILABLE"
        ? "Análise indisponível"
        : "Análise parcial";

  const updatedAt = civilDate(nuraPreventiva?.generated_at);
  const visibleAdvisory = advisory.filter(
    (item) => !alerts.some((alert) => alert.message === item)
  );

  function selectTopic(topicId: TopicId) {
    setActiveTopic((current) => (current === topicId ? null : topicId));
    setExpandedAlert(null);
  }

  return (
    <section className="overflow-hidden rounded-[26px] border border-[#284B3A] bg-[#0D251B] shadow-[0_20px_65px_rgba(4,35,22,0.18)]">
      {/* Clean, reference-inspired header */}
      <header className="relative overflow-hidden bg-[linear-gradient(112deg,#087C70_0%,#15966E_52%,#78AC32_100%)] px-5 py-5 text-white md:px-7 md:py-6">
        <div className="pointer-events-none absolute -right-12 -top-24 h-64 w-64 rounded-full bg-[#153A2A]/10 blur-3xl" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-[#153A2A]/10 px-3 py-1 text-[9px] font-black tracking-[0.2em] text-white/90">
              PECUARIATECH INTELLIGENCE
            </div>
            <h2 className="mt-2 text-xl font-black tracking-tight md:text-2xl">
              NURA Preventiva 360°
            </h2>
            <p className="mt-1 text-xs text-white/80 md:text-sm">
              Escolha um assunto para consultar os alertas e orientações da fazenda.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-[#153A2A]/10 px-3 py-2 text-[10px] font-bold text-white">
              <span className={`h-2 w-2 rounded-full ${runtimeOnline === true ? "bg-[#B6F16C]" : "bg-amber-200"}`} />
              {runtimeLabel}
            </span>
            <span className="rounded-full border border-white/25 bg-[#153A2A]/10 px-3 py-2 text-[10px] font-bold text-white">
              {analysisLabel}
            </span>
          </div>
        </div>
      </header>

      <div className="p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[10px] font-black uppercase tracking-[0.18em] text-[#57CDA8]">
              Painel de assuntos
            </div>
            <h3 className="mt-1 text-base font-extrabold text-[#F0F7F2] md:text-lg">
              Onde deseja consultar?
            </h3>
          </div>
          {updatedAt && (
            <span className="text-[10px] font-medium text-[#A9C5B5]">
              Atualizado em {updatedAt}
            </span>
          )}
        </div>

        {/* Clickable topic tiles: no alert copy until the user selects a topic. */}
        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-6">
          {topicCounts.map((topic) => {
            const selected = activeTopic === topic.id;
            const palette = topicPalette(topic.accent, selected);
            return (
              <button
                key={topic.id}
                type="button"
                aria-pressed={selected}
                onClick={() => selectTopic(topic.id)}
                className={`group min-w-0 rounded-2xl border bg-[#153A2A] p-3 text-left transition duration-150 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#168D75] md:p-4 ${palette.border} ${palette.shadow}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${palette.icon}`}>
                    <span className="text-[25px] leading-none drop-shadow-sm" role="img" aria-label={topic.label}>{topic.emoji}</span>
                  </span>
                  <span className={`rounded-lg px-2 py-1 text-xs font-black tabular-nums ${palette.count}`}>
                    {topic.count}
                  </span>
                </div>
                <div className="mt-3 text-sm font-extrabold leading-tight text-[#F0F7F2]">
                  {topic.label}
                </div>
                <p className="mt-1 min-h-[30px] text-[10px] leading-snug text-[#B0C8B8]">
                  {topic.subtitle}
                </p>
                <div className="mt-3 flex items-center justify-between">
                  <span className="text-[10px] font-bold text-[#5BD7B2]">
                    {selected ? "Fechar" : "Abrir tópico"}
                  </span>
                  <span className="text-sm font-bold text-[#5BD7B2]" aria-hidden="true">
                    {selected ? "−" : "↗"}
                  </span>
                </div>
                <div className="mt-3 h-1 overflow-hidden rounded-full bg-[#315342]">
                  <div
                    className={`h-full rounded-full ${palette.bar}`}
                    style={{
                      width: `${typeof topic.count === "number" && topic.count > 0 ? Math.max(12, Math.min(100, topic.count * 18)) : 0}%`,
                    }}
                  />
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected topic: content appears only after click. */}
        {selectedTopic && (
          <section
            className="mt-5 overflow-hidden rounded-2xl border border-[#355C46] bg-[#153A2A] shadow-sm"
            aria-live="polite"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#31523F] bg-[#183D2C] px-4 py-3 md:px-5">
              <div>
                <div className="text-[9px] font-black uppercase tracking-[0.17em] text-[#71D7B7]">
                  Assunto selecionado
                </div>
                <h4 className="mt-1 text-base font-extrabold text-[#F0F7F2]">
                  {selectedTopic.label}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveTopic(null);
                  setExpandedAlert(null);
                }}
                className="rounded-lg border border-[#355C46] bg-[#153A2A] px-3 py-2 text-[10px] font-bold text-[#C3D8CA] transition hover:bg-[#F0F7F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#168D75]"
              >
                Fechar tópico ×
              </button>
            </div>

            {activeTopic === "health" ? (
              <div className="space-y-3 p-4 md:p-5">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-[#355C46] bg-[#183D2C] p-3">
                    <div className="text-[9px] font-black uppercase tracking-[0.12em] text-[#A9C5B5]">
                      Tratamentos consultados
                    </div>
                    <div className="mt-2 text-2xl font-black text-[#8AE0B7]">
                      {typeof nuraPreventiva?.evidence?.treatment_records === "number"
                        ? nuraPreventiva.evidence.treatment_records
                        : "—"}
                    </div>
                    <div className="mt-1 text-[10px] text-[#9AB7A7]">
                      {nuraPreventiva?.evidence?.treatment_records == null
                        ? "Fonte indisponível"
                        : "Registros vinculados"}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#355C46] bg-[#183D2C] p-3">
                    <div className="text-[9px] font-black uppercase tracking-[0.12em] text-[#A9C5B5]">
                      Eventos sanitários
                    </div>
                    <div className="mt-2 text-2xl font-black text-[#8AE0B7]">
                      {typeof nuraPreventiva?.evidence?.sanitary_event_records === "number"
                        ? nuraPreventiva.evidence.sanitary_event_records
                        : "—"}
                    </div>
                    <div className="mt-1 text-[10px] text-[#9AB7A7]">
                      {nuraPreventiva?.evidence?.sanitary_event_records == null
                        ? "Fonte indisponível"
                        : "Registros vinculados"}
                    </div>
                  </div>
                </div>
                {typeof diagnostico?.sanidade === "number" && Number.isFinite(diagnostico.sanidade) && (
                  <div className="rounded-xl border border-[#3D7557] bg-[#1D4935] p-3">
                    <div className="text-[9px] font-black uppercase tracking-[0.12em] text-[#57CDA8]">
                      Indicador sanitário retornado pela fonte
                    </div>
                    <div className="mt-1 text-xl font-black text-[#DDECE1]">
                      {new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(diagnostico.sanidade)}
                    </div>
                    <div className="mt-1 text-[10px] text-[#A9C5B5]">
                      Valor exibido sem presumir escala ou classificação clínica.
                    </div>
                  </div>
                )}
                {selectedAlerts.length > 0 ? (
                  <div className="divide-y divide-[#31523F] rounded-xl border border-[#31523F] bg-[#153A2A]">
                    {selectedAlerts.map((alert) => {
                      const expanded = expandedAlert === alert.id;
                      return (
                        <article key={alert.id} className="px-4 py-4">
                          <button
                            type="button"
                            aria-expanded={expanded}
                            onClick={() => setExpandedAlert(expanded ? null : alert.id)}
                            className="flex w-full items-center justify-between gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#168D75]"
                          >
                            <span className="text-sm font-bold text-[#F0F7F2]">{alert.title}</span>
                            <span className="text-[10px] font-bold text-[#5BD7B2]">{expanded ? "Recolher" : "Ver dados"}</span>
                          </button>
                          {expanded && (
                            <div className="mt-3 space-y-2 text-xs leading-relaxed text-[#C4D8CB]">
                              <p>{alert.message}</p>
                              {alert.action && <p className="font-semibold">Próxima ação: {alert.action}</p>}
                              {alert.source_name && <p>Fonte: {alert.source_name}</p>}
                              {alert.source_date && <p>Referência: {civilDate(alert.source_date)}</p>}
                              {alert.source_url && <a href={alert.source_url} target="_blank" rel="noopener noreferrer" className="font-bold text-[#5BD7B2] underline">Consultar fonte ↗</a>}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <EmptyTopic text="Não há alertas adicionais de sanidade neste retorno do motor." />
                )}
              </div>
            ) : activeTopic === "gmd" ? (
              <div className="space-y-3 p-4 md:p-5">
                <div className="rounded-xl border border-[#806B39] bg-[#3C3520] p-4">
                  <div className="text-[10px] font-black uppercase tracking-[0.14em] text-[#F0C978]">
                    Validação do GMD
                  </div>
                  <div className="mt-2 text-2xl font-black text-[#DDECE1]">
                    {gmdRecordsWithoutValidatedUnit == null
                      ? "—"
                      : new Intl.NumberFormat("pt-BR").format(gmdRecordsWithoutValidatedUnit)}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#D7CBA7]">
                    {gmdRecordsWithoutValidatedUnit == null
                      ? "A quantidade de registros com GMD ainda não foi retornada pela fonte operacional."
                      : gmdRecordsWithoutValidatedUnit > 0
                        ? "Registros possuem valor de GMD, mas unidade e intervalo de pesagem ainda não validados. O motor não interpreta esses valores como kg/dia."
                        : "Nenhum registro com valor de GMD pendente de validação foi identificado na consulta atual."}
                  </p>
                </div>
                {selectedAlerts.length > 0 ? (
                  <div className="divide-y divide-[#31523F] rounded-xl border border-[#31523F] bg-[#153A2A]">
                    {selectedAlerts.map((alert) => {
                      const expanded = expandedAlert === alert.id;
                      return (
                        <article key={alert.id} className="px-4 py-4">
                          <button
                            type="button"
                            aria-expanded={expanded}
                            onClick={() => setExpandedAlert(expanded ? null : alert.id)}
                            className="flex w-full items-center justify-between gap-3 text-left"
                          >
                            <span className="text-sm font-bold text-[#F0F7F2]">{alert.title}</span>
                            <span className="text-[10px] font-bold text-[#5BD7B2]">{expanded ? "Recolher" : "Ver dados"}</span>
                          </button>
                          {expanded && (
                            <div className="mt-3 space-y-2 text-xs leading-relaxed text-[#C4D8CB]">
                              <p>{alert.message}</p>
                              {alert.action && <p className="font-semibold">Próxima ação: {alert.action}</p>}
                              {alert.source_name && <p>Fonte: {alert.source_name}</p>}
                              {alert.source_url && <a href={alert.source_url} target="_blank" rel="noopener noreferrer" className="font-bold text-[#5BD7B2] underline">Consultar fonte ↗</a>}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <EmptyTopic text="Não há alertas de GMD adicionais. Complete os registros de pesagem para ampliar a análise." />
                )}
              </div>
            ) : activeTopic === "data" ? (
              <div className="p-4 md:p-5">
                {dataGaps.length > 0 ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {dataGaps.map((gap, index) => (
                      <div
                        key={gap}
                        className="flex items-start gap-3 rounded-xl border border-[#355C46] bg-[#1B402F] p-3"
                      >
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#FFF1D8] text-xs font-black text-[#F0C477]">
                          {index + 1}
                        </span>
                        <span className="pt-1 text-xs leading-relaxed text-[#C8DDD0]">
                          {gap}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyTopic text="Não há dados pendentes informados pelo motor." />
                )}
              </div>
            ) : selectedAlerts.length > 0 ? (
              <div className="divide-y divide-[#31523F]">
                {selectedAlerts.map((alert) => {
                  const expanded = expandedAlert === alert.id;
                  const attention = alert.level === "attention" || alert.level === "critical";
                  return (
                    <article key={alert.id} className="px-4 py-4 md:px-5">
                      <button
                        type="button"
                        aria-expanded={expanded}
                        onClick={() => setExpandedAlert(expanded ? null : alert.id)}
                        className="flex w-full items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#168D75]"
                      >
                        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-black ${attention ? "bg-[#FFF0D7] text-[#F0C477]" : "bg-[#E1F3EC] text-[#20815D]"}`}>
                          {attention ? "!" : "i"}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-bold leading-snug text-[#F0F7F2]">
                            {alert.title}
                          </span>
                          <span className="mt-1 block text-[10px] text-[#9DB9A9]">
                            {levelLabel(alert.level)} · {alert.confidence === "high" ? "Fonte oficial" : "Evidência parcial"}
                          </span>
                        </span>
                        <span className="shrink-0 rounded-lg bg-[#244735] px-2.5 py-1.5 text-[10px] font-bold text-[#57CDA8]">
                          {expanded ? "Recolher" : "Ver dados"}
                        </span>
                      </button>

                      {expanded && (
                        <div className="ml-12 mt-3 space-y-3">
                          <p className="text-xs leading-relaxed text-[#C4D8CB]">
                            {alert.message}
                          </p>
                          {alert.action && (
                            <div className="rounded-xl border border-[#3D7557] bg-[#1D4935] p-3">
                              <div className="text-[9px] font-black uppercase tracking-[0.14em] text-[#57CDA8]">
                                Próxima ação recomendada
                              </div>
                              <p className="mt-1 text-xs font-semibold leading-relaxed text-[#DDECE1]">
                                {alert.action}
                              </p>
                            </div>
                          )}
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-[#9AB7A7]">
                            {alert.source_name && <span>Fonte: {alert.source_name}</span>}
                            {alert.source_date && <span>Referência: {civilDate(alert.source_date) ?? alert.source_date}</span>}
                          </div>
                          {alert.source_url && (
                            <a
                              href={alert.source_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-[#5BD7B2] underline underline-offset-2 hover:text-[#86E6C5]"
                            >
                              Consultar fonte original ↗
                            </a>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="p-4 md:p-5">
                <EmptyTopic text="Nenhum alerta disponível neste assunto no momento." />
              </div>
            )}
          </section>
        )}

        {!selectedTopic && (
          <div className="mt-5 flex items-center gap-3 rounded-xl border border-dashed border-[#426C54] bg-[#163A2C] px-4 py-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#DFF3E8] text-[#21835E]">
              ↗
            </span>
            <p className="text-xs text-[#B4CCBE]">
              Clique em um dos tópicos acima para abrir somente as informações daquele assunto.
            </p>
          </div>
        )}

        {visibleAdvisory.length > 0 && (
          <details className="mt-4 rounded-xl border border-[#355C46] bg-[#153A2A]">
            <summary className="cursor-pointer px-4 py-3 text-[11px] font-bold text-[#B7CDBE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#168D75]">
              Observações adicionais do motor ({visibleAdvisory.length})
            </summary>
            <div className="space-y-2 border-t border-[#EAF0EC] p-4">
              {visibleAdvisory.map((item, index) => (
                <p key={`${index}-${item.slice(0, 20)}`} className="rounded-lg bg-[#17382A] p-3 text-xs leading-relaxed text-[#B7CDBE]">
                  {item}
                </p>
              ))}
            </div>
          </details>
        )}

        {nuraPreventiva?.disclaimer && (
          <p className="mt-4 text-[10px] leading-relaxed text-[#A7C1B2]">
            {nuraPreventiva.disclaimer}
          </p>
        )}
      </div>
    </section>
  );
}

function EmptyTopic({ text }: { text: string }) {
  return (
    <div className="rounded-xl bg-[#17382A] px-4 py-6 text-center">
      <div className="text-sm font-bold text-[#DDECE1]">{text}</div>
    </div>
  );
}
