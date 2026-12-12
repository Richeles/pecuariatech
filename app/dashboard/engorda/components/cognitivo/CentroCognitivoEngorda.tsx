"use client";

type Props = {
  diagnostico?: {
    gmd?: number | null;
    conversao?: number | null;
    eficiencia?: number | null;
    risco?: string | null;
    temperatura?: number | null;
    consumo?: number | null;
  };
  advisory?: string[];
  decisao?: string;
};

function metric(value: number | null | undefined, digits = 2, suffix = "") {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? `${value.toFixed(digits)}${suffix}`
    : "—";
}

export default function CentroCognitivoEngorda({
  diagnostico,
  advisory = [],
  decisao,
}: Props) {
  const gmd =
    typeof diagnostico?.gmd === "number" && Number.isFinite(diagnostico.gmd) && diagnostico.gmd > 0
      ? diagnostico.gmd
      : null;
  const conversao =
    typeof diagnostico?.conversao === "number" &&
    Number.isFinite(diagnostico.conversao) &&
    diagnostico.conversao > 0
      ? diagnostico.conversao
      : null;
  const eficiencia =
    typeof diagnostico?.eficiencia === "number" &&
    Number.isFinite(diagnostico.eficiencia) &&
    diagnostico.eficiencia >= 0
      ? diagnostico.eficiencia
      : null;
  const risco = diagnostico?.risco?.trim() || "INDISPONÍVEL";
  const riscoClass =
    risco === "BAIXO"
      ? "text-green-400"
      : risco === "MODERADO"
        ? "text-yellow-400"
        : "text-[#A7F3D0]/60";

  return (
    <div className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 backdrop-blur-sm p-6 shadow-xl">
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div>
          <div className="inline-flex rounded-full border border-[#34D399]/20 bg-[#34D399]/10 px-4 py-1.5 text-xs font-black tracking-[0.25em] text-[#34D399]">
            ENGORDA COGNITIVE ENGINE
          </div>
          <h2 className="mt-3 text-2xl font-bold text-white">
            Governança Cognitiva da Engorda
          </h2>
          <p className="mt-1 max-w-3xl text-sm text-[#A7F3D0]/60">
            Painel de acompanhamento da Engorda. Cada indicador depende de uma fonte
            operacional validada; ausência de leitura é apresentada como indisponibilidade,
            nunca como zero medido.
          </p>
        </div>
        <span className="inline-flex w-fit rounded-full border border-amber-300/20 bg-amber-300/5 px-4 py-1.5 text-xs font-bold text-amber-100">
          DADOS PARCIAIS
        </span>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-4 text-center">
          <div className="text-xs uppercase tracking-wider text-[#A7F3D0]/50">GMD consolidado</div>
          <div className="mt-1 text-3xl font-bold text-white">{metric(gmd, 3, " kg/dia")}</div>
          <div className="mt-1 text-[10px] text-[#A7F3D0]/40">Fonte: vw_engorda · resumo dos lotes</div>
        </div>
        <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-4 text-center">
          <div className="text-xs uppercase tracking-wider text-[#A7F3D0]/50">Conversão</div>
          <div className="mt-1 text-3xl font-bold text-white">{metric(conversao, 2, " kg/kg")}</div>
          <div className="mt-1 text-[10px] text-[#A7F3D0]/40">Fonte: lotes com dado informado</div>
        </div>
        <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-4 text-center">
          <div className="text-xs uppercase tracking-wider text-[#A7F3D0]/50">Eficiência</div>
          <div className="mt-1 text-3xl font-bold text-white">{metric(eficiencia, 1, "%")}</div>
          <div className="mt-1 text-[10px] text-[#A7F3D0]/40">Fonte específica pendente</div>
        </div>
        <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-4 text-center">
          <div className="text-xs uppercase tracking-wider text-[#A7F3D0]/50">Risco Engorda</div>
          <div className={`mt-1 text-2xl font-bold ${riscoClass}`}>{risco}</div>
          <div className="mt-1 text-[10px] text-[#A7F3D0]/40">Exige fontes específicas</div>
        </div>
      </div>

      <div className="mt-6 rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/40 p-4">
        <div className="mb-2 text-xs font-bold uppercase tracking-wider text-[#A7F3D0]/55">
          Eixos funcionais do módulo
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            "GMD",
            "COCHO",
            "CONFORTO TÉRMICO",
            "NUTRIÇÃO",
            "LOTE",
            "PESO EVOLUTIVO",
            "ESG",
            "COMPLIANCE",
          ].map((engine) => (
            <span
              key={engine}
              className="rounded-full border border-[#34D399]/20 bg-[#0F2A1A]/60 px-3 py-1.5 text-xs font-bold text-[#34D399]"
            >
              {engine}
            </span>
          ))}
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-[#A7F3D0]/45">
          Os eixos identificam as áreas funcionais previstas. Não significam, por si só,
          que exista uma API independente conectada ou executando cada análise.
        </p>
      </div>

      {advisory.length > 0 ? (
        <div className="mt-4 space-y-2">
          {advisory.map((item, idx) => (
            <div key={idx} className="rounded-xl border border-yellow-500/20 bg-yellow-500/5 p-3 text-sm text-yellow-400">
              {item}
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-4 rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/30 p-3 text-xs text-[#A7F3D0]/55">
          Sem alertas cognitivos consolidados nesta leitura. Os dados de consumo, cocho e conforto térmico ainda precisam de fontes válidas.
        </div>
      )}

      <div className="mt-4 rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/30 p-4">
        <div className="text-xs font-bold uppercase tracking-wider text-[#A7F3D0]/45">
          Decisão executiva
        </div>
        <div className="mt-1 font-medium text-white">
          {decisao || "Aguardando dados operacionais suficientes para emitir recomendação."}
        </div>
      </div>
    </div>
  );
}
