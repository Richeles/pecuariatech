"use client";

type Props = {
  total?: number | null;
  margem?: number | null;
  risco?: string | null;
  pi?: number | null;
  compliance?: number | null;
  esg?: string | null;
  alertas?: string[];
};

function metric(value: number | null | undefined, digits = 0) {
  return typeof value === "number" && Number.isFinite(value)
    ? value.toFixed(digits)
    : "—";
}

export default function EngordaExecutivePanel({
  total = null,
  margem = null,
  risco = null,
  pi = null,
  compliance = null,
  esg = null,
  alertas = [],
}: Props) {
  const riscoLabel = risco?.trim() || "INDISPONÍVEL";
  const riscoClass =
    riscoLabel === "BAIXO"
      ? "text-green-400"
      : riscoLabel === "MODERADO"
        ? "text-yellow-400"
        : "text-[#A7F3D0]/60";

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-2xl border border-[#34D399]/20 bg-gradient-to-br from-[#1A3F2A]/90 to-[#0F2A1A] p-6 shadow-xl md:p-8">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.04),transparent_35%)]" />
        <div className="relative z-10 grid gap-6 md:grid-cols-[1.2fr_0.8fr]">
          <div className="space-y-4">
            <div className="inline-flex rounded-full border border-emerald-400/20 bg-emerald-500/10 px-4 py-1.5 text-[10px] font-black uppercase tracking-[0.25em] text-emerald-200">
              Governança executiva da Engorda
            </div>
            <h3 className="text-2xl font-black text-white">Indicadores e evidências</h3>
            <p className="max-w-2xl text-sm text-[#A7F3D0]/60">
              Este painel só apresenta pontuações, risco, compliance e ESG quando
              a Engorda possuir fontes próprias e validadas. Dados gerais da fazenda
              não são reaproveitados como se fossem indicadores específicos da Engorda.
            </p>
            <div className="flex flex-wrap gap-2">
              {["π", "GMD", "NUTRIÇÃO", "RISCO", "RASTREABILIDADE", "ESG", "SANIDADE"].map((item) => (
                <span key={item} className="rounded-full border border-[#34D399]/10 bg-[#34D399]/5 px-3 py-1 text-[10px] font-bold text-[#A7F3D0]/70">
                  {item}
                </span>
              ))}
            </div>
            <p className="text-[11px] leading-relaxed text-[#A7F3D0]/40">
              Os rótulos indicam domínios funcionais do produto; não comprovam APIs independentes ativas.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-4 text-center">
              <div className="text-[10px] font-black uppercase tracking-[0.2em] text-[#A7F3D0]/50">Score π</div>
              <div className="text-3xl font-bold text-white">{metric(pi, 1)}</div>
              <div className="mt-1 text-[10px] text-[#A7F3D0]/40">Fonte específica Engorda</div>
            </div>
            <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-4 text-center">
              <div className="text-[10px] font-black uppercase tracking-[0.2em] text-[#A7F3D0]/50">Risco</div>
              <div className={`text-lg font-bold ${riscoClass}`}>{riscoLabel}</div>
            </div>
            <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-4 text-center">
              <div className="text-[10px] font-black uppercase tracking-[0.2em] text-[#A7F3D0]/50">Compliance</div>
              <div className="text-3xl font-bold text-white">{compliance == null ? "—" : `${metric(compliance, 1)}%`}</div>
            </div>
            <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-4 text-center">
              <div className="text-[10px] font-black uppercase tracking-[0.2em] text-[#A7F3D0]/50">ESG</div>
              <div className="text-2xl font-bold text-[#A7F3D0]/60">{esg?.trim() || "PENDENTE"}</div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 p-5 backdrop-blur-sm">
          <div className="text-xs uppercase tracking-wider text-[#A7F3D0]/50">Lotes cadastrados</div>
          <div className="text-3xl font-bold text-white">{total == null ? "—" : total}</div>
          <div className="mt-1 text-xs text-[#A7F3D0]/40">Fonte: registros de Engorda</div>
        </div>
        <div className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 p-5 backdrop-blur-sm">
          <div className="text-xs uppercase tracking-wider text-[#A7F3D0]/50">Margem da Engorda</div>
          <div className="text-3xl font-bold text-white">{margem == null ? "—" : `R$ ${metric(margem, 2)}`}</div>
          <div className="mt-1 text-xs text-[#A7F3D0]/40">Aguardando custos e receitas do módulo</div>
        </div>
        <div className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 p-5 backdrop-blur-sm">
          <div className="text-xs uppercase tracking-wider text-[#A7F3D0]/50">Governança ESG</div>
          <div className="text-2xl font-bold text-[#A7F3D0]/60">{esg?.trim() || "PENDENTE"}</div>
          <div className="mt-1 text-xs text-[#A7F3D0]/40">Exige evidências de origem e conformidade</div>
        </div>
      </div>

      {alertas.length > 0 ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {alertas.map((alerta, idx) => (
            <div key={idx} className="rounded-xl border border-yellow-500/20 bg-yellow-500/5 p-3 text-sm text-yellow-400">
              {alerta}
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/30 p-3 text-xs text-[#A7F3D0]/55">
          Nenhum alerta econômico ou operacional foi calculado nesta leitura. Não há alertas demonstrativos.
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 p-5">
          <div className="text-xs uppercase tracking-wider text-[#A7F3D0]/50">Cenário ótimo</div>
          <div className="text-lg font-bold text-white">Maior margem</div>
          <p className="mt-2 text-sm text-[#A7F3D0]/60">Cenário de referência; ainda não calculado para esta fazenda.</p>
        </div>
        <div className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 p-5">
          <div className="text-xs uppercase tracking-wider text-[#A7F3D0]/50">Cenário seguro</div>
          <div className="text-lg font-bold text-white">Menor risco</div>
          <p className="mt-2 text-sm text-[#A7F3D0]/60">Exige dados de sanidade, manejo e conforto térmico.</p>
        </div>
        <div className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 p-5">
          <div className="text-xs uppercase tracking-wider text-[#A7F3D0]/50">Cenário rápido</div>
          <div className="text-lg font-bold text-white">Maior giro</div>
          <p className="mt-2 text-sm text-[#A7F3D0]/60">Exige ciclo, peso, custos e preço de comercialização validados.</p>
        </div>
      </div>
    </div>
  );
}
