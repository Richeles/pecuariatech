"use client";

type ApiState = "loading" | "available" | "unavailable";

type Props = {
  gmd: number | null;
  conversao: number | null;
  eficiencia: number | null;
  risco: string;
  apiState: ApiState;
};

function metric(value: number | null, digits: number): string {
  return value === null
    ? "—"
    : value.toLocaleString("pt-BR", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      });
}

function riskColor(risk: string): string {
  if (risk === "BAIXO") return "text-green-400";
  if (risk === "MODERADO") return "text-yellow-400";
  if (risk === "ALTO" || risk === "CRÍTICO" || risk === "CRITICO") return "text-red-400";
  return "text-[#A7F3D0]/60";
}

export default function CentroCognitivoEngorda({
  gmd,
  conversao,
  eficiencia,
  risco,
  apiState,
}: Props) {
  return (
    <div className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 backdrop-blur-sm p-6 shadow-xl">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="inline-flex rounded-full border border-[#34D399]/20 bg-[#34D399]/10 px-4 py-1.5 text-xs font-black tracking-[0.25em] text-[#34D399]">
            ENGORDA COGNITIVE ENGINE
          </div>
          <h2 className="text-2xl font-bold text-white mt-3">
            Governança Cognitiva da Engorda
          </h2>
          <p className="text-[#A7F3D0]/60 text-sm mt-1 max-w-3xl">
            Indicadores derivados das fontes operacionais disponíveis. Métricas sem
            registro validado permanecem indisponíveis.
          </p>
        </div>
        <span
          className={`inline-flex rounded-full px-4 py-1.5 text-xs font-bold ${
            apiState === "available"
              ? "bg-emerald-500/20 text-emerald-100"
              : apiState === "unavailable"
                ? "bg-amber-500/15 text-amber-200"
                : "bg-white/5 text-[#A7F3D0]/70"
          }`}
        >
          {apiState === "available"
            ? "API operacional disponível"
            : apiState === "unavailable"
              ? "API operacional indisponível"
              : "Consultando API"}
        </span>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6">
        <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-4 text-center">
          <div className="text-xs text-[#A7F3D0]/50 uppercase tracking-wider">GMD</div>
          <div className="text-3xl font-bold text-white mt-1">
            {gmd === null ? "—" : `${metric(gmd, 2)} kg/dia`}
          </div>
        </div>
        <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-4 text-center">
          <div className="text-xs text-[#A7F3D0]/50 uppercase tracking-wider">Conversão registrada</div>
          <div className="text-3xl font-bold text-white mt-1">
            {conversao === null ? "—" : `${metric(conversao, 1)} kg/kg`}
          </div>
        </div>
        <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-4 text-center">
          <div className="text-xs text-[#A7F3D0]/50 uppercase tracking-wider">Eficiência</div>
          <div className="text-3xl font-bold text-white mt-1">
            {eficiencia === null ? "—" : `${metric(eficiencia, 1)}%`}
          </div>
        </div>
        <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-4 text-center">
          <div className="text-xs text-[#A7F3D0]/50 uppercase tracking-wider">Risco estrutural</div>
          <div className={`text-2xl font-bold mt-1 ${riskColor(risco)}`}>
            {risco}
          </div>
        </div>
      </div>

      <div className="mt-6 rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/40 p-4">
        <div className="text-xs font-bold text-[#A7F3D0]/40 uppercase tracking-wider mb-2">
          Capacidades do módulo
        </div>
        <p className="text-sm text-[#A7F3D0]/65">
          GMD, conversão alimentar, nutrição, lote e monitoramento térmico são
          dimensões previstas. A exibição desta lista não confirma sensores ou
          equipamentos conectados.
        </p>
      </div>

      <div className="mt-4 rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/30 p-4">
        <div className="text-xs font-bold text-[#A7F3D0]/40 uppercase tracking-wider">
          Decisão executiva
        </div>
        <div className="text-white font-medium mt-1">
          {apiState === "unavailable"
            ? "API de Engorda indisponível; nenhuma decisão foi calculada."
            : "Aguardando cobertura suficiente de dados para emitir recomendação específica da Engorda."}
        </div>
      </div>
    </div>
  );
}
