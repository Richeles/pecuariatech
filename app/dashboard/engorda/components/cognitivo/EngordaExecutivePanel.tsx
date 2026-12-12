"use client";

type MarketRecord = Record<string, unknown>;

type MarketReference = {
  source?: string;
  source_url?: string;
  refreshed_at?: string;
  status?: string;
  comparability?: string;
  notice?: string;
  cereals?: {
    status?: string;
    endpoint?: string;
    currency?: string;
    unit?: string;
    records?: MarketRecord[];
  };
  beef_carcasses?: {
    status?: string;
    endpoint?: string;
    currency?: string;
    unit?: string;
    records?: MarketRecord[];
    notice?: string;
  };
  regional_connectors?: Array<{
    region: string;
    source: string;
    status: string;
    reason: string;
  }>;
};

type Props = {
  total?: number;
  associationCount?: number;
  nutritionApplications?: number;
  financeEvents?: number;
  sanitaryEvents?: number;
  marketReference?: MarketReference | null;
};

function text(value: unknown, fallback = "—") {
  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : fallback;
}

function statusText(status: string | undefined) {
  switch (status) {
    case "available": return "Disponível";
    case "partial": return "Parcial";
    case "unavailable": return "Indisponível";
    case "credentials_required": return "Credencial necessária";
    case "credentials_or_terms_required": return "Credencial/termos pendentes";
    case "external_reference_only": return "Consulta externa";
    case "monthly_reference_candidate": return "Referência mensal candidata";
    default: return "Pendente";
  }
}

