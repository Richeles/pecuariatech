"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import DossieLote from "@/app/dashboard/components/DossieLote";
import MeatIntelligencePanel from "@/app/dashboard/components/MeatIntelligencePanel";
import { useEffect, useState } from "react";
import EngordaAnimalAssociationPanel from "./EngordaAnimalAssociationPanel";
import EngordaLotesTable from "./EngordaLotesTable";
import CentroCognitivoEngorda from "./cognitivo/CentroCognitivoEngorda";
import EngordaExecutivePanel from "./cognitivo/EngordaExecutivePanel";

type EngordaLote = {
  id: string;
  lote: string | null;
  eficiencia_conversao?: number | string | null;
  [key: string]: unknown;
};

type EngordaSummary = {
  gmd_medio: number | string | null;
  gmd_cadastrado_medio?: number | string | null;
  peso_inicial_medio: number | string | null;
  peso_final_medio: number | string | null;
  duracao_media: number | string | null;
  total_lotes: number | null;
  ultima_atualizacao: string | null;
};

type EvidenceCount = {
  count?: number;
  status?: string;
};

type EngordaCognitive = {
  gmd_informado?: { value: number | null; source: string; status: string; interpretation: string };
  gmd_medido?: { value_kg_day: number | null; sample_count: number; status: string; method: string };
  evidence?: {
    associations?: EvidenceCount;
    nutrition?: {
      applications_overlapping_associations?: number;
      linked_items?: number;
      items_with_unit_cost?: number;
      items_with_complete_composition?: number;
      status?: string;
    };
    finance?: { lot_linked_events?: number; distinct_event_types?: string[]; margin_status?: string };
    health?: { sanitary_events?: number; animal_treatments?: number; status?: string; risk_status?: string };
    telemetry?: { linked_readings?: number; linked_weight_readings?: number; status?: string; used_for_gmd?: boolean };
  };
};

type MarketRecord = Record<string, unknown>;

type MarketReference = {
  status?: string;
  source?: string;
  source_url?: string;
  refreshed_at?: string;
  comparability?: string;
  notice?: string;
  cereals?: { status?: string; currency?: string; unit?: string; records?: MarketRecord[] };
  beef_carcasses?: { status?: string; currency?: string; unit?: string; records?: MarketRecord[]; notice?: string };
  regional_connectors?: Array<{ region: string; source: string; status: string; reason: string }>;
};

function asNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export default function EngordaClient() {
  const { lang } = useParams<{ lang?: string }>();
  const [meatDisponivel, setMeatDisponivel] = useState(false);
  const [meatAberto, setMeatAberto] = useState(false);
  const [lotes, setLotes] = useState<EngordaLote[]>([]);
  const [summary, setSummary] = useState<EngordaSummary | null>(null);
  const [cognitive, setCognitive] = useState<EngordaCognitive | null>(null);
  const [marketReference, setMarketReference] = useState<MarketReference | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setLoadError("");
      try {
        const response = await fetch("/api/engorda", {
          cache: "no-store",
          credentials: "include",
          headers: { Accept: "application/json" },
        });
        const payload = await response.json().catch(() => null);

        if (!response.ok || !payload?.ok) {
          throw new Error(
            payload?.error ?? payload?.reason ?? "Não foi possível consultar a Engorda."
          );
        }

        if (!active) return;
        setMeatDisponivel(payload.meat_intelligence_disponivel === true);
        setLotes(Array.isArray(payload.rows) ? payload.rows : []);
        setSummary(payload.summary && typeof payload.summary === "object" ? payload.summary : null);
        setCognitive(payload.cognitive && typeof payload.cognitive === "object" ? payload.cognitive : null);
        setMarketReference(
          payload.market_reference && typeof payload.market_reference === "object"
            ? payload.market_reference
            : null
        );
      } catch (error) {
        if (!active) return;
        setLoadError(error instanceof Error ? error.message : "Falha ao carregar Engorda.");
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center bg-[#0F2A1A]">
        <div className="animate-pulse text-[#A7F3D0]/60">Carregando dados da engorda...</div>
      </div>
    );
  }

  const gmdInformado = asNumber(
    cognitive?.gmd_informado?.value ?? summary?.gmd_cadastrado_medio ?? summary?.gmd_medio
  );
  const gmdMedido = asNumber(cognitive?.gmd_medido?.value_kg_day);
  const gmdMedidoAmostras = cognitive?.gmd_medido?.sample_count ?? 0;
  const conversoesValidas = lotes
    .map((lote) => asNumber(lote.eficiencia_conversao))
    .filter((value): value is number => value !== null && value > 0);
  const conversaoInformada = conversoesValidas.length
    ? conversoesValidas.reduce((sum, value) => sum + value, 0) / conversoesValidas.length
    : null;

  const evidence = cognitive?.evidence;

  if (meatDisponivel && meatAberto) {
    const es = lang === "es";
    const t = es ? {
      volver: "Volver al engorde",
      origen: "Origen y trazabilidad",
      dossie: "Dossier del lote",
      datos: "Datos necesarios",
      descripcion: "Sigue el origen registrado de los animales y su paso por los lotes de engorde.",
      rebanho: "Abrir ganado",
      passos: [
        "Registra los animales con su arete en Ganado.",
        "Registra el lote y vincula los animales en Engorde. Informa el origen cuando esté documentado.",
        "El peso y rendimiento de canal requieren mediciones del frigorífico. El margen requiere costos y ventas registrados.",
      ],
    } : {
      volver: "Voltar à Engorda",
      origen: "Origem e rastreabilidade",
      dossie: "Dossiê do lote",
      datos: "Dados necessários",
      descripcion: "Acompanhe a origem registrada dos animais e sua passagem pelos lotes de engorda.",
      rebanho: "Abrir Rebanho",
      passos: [
        "Cadastre os animais com brinco no Rebanho.",
        "Cadastre o lote e vincule os animais na Engorda. Informe a origem quando houver registro.",
        "Peso e rendimento de carcaça exigem medições do frigorífico. A margem exige custos e vendas comprovados.",
      ],
    };

    return (
      <div id="meat-intelligence" className="mx-auto grid max-w-7xl gap-5 p-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className="self-start rounded-2xl border border-emerald-800 bg-[#173828] p-4 lg:sticky lg:top-5">
          <button autoFocus type="button" onClick={() => setMeatAberto(false)}
            className="rounded-lg px-3 py-2 text-sm font-bold text-emerald-200 hover:bg-emerald-900">
            {t.volver}
          </button>
          <nav aria-label="Meat Intelligence" className="mt-3 grid gap-1 text-sm font-semibold text-emerald-100">
            <a href="#meat-origem" className="rounded-lg px-3 py-2 hover:bg-emerald-900">{t.origen}</a>
            <a href="#meat-dossie" className="rounded-lg px-3 py-2 hover:bg-emerald-900">{t.dossie}</a>
            <a href="#meat-dados" className="rounded-lg px-3 py-2 hover:bg-emerald-900">{t.datos}</a>
          </nav>
        </aside>
        <div className="min-w-0 space-y-5">
          <header className="rounded-2xl border border-emerald-800 bg-[#173828] p-6">
            <h1 className="text-3xl font-black text-white">Meat Intelligence</h1>
            <p className="mt-2 text-emerald-100/80">{t.descripcion}</p>
          </header>
          <div id="meat-origem" className="scroll-mt-20">
            <MeatIntelligencePanel lang={es ? "es" : "pt"} expandido />
          </div>
          <DossieLote lang={es ? "es" : "pt"} lotes={lotes} />
          <section id="meat-dados" className="scroll-mt-20 space-y-4 rounded-2xl border border-emerald-800 bg-[#173828] p-6">
            <h2 className="text-xl font-bold text-white">{t.datos}</h2>
            <ol className="list-decimal space-y-2 pl-5 text-sm text-emerald-100">
              {t.passos.map(passo => <li key={passo}>{passo}</li>)}
            </ol>
            <div className="flex flex-wrap gap-4 text-sm font-bold text-emerald-200">
              <Link href={es ? "/es/dashboard/rebanho" : "/pt/dashboard/rebanho"} className="underline">{t.rebanho}</Link>
            </div>
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0F2A1A] via-[#1A3F2A] to-[#0F2A1A] p-4 md:p-8">
      <div className="mx-auto max-w-7xl space-y-8">
        <header className="relative overflow-hidden rounded-3xl border border-[#34D399]/20 bg-gradient-to-br from-[#1A3F2A]/90 to-[#0F2A1A] p-6 shadow-2xl shadow-[#34D399]/5 md:p-10">
          <div className="absolute right-0 top-0 h-64 w-64 rounded-full bg-[#34D399]/10 blur-3xl" />
          <div className="absolute bottom-0 left-0 h-48 w-48 rounded-full bg-[#10B981]/10 blur-3xl" />
          <div className="relative z-10 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <div className="inline-flex rounded-full border border-emerald-400/20 bg-emerald-500/10 px-4 py-1.5 text-xs font-black tracking-[0.25em] text-emerald-200">
                🧬 ULTRA BIOLOGICAL COGNITIVE RUNTIME
              </div>
              <h1 className="mt-4 text-3xl font-black tracking-tight text-white md:text-5xl">
                Central PecuariaTech – Engorda
              </h1>
              <p className="mt-2 max-w-3xl text-[#A7F3D0]/70">
                Indicadores rastreáveis a lotes, associações históricas e evidências registradas.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/dashboard/engorda/novo"
                className="flex items-center gap-2 rounded-xl bg-[#34D399] px-4 py-2 font-bold text-[#0F2A1A] shadow-lg shadow-[#34D399]/30 transition hover:bg-[#10B981]"
              >
                ➕ Novo Lote
              </Link>
              <Link
                href="/dashboard/engorda/nutricao"
                className="flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-2 font-bold text-emerald-100 transition hover:bg-emerald-500/20"
              >
                🌾 Nutrição + NURA
              </Link>
              {meatDisponivel && (
                <button
                  type="button"
                  className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-2 font-bold text-emerald-100 transition hover:bg-emerald-500/20"
                  onClick={() => setMeatAberto(true)}
                >
                  Meat Intelligence
                </button>
              )}
            </div>
          </div>
        </header>

        {loadError ? (
          <div className="rounded-xl border border-red-400/20 bg-red-400/5 p-4 text-sm text-red-200">
            {loadError}
          </div>
        ) : null}

        <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 p-5">
            <div className="text-xs uppercase tracking-wider text-[#A7F3D0]/50">Lotes cadastrados</div>
            <div className="mt-1 text-3xl font-bold text-white">{lotes.length}</div>
            <div className="mt-1 text-xs text-[#A7F3D0]/40">Fonte: public.engorda · titular autenticado</div>
          </div>
          <div className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 p-5">
            <div className="text-xs uppercase tracking-wider text-[#A7F3D0]/50">GMD informado (média cadastrada)</div>
            <div className="mt-1 text-3xl font-bold text-white">
              {gmdInformado === null ? "—" : `${gmdInformado.toFixed(3)} kg/dia`}
            </div>
            <div className="mt-1 text-xs text-[#A7F3D0]/40">Fonte: vw_engorda · valores gravados nos lotes</div>
          </div>
          <div className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 p-5">
            <div className="text-xs uppercase tracking-wider text-[#A7F3D0]/50">GMD medido por animal</div>
            <div className="mt-1 text-3xl font-bold text-white">
              {gmdMedido === null ? "—" : `${gmdMedido.toFixed(3)} kg/dia`}
            </div>
            <div className="mt-1 text-xs text-[#A7F3D0]/40">
              {gmdMedidoAmostras} associação(ões) com duas pesagens válidas
            </div>
          </div>
        </section>

        <CentroCognitivoEngorda
          gmdInformado={gmdInformado}
          gmdMedido={gmdMedido}
          gmdMedidoAmostras={gmdMedidoAmostras}
          conversaoInformada={conversaoInformada}
          evidence={evidence}
          decisao={
            gmdMedido === null
              ? "GMD medido indisponível: ainda não há associações históricas com peso de entrada, peso de saída e datas válidas."
              : "GMD medido calculado exclusivamente a partir das pesagens individuais associadas ao período de Engorda."
          }
        />

        <EngordaExecutivePanel
          total={lotes.length}
          associationCount={evidence?.associations?.count ?? 0}
          nutritionApplications={evidence?.nutrition?.applications_overlapping_associations ?? 0}
          financeEvents={evidence?.finance?.lot_linked_events ?? 0}
          sanitaryEvents={
            (evidence?.health?.sanitary_events ?? 0) +
            (evidence?.health?.animal_treatments ?? 0)
          }
          marketReference={marketReference}
        />

        <EngordaAnimalAssociationPanel />
        <EngordaLotesTable lotes={lotes} />
      </div>
    </div>
  );
}
