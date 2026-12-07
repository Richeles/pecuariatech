"use client";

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

function alertStyle(level: PreventiveAlert["level"]) {
  if (level === "critical") {
    return {
      border: "border-red-500/30",
      background: "bg-red-500/10",
      badge: "bg-red-500/20 text-red-200",
      label: "CRÍTICO",
    };
  }
  if (level === "attention") {
    return {
      border: "border-amber-500/30",
      background: "bg-amber-500/10",
      badge: "bg-amber-500/20 text-amber-100",
      label: "ATENÇÃO",
    };
  }
  return {
    border: "border-sky-500/20",
    background: "bg-sky-500/5",
    badge: "bg-sky-500/15 text-sky-100",
    label: "INFORMAÇÃO",
  };
}

function formatDate(value?: string | null) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("pt-BR");
}

export default function CentroCognitivoRebanho({
  diagnostico,
  advisory = [],
  decisao,
  runtimeOnline,
  runtimeStatus,
  nuraPreventiva,
}: Props) {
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

  const preventiveAlerts = nuraPreventiva?.alerts ?? [];

  return (
    <div className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 backdrop-blur-sm p-6 shadow-xl">
      {/* HEADER */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="inline-flex rounded-full border border-[#34D399]/20 bg-[#34D399]/10 px-4 py-1.5 text-xs font-black tracking-[0.25em] text-[#34D399]">
            CENTRO COGNITIVO BIOLÓGICO
          </div>
          <h2 className="text-2xl font-bold text-white mt-3">
            Governança Cognitiva Rebanho
          </h2>
          <p className="text-[#A7F3D0]/60 text-sm mt-1 max-w-3xl">
            Análise operacional e prevenção assistida por evidências, fontes técnicas e registros da própria fazenda.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex rounded-full px-4 py-1.5 text-xs font-bold ${
              runtimeOnline === true
                ? "bg-emerald-500/20 text-emerald-100"
                : "bg-amber-500/15 text-amber-200"
            }`}
            role="status"
          >
            ● {runtimeLabel}
          </span>
        </div>
      </div>

      {/* MÉTRICAS */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6">
        <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-4 text-center">
          <div className="text-xs text-[#A7F3D0]/50 uppercase tracking-wider">Score Biológico</div>
          <div className="text-3xl font-bold text-white mt-1">{scoreBiologico}</div>
        </div>
        <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-4 text-center">
          <div className="text-xs text-[#A7F3D0]/50 uppercase tracking-wider">Risco Operacional</div>
          <div className="text-2xl font-bold text-emerald-300 mt-1">{risco}</div>
        </div>
        <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-4 text-center">
          <div className="text-xs text-[#A7F3D0]/50 uppercase tracking-wider">Compliance</div>
          <div className="text-3xl font-bold text-white mt-1">{compliance}%</div>
        </div>
        <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-4 text-center">
          <div className="text-xs text-[#A7F3D0]/50 uppercase tracking-wider">Decisão Recomendada</div>
          <div className="text-sm font-bold text-[#A7F3D0]/80 mt-1">
            {decisao || "Sem decisão"}
          </div>
        </div>
      </div>

      {/* COMPONENTES DO ECOSSISTEMA COGNITIVO */}
      <div className="mt-6 rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/40 p-4">
        <div className="text-xs font-bold text-[#A7F3D0]/40 uppercase tracking-wider mb-3">
          COMPONENTES DO ECOSSISTEMA COGNITIVO
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            "BRINCOS IOT",
            "SANIDADE AI",
            "PRESSÃO ANIMAL",
            "GMD ENGINE",
            "PESO EVOLUTIVO",
            "COMPLIANCE AI",
            "TRACEABILITY",
            "RUNTIME PYTHON",
          ].map((engine) => (
            <span
              key={engine}
              className="rounded-full border border-[#34D399]/20 bg-[#0F2A1A]/60 px-3 py-1.5 text-xs font-bold text-[#34D399]"
            >
              {engine}
            </span>
          ))}
        </div>
      </div>

      {/* NURA PREVENTIVA — REBANHO */}
      <section className="mt-6 rounded-2xl border border-[#34D399]/20 bg-[#0F2A1A]/45 p-4 md:p-5">
        <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="text-xs font-black uppercase tracking-[0.22em] text-[#34D399]">
              NURA PREVENTIVA 360°
            </div>
            <h3 className="mt-2 text-lg font-bold text-white">
              Sanidade, vacinação, clima e manejo
            </h3>
            <p className="mt-1 text-xs text-[#A7F3D0]/55">
              Alertas baseados em fontes oficiais e dados vinculados à conta autenticada.
            </p>
          </div>
          <span className="w-fit rounded-full border border-[#34D399]/20 bg-[#34D399]/10 px-3 py-1 text-xs font-bold text-[#A7F3D0]">
            {nuraPreventiva?.status === "READY"
              ? "EVIDÊNCIAS DISPONÍVEIS"
              : nuraPreventiva?.status === "UNAVAILABLE"
                ? "INDISPONÍVEL"
                : "EVIDÊNCIAS PARCIAIS"}
          </span>
        </div>

        {preventiveAlerts.length > 0 ? (
          <div className="mt-4 space-y-3">
            {preventiveAlerts.map((alert) => {
              const style = alertStyle(alert.level);
              return (
                <article
                  key={alert.id}
                  className={`rounded-xl border ${style.border} ${style.background} p-4`}
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <h4 className="text-sm font-bold text-white">{alert.title}</h4>
                    <span className={`w-fit rounded-full px-2.5 py-1 text-[10px] font-black tracking-wide ${style.badge}`}>
                      {style.label}
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-[#D5E9DC]">
                    {alert.message}
                  </p>
                  {alert.action && (
                    <p className="mt-2 text-sm font-semibold text-[#A7F3D0]">
                      Próxima ação: {alert.action}
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-white/5 pt-2 text-[11px] text-[#A7F3D0]/55">
                    <span>
                      Confiança da fonte: {alert.confidence === "high" ? "referência oficial" : "parcial / dados incompletos"}
                    </span>
                    {alert.source_name && <span>Fonte: {alert.source_name}</span>}
                    {alert.source_date && <span>Referência: {formatDate(alert.source_date)}</span>}
                    {alert.source_url && (
                      <a
                        href={alert.source_url}
                        target="_blank"
                        rel="noreferrer"
                        className="font-bold text-emerald-300 underline underline-offset-2"
                      >
                        Consultar fonte oficial
                      </a>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <p className="mt-4 rounded-xl border border-white/5 bg-white/5 p-4 text-sm text-[#A7F3D0]/70">
            Aguardando evidências preventivas do motor do Rebanho.
          </p>
        )}

        {nuraPreventiva?.data_gaps && nuraPreventiva.data_gaps.length > 0 && (
          <div className="mt-4 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3">
            <div className="text-xs font-bold uppercase tracking-wide text-amber-200">
              Dados que faltam para ampliar a análise
            </div>
            <p className="mt-2 text-xs leading-relaxed text-amber-100/80">
              {nuraPreventiva.data_gaps.join(" • ")}
            </p>
          </div>
        )}

        <p className="mt-4 text-[11px] leading-relaxed text-[#A7F3D0]/45">
          {nuraPreventiva?.disclaimer ||
            "A NURA organiza evidências e alertas preventivos. Não substitui diagnóstico, prescrição ou decisão do responsável técnico."}
        </p>
      </section>

      {/* ADVISORY OPERACIONAL EXISTENTE */}
      {advisory.length > 0 && (
        <div className="mt-4 space-y-2">
          {advisory
            .filter((item) => !preventiveAlerts.some((alert) => alert.message === item))
            .map((item, idx) => (
              <div key={idx} className="rounded-xl border border-yellow-500/20 bg-yellow-500/5 p-3 text-sm text-yellow-400">
                {item}
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