function MarketRows({ records, kind }: { records: MarketRecord[]; kind: "cereal" | "beef" }) {
  if (records.length === 0) {
    return <p className="text-xs text-[#A7F3D0]/45">Nenhum registro retornado nesta atualização.</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[580px] text-left text-xs">
        <thead className="text-[#A7F3D0]/45">
          <tr>
            <th className="pb-2 pr-3 font-semibold">País</th>
            <th className="pb-2 pr-3 font-semibold">Produto/categoria</th>
            <th className="pb-2 pr-3 font-semibold">Preço publicado</th>
            <th className="pb-2 pr-3 font-semibold">Mercado</th>
            <th className="pb-2 font-semibold">Período</th>
          </tr>
        </thead>
        <tbody>
          {records.slice(0, 6).map((record, index) => (
            <tr key={`${text(record.memberStateCode)}-${text(record.productName ?? record.category)}-${text(record.productCode)}-${index}`} className="border-t border-[#34D399]/10">
              <td className="py-2 pr-3 text-white">{text(record.memberStateName ?? record.memberStateCode)}</td>
              <td className="py-2 pr-3 text-[#A7F3D0]/80">
                {kind === "cereal"
                  ? (
                    <>
                      <span>{text(record.productName)}</span>
                      {record.stageName ? (
                        <span className="mt-1 block max-w-[300px] text-[10px] font-normal text-[#A7F3D0]/40">
                          {text(record.stageName)}
                        </span>
                      ) : null}
                    </>
                  )
                  : `${text(record.category)} · ${text(record.productCode)}`}
              </td>
              <td className="py-2 pr-3 font-semibold text-white">
                {text(record.price)} <span className="font-normal text-[#A7F3D0]/45">{text(record.unit)}</span>
              </td>
              <td className="py-2 pr-3 text-[#A7F3D0]/70">{text(record.marketName, "—")}</td>
              <td className="py-2 text-[#A7F3D0]/70">
                {text(record.beginDate)} – {text(record.endDate)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function EngordaExecutivePanel({
  total = 0,
  associationCount = 0,
  nutritionApplications = 0,
  financeEvents = 0,
  sanitaryEvents = 0,
  marketReference,
}: Props) {
  const cereals = marketReference?.cereals;
  const beef = marketReference?.beef_carcasses;

  return (
    <section className="space-y-6">
      <div className="relative overflow-hidden rounded-2xl border border-[#34D399]/20 bg-gradient-to-br from-[#1A3F2A]/90 to-[#0F2A1A] p-6 shadow-xl md:p-8">
        <div className="relative z-10">
          <div className="inline-flex rounded-full border border-emerald-400/20 bg-emerald-500/10 px-4 py-1.5 text-[10px] font-black uppercase tracking-[0.25em] text-emerald-200">
            Governança executiva da Engorda
          </div>
          <h3 className="mt-3 text-2xl font-black text-white">Indicadores, origem dos dados e mercado externo</h3>
          <p className="mt-2 max-w-3xl text-sm text-[#A7F3D0]/60">
            A Engorda mostra apenas informações vinculadas aos lotes do titular. Métricas econômicas ou de risco não são calculadas sem eventos classificados e evidências suficientes.
          </p>
        </div>

        <div className="relative z-10 mt-6 grid grid-cols-2 gap-3 md:grid-cols-5">
          {[
            ["Lotes", total],
            ["Associações", associationCount],
            ["Aplicações nutricionais", nutritionApplications],
            ["Eventos financeiros", financeEvents],
            ["Eventos sanitários", sanitaryEvents],
          ].map(([label, value]) => (
            <div key={String(label)} className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-4">
              <div className="text-[10px] font-black uppercase tracking-wider text-[#A7F3D0]/45">{label}</div>
              <div className="mt-1 text-2xl font-bold text-white">{value}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/50 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h4 className="text-lg font-bold text-white">Referências internacionais de mercado</h4>
            <p className="mt-1 text-xs text-[#A7F3D0]/50">
              Fonte: {marketReference?.source ?? "European Commission — Agri-food Data Portal"}
            </p>
          </div>
          <span className="rounded-full border border-[#34D399]/20 bg-[#34D399]/5 px-3 py-1 text-xs font-semibold text-[#A7F3D0]/80">
            {statusText(marketReference?.status)}
          </span>
        </div>
        <p className="mt-3 text-sm text-[#A7F3D0]/65">
          {marketReference?.notice ?? "Referências externas não representam preços da propriedade e não alimentam o cálculo de margem."}
        </p>

        <div className="mt-5 space-y-5">
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h5 className="font-semibold text-white">Cereais para alimentação</h5>
              <span className="text-xs text-[#A7F3D0]/45">
                {text(cereals?.currency, "EUR")} · {text(cereals?.unit, "TONNES")} · {statusText(cereals?.status)}
              </span>
            </div>
            <MarketRows records={cereals?.records ?? []} kind="cereal" />
          </div>
          <div className="border-t border-[#34D399]/10 pt-5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h5 className="font-semibold text-white">Bovinos — preço de carcaça</h5>
              <span className="text-xs text-[#A7F3D0]/45">
                {text(beef?.currency, "EUR")} · {text(beef?.unit, "€/100Kg")} · {statusText(beef?.status)}
              </span>
            </div>
            <MarketRows records={beef?.records ?? []} kind="beef" />
            <p className="mt-2 text-[11px] text-[#A7F3D0]/40">
              {beef?.notice ?? "Preço de carcaça classificada; não equivale a cotação de boi vivo."}
            </p>
          </div>
        </div>

        <div className="mt-5 border-t border-[#34D399]/10 pt-4">
          <h5 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#A7F3D0]/55">Cobertura regional e conectores</h5>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {(marketReference?.regional_connectors ?? []).map((connector) => (
              <div key={connector.region} className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/40 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-white">{connector.region}</span>
                  <span className="text-[10px] font-semibold text-[#A7F3D0]/60">{statusText(connector.status)}</span>
                </div>
                <p className="mt-1 text-xs text-[#A7F3D0]/70">{connector.source}</p>
                <p className="mt-1 text-[11px] text-[#A7F3D0]/40">{connector.reason}</p>
              </div>
            ))}
          </div>
        </div>

        {marketReference?.source_url ? (
          <a
            href={marketReference.source_url}
            target="_blank"
            rel="noreferrer"
            className="mt-4 inline-flex text-xs font-semibold text-emerald-200 underline underline-offset-4"
          >
            Abrir fonte oficial
          </a>
        ) : null}
      </div>

      <div className="rounded-xl border border-[#34D399]/10 bg-[#0F2A1A]/30 p-4">
        <div className="text-xs font-bold uppercase tracking-wider text-[#A7F3D0]/45">Limites de interpretação</div>
        <p className="mt-2 text-xs leading-relaxed text-[#A7F3D0]/55">
          Referências europeias são exibidas na moeda, unidade, categoria e base de preço da fonte. Não são convertidas em receita, custo de ração, preço brasileiro de arroba ou margem. Margem e risco da Engorda continuam indisponíveis até existirem eventos financeiros classificados e evidências sanitárias/manejo ligados aos mesmos animais e lotes.
        </p>
      </div>
    </section>
  );
}
