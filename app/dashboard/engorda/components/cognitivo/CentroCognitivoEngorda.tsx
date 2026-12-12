"use client";

type Evidence = {
  associations?: { count?: number; status?: string };
  nutrition?: {
    applications_overlapping_associations?: number;
    linked_items?: number;
    items_with_unit_cost?: number;
    items_with_complete_composition?: number;
    status?: string;
  };
  finance?: { lot_linked_events?: number; margin_status?: string };
  health?: {
    sanitary_events?: number;
    animal_treatments?: number;
    status?: string;
    risk_status?: string;
  };
  telemetry?: {
    linked_readings?: number;
    linked_weight_readings?: number;
    status?: string;
    used_for_gmd?: boolean;
  };
};

type Props = {
  gmdInformado: number | null;
  gmdMedido: number | null;
  gmdMedidoAmostras: number;
  conversaoInformada: number | null;
  evidence?: Evidence;
  decisao?: string;
};

function metric(value: number | null, digits = 2, suffix = "") {
  return typeof value === "number" && Number.isFinite(value)
    ? `${value.toFixed(digits)}${suffix}`
    : "—";
}

function evidenceLabel(status: string | undefined) {
  switch (status) {
    case "available": return "Com registros vinculados";
    case "unavailable": return "Fonte indisponível";
    case "pending_valid_weights": return "Aguardando pesagens completas";
    case "pending_association_or_application": return "Aguardando vínculo e aplicação";
    case "pending_association": return "Aguardando associação histórica";
    case "pending": return "Sem associações registradas";
    default: return "Evidência ainda não disponível";
  }
}

export default function CentroCognitivoEngorda({
  gmdInformado,
  gmdMedido,
  gmdMedidoAmostras,
  conversaoInformada,
  evidence,
  decisao,
}: Props) {
  const nutrition = evidence?.nutrition;
  const finance = evidence?.finance;
  const health = evidence?.health;
  const telemetry = evidence?.telemetry;

  return (
    <section className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 p-6 shadow-xl backdrop-blur-sm">
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div>
          <div className="inline-flex rounded-full border border-[#34D399]/20 bg-[#34D399]/10 px-4 py-1.5 text-xs font-black tracking-[0.25em] text-[#34D399]">
            ENGORDA COGNITIVE ENGINE
          </div>
          <h2 className="mt-3 text-2xl font-bold text-white">Indicadores biológicos e trilha de evidências</h2>
          <p className="mt-1 max-w-3xl text-sm text-[#A7F3D0]/60">
            Cada indicador identifica sua origem. Valores informados são separados dos cálculos derivados de pesagens individuais e associações históricas.
          </p>
        </div>
        <span className="inline-flex w-fit rounded-full border border-amber-300/20 bg-amber-300/5 px-4 py-1.5 text-xs font-bold text-amber-100">
          SEM IMPUTAÇÃO DE DADOS
        </span>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-4">
          <div className="text-xs uppercase tracking-wider text-[#A7F3D0]/50">GMD informado</div>
          <div className="mt-1 text-3xl font-bold text-white">{metric(gmdInformado, 3, " kg/dia")}</div>
          <div className="mt-1 text-[10px] text-[#A7F3D0]/40">Média dos campos gravados em public.engorda.gmd</div>
        </div>
        <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-4">
          <div className="text-xs uppercase tracking-wider text-[#A7F3D0]/50">GMD medido por pesagens</div>
          <div className="mt-1 text-3xl font-bold text-white">{metric(gmdMedido, 3, " kg/dia")}</div>
          <div className="mt-1 text-[10px] text-[#A7F3D0]/40">{gmdMedidoAmostras} amostra(s) individual(is) válida(s)</div>
        </div>
        <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-4">
          <div className="text-xs uppercase tracking-wider text-[#A7F3D0]/50">Conversão informada</div>
          <div className="mt-1 text-3xl font-bold text-white">{metric(conversaoInformada, 2)}</div>
          <div className="mt-1 text-[10px] text-[#A7F3D0]/40">Média dos valores cadastrados nos lotes</div>
        </div>
        <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-4">
          <div className="text-xs uppercase tracking-wider text-[#A7F3D0]/50">Risco Engorda</div>
          <div className="mt-1 text-2xl font-bold text-[#A7F3D0]/60">NÃO CALCULADO</div>
          <div className="mt-1 text-[10px] text-[#A7F3D0]/40">Sem índice inferido ou risco presumido</div>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/40 p-4">
          <div className="text-xs font-bold uppercase tracking-wider text-[#A7F3D0]/55">Associações históricas</div>
          <div className="mt-2 text-2xl font-bold text-white">{evidence?.associations?.count ?? 0}</div>
          <p className="mt-1 text-xs text-[#A7F3D0]/45">{evidenceLabel(evidence?.associations?.status)}</p>
        </div>
        <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/40 p-4">
          <div className="text-xs font-bold uppercase tracking-wider text-[#A7F3D0]/55">Nutrição vinculada</div>
          <div className="mt-2 text-2xl font-bold text-white">{nutrition?.applications_overlapping_associations ?? 0}</div>
          <p className="mt-1 text-xs text-[#A7F3D0]/45">{evidenceLabel(nutrition?.status)}</p>
          <p className="mt-1 text-[10px] text-[#A7F3D0]/35">
            Itens com custo: {nutrition?.items_with_unit_cost ?? 0} · composição completa: {nutrition?.items_with_complete_composition ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/40 p-4">
          <div className="text-xs font-bold uppercase tracking-wider text-[#A7F3D0]/55">Eventos financeiros do lote</div>
          <div className="mt-2 text-2xl font-bold text-white">{finance?.lot_linked_events ?? 0}</div>
          <p className="mt-1 text-xs text-[#A7F3D0]/45">Margem: não calculada · custos e receitas ainda sem classificação validada</p>
        </div>
        <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/40 p-4">
          <div className="text-xs font-bold uppercase tracking-wider text-[#A7F3D0]/55">Sanidade e telemetria</div>
          <div className="mt-2 text-2xl font-bold text-white">
            {(health?.sanitary_events ?? 0) + (health?.animal_treatments ?? 0)}
          </div>
          <p className="mt-1 text-xs text-[#A7F3D0]/45">Eventos sanitários/tratamentos vinculados</p>
          <p className="mt-1 text-[10px] text-[#A7F3D0]/35">
            Telemetria vinculada: {telemetry?.linked_readings ?? 0} · pesagens: {telemetry?.linked_weight_readings ?? 0}
          </p>
        </div>
      </div>

      <div className="mt-6 rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/30 p-4">
        <div className="text-xs font-bold uppercase tracking-wider text-[#A7F3D0]/45">Decisão executiva</div>
        <p className="mt-2 text-sm font-medium text-white">
          {decisao || "Aguardando evidências operacionais suficientes para emitir uma leitura específica de Engorda."}
        </p>
        <p className="mt-2 text-xs leading-relaxed text-[#A7F3D0]/45">
          Leituras de sensores sem associação histórica não são atribuídas a lotes. Margem, risco, eficiência e projeções permanecem indisponíveis até existirem vínculos e evidências verificáveis.
        </p>
      </div>
    </section>
  );
}
