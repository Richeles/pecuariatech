"use client";

type Props = {
  totalLotes: number;
  margemPercentual: number | null;
  risco: string;
  pi: number | null;
  compliance: number | null;
  esg: number | null;
};

function numericLabel(value: number | null, digits = 1, suffix = ""): string {
  return value === null
    ? "INDISPONÍVEL"
    : `${value.toLocaleString("pt-BR", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      })}${suffix}`;
}

function riskColor(risk: string): string {
  if (risk === "BAIXO") return "text-green-400";
  if (risk === "MODERADO") return "text-yellow-400";
  if (risk === "ALTO" || risk === "CRÍTICO" || risk === "CRITICO") return "text-red-400";
  return "text-[#A7F3D0]/60";
}

export default function EngordaExecutivePanel({
  totalLotes,
  margemPercentual,
  risco,
  pi,
  compliance,
  esg,
}: Props) {
  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-2xl border border-[#34D399]/20 bg-gradient-to-br from-[#1A3F2A]/90 to-[#0F2A1A] p-6 md:p-8 shadow-xl">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.04),transparent_35%)]" />
        <div className="relative z-10 grid gap-6 md:grid-cols-[1.2fr_0.8fr]">
          <div className="space-y-4">
            <div className="inline-flex rounded-full border border-emerald-400/20 bg-emerald-500/10 px-4 py-1.5 text-[10px] font-black uppercase tracking-[0.25em] text-emerald-200">
              Governança executiva • indicadores do Dashboard
            </div>
            <h3 className="text-2xl font-black text-white">Governança Cognitiva da Engorda</h3>
            <p className="text-[#A7F3D0]/60 text-sm max-w-2xl">
              Os indicadores globais abaixo vêm do mesmo Dashboard DTO usado nos
              demais módulos. Eles não representam um risco isolado da Engorda.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-4 text-center">
              <div className="text-[10px] font-black uppercase tracking-[0.2em] text-[#A7F3D0]/50">Score π global</div>
              <div className="text-2xl font-bold text-white">{numericLabel(pi)}</div>
            </div>
            <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-4 text-center">
              <div className="text-[10px] font-black uppercase tracking-[0.2em] text-[#A7F3D0]/50">Risco estrutural</div>
              <div className={`text-xl font-bold ${riskColor(risco)}`}>{risco}</div>
            </div>
            <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-4 text-center">
              <div className="text-[10px] font-black uppercase tracking-[0.2em] text-[#A7F3D0]/50">Compliance global</div>
              <div className="text-2xl font-bold text-white">{numericLabel(compliance, 1, "%")}</div>
            </div>
            <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-4 text-center">
              <div className="text-[10px] font-black uppercase tracking-[0.2em] text-[#A7F3D0]/50">ESG global</div>
              <div className="text-2xl font-bold text-white">{numericLabel(esg, 1, "/100")}</div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 backdrop-blur-sm p-5">
          <div className="text-xs text-[#A7F3D0]/50 uppercase tracking-wider">Lotes monitorados</div>
          <div className="text-3xl font-bold text-white">{totalLotes}</div>
          <div className="text-xs text-[#A7F3D0]/40 mt-1">Registros da API autenticada de Engorda</div>
        </div>
        <div className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 backdrop-blur-sm p-5">
          <div className="text-xs text-[#A7F3D0]/50 uppercase tracking-wider">Margem global</div>
          <div className="text-3xl font-bold text-white">{numericLabel(margemPercentual, 1, "%")}</div>
          <div className="text-xs text-[#A7F3D0]/40 mt-1">Percentual calculado pelo Dashboard; não é margem por lote.</div>
        </div>
        <div className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 backdrop-blur-sm p-5">
          <div className="text-xs text-[#A7F3D0]/50 uppercase tracking-wider">Integridade da leitura</div>
          <div className="text-lg font-bold text-white">{risco}</div>
          <div className="text-xs text-[#A7F3D0]/40 mt-1">Mesmo risco estrutural exibido nos demais cartões.</div>
        </div>
      </div>

      <div className="rounded-2xl border border-[#34D399]/10 bg-[#0F2A1A]/35 p-5">
        <div className="text-xs font-black uppercase tracking-wider text-[#A7F3D0]/50">
          Alertas e cenários
        </div>
        <p className="mt-2 text-sm text-[#A7F3D0]/70">
          Nenhum alerta ou cenário específico da Engorda será apresentado como calculado
          enquanto não houver fonte e regra homologadas para essa decisão.
        </p>
      </div>
    </div>
  );
}
