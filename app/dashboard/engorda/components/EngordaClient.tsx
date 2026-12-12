"use client";

import { useDashboard } from "../../DashboardContext";
import CentroCognitivoEngorda from "./cognitivo/CentroCognitivoEngorda";
import EngordaExecutivePanel from "./cognitivo/EngordaExecutivePanel";
import EngordaLotesTable from "./EngordaLotesTable";
import EngordaAnimalAssociationPanel from "./EngordaAnimalAssociationPanel";
import Link from "next/link";
import { useState, useEffect } from "react";

type EngordaSummary = {
  gmd_medio: number | string | null;
  peso_inicial_medio: number | string | null;
  peso_final_medio: number | string | null;
  duracao_media: number | string | null;
  total_lotes: number | null;
  ultima_atualizacao: string | null;
};

export default function EngordaClient() {
  const { data, loading } = useDashboard();
  const [lotes, setLotes] = useState([]);
  const [summary, setSummary] = useState<EngordaSummary | null>(null);
  const [loadingLotes, setLoadingLotes] = useState(true);

  useEffect(() => {
    async function carregarLotes() {
      try {
        const res = await fetch("/api/engorda", {
          cache: "no-store",
          credentials: "include",
        });
        if (res.ok) {
          const json = await res.json();
          setLotes(json?.rows || json?.data || []);
          setSummary(
            json?.summary && typeof json.summary === "object"
              ? json.summary as EngordaSummary
              : null
          );
        }
      } catch (error) {
        console.error("Erro ao carregar lotes:", error);
      }
      setLoadingLotes(false);
    }
    carregarLotes();
  }, []);

  if (loading || loadingLotes) {
    return (
      <div className="flex items-center justify-center min-h-[60vh] bg-[#0F2A1A]">
        <div className="animate-pulse text-[#A7F3D0]/60">Carregando dados da engorda...</div>
      </div>
    );
  }

  // Indicador da Engorda: resumo agregado da view canônica por titular.
  const gmdValue = Number(summary?.gmd_medio);
  const gmd =
    summary?.gmd_medio !== null &&
    summary?.gmd_medio !== undefined &&
    summary?.gmd_medio !== "" &&
    Number.isFinite(gmdValue) &&
    gmdValue > 0
      ? gmdValue
      : null;
  const scorePi =
    typeof data?.score_pi === "number" && Number.isFinite(data.score_pi)
      ? data.score_pi
      : null;
  const capitalScore =
    typeof data?.capital_score === "number" && Number.isFinite(data.capital_score)
      ? data.capital_score
      : null;
  const risco = data?.risco_estrutural?.trim()
    ? data.risco_estrutural.toUpperCase()
    : "INDISPONÍVEL";
  const corRisco =
    risco === "BAIXO"
      ? "text-green-400"
      : risco === "MODERADO"
        ? "text-yellow-400"
        : "text-[#A7F3D0]/60";
  const descricaoRisco =
    risco === "BAIXO"
      ? "Risco estrutural controlado"
      : risco === "MODERADO"
        ? "Risco estrutural moderado"
        : "Fonte de risco estrutural indisponível";

  const conversoesValidas = lotes
    .map((lote) => Number(lote?.eficiencia_conversao))
    .filter((value) => Number.isFinite(value) && value > 0);
  const conversaoMedia = conversoesValidas.length
    ? conversoesValidas.reduce((sum, value) => sum + value, 0) / conversoesValidas.length
    : null;

  const interpretacaoGMD =
    gmd === null
      ? "AGUARDANDO DADOS"
      : gmd > 1.2
        ? "DESEMPENHO SUPERIOR"
        : gmd > 0.8
          ? "DESEMPENHO MODERADO"
          : "ATENÇÃO";
  const corGMD =
    gmd === null
      ? "text-[#A7F3D0]/55"
      : gmd > 1.2
        ? "text-emerald-400"
        : gmd > 0.8
          ? "text-yellow-400"
          : "text-red-400";
  const impactoGMD =
    gmd === null
      ? "Sem GMD consolidado disponível"
      : gmd > 1.2
        ? "Ganho acima do parâmetro de referência"
        : gmd > 0.8
          ? "Dentro da faixa de referência"
          : "Abaixo da faixa de referência";
  const acaoGMD =
    gmd === null
      ? "Registrar pesagens individuais válidas"
      : gmd > 1.2
        ? "Manter protocolo e acompanhar evolução"
        : gmd > 0.8
          ? "Revisar dados de dieta e evolução"
          : "Validar pesagens e manejo alimentar";

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0F2A1A] via-[#1A3F2A] to-[#0F2A1A] p-4 md:p-8">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* HEADER EXECUTIVO */}
        <div className="relative overflow-hidden rounded-3xl border border-[#34D399]/20 bg-gradient-to-br from-[#1A3F2A]/90 to-[#0F2A1A] p-6 md:p-10 shadow-2xl shadow-[#34D399]/5">
          <div className="absolute top-0 right-0 w-64 h-64 bg-[#34D399]/10 rounded-full blur-3xl" />
          <div className="absolute bottom-0 left-0 w-48 h-48 bg-[#10B981]/10 rounded-full blur-3xl" />
          
          <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <div className="inline-flex rounded-full border border-emerald-400/20 bg-emerald-500/10 px-4 py-1.5 text-xs font-black tracking-[0.25em] text-emerald-200">
                🧬 ULTRA BIOLOGICAL COGNITIVE RUNTIME
              </div>
              <h1 className="text-3xl md:text-5xl font-black text-white mt-4 tracking-tight">
                Central PecuariaTech – Engorda
              </h1>
              <p className="text-[#A7F3D0]/70 mt-2 max-w-3xl">
                Performance e conversão animal com inteligência cognitiva
              </p>
            </div>

            <div className="flex items-center gap-3">
              <Link
                href="/dashboard/engorda/novo"
                className="px-4 py-2 rounded-xl bg-[#34D399] text-[#0F2A1A] font-bold hover:bg-[#10B981] transition shadow-lg shadow-[#34D399]/30 flex items-center gap-2"
              >
                ➕ Novo Lote
              </Link>
              <Link
                href="/dashboard/engorda/nutricao"
                className="px-4 py-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 text-emerald-100 font-bold hover:bg-emerald-500/20 transition flex items-center gap-2"
              >
                🌾 Nutrição + NURA
              </Link>
              <span className="inline-flex rounded-full border border-emerald-400/20 bg-emerald-500/10 px-4 py-1.5 text-xs font-bold text-emerald-100">
                DADOS DA FAZENDA
              </span>
            </div>
          </div>
        </div>

        {/* KPIs EXECUTIVOS */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 backdrop-blur-sm p-5">
            <div className="text-xs text-[#A7F3D0]/50 uppercase tracking-wider">GMD</div>
            <div className={`text-3xl font-bold ${corGMD} mt-1`}>{gmd === null ? "—" : `${gmd.toFixed(3)} kg/dia`}</div>
            <div className="text-xs text-[#34D399] mt-1 font-bold">{interpretacaoGMD}</div>
            <div className="text-xs text-[#A7F3D0]/40 mt-1">{impactoGMD}</div>
          </div>
          <div className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 backdrop-blur-sm p-5">
            <div className="text-xs text-[#A7F3D0]/50 uppercase tracking-wider">Score π da fazenda</div>
            <div className="text-3xl font-bold text-white mt-1">{scorePi === null ? "—" : scorePi.toFixed(1)}</div>
            <div className="text-xs text-[#A7F3D0]/40 mt-1">
              {scorePi === null ? "AGUARDANDO FONTE" : scorePi > 80 ? "EXCELENTE" : scorePi > 60 ? "BOM" : "ATENÇÃO"}
            </div>
          </div>
          <div className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 backdrop-blur-sm p-5">
            <div className="text-xs text-[#A7F3D0]/50 uppercase tracking-wider">Capital Score da fazenda</div>
            <div className="text-3xl font-bold text-[#34D399] mt-1">{capitalScore === null ? "—" : capitalScore.toFixed(1)}</div>
            <div className="text-xs text-[#A7F3D0]/40 mt-1">
              {capitalScore === null ? "AGUARDANDO FONTE" : capitalScore > 80 ? "MATURIDADE ELEVADA" : capitalScore > 60 ? "MATURIDADE INTERMEDIÁRIA" : "ATENÇÃO"}
            </div>
          </div>
          <div className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 backdrop-blur-sm p-5">
            <div className="text-xs text-[#A7F3D0]/50 uppercase tracking-wider">Risco estrutural da fazenda</div>
            <div className={`text-3xl font-bold mt-1 ${corRisco}`}>
              {risco}
            </div>
            <div className="text-xs text-[#A7F3D0]/40 mt-1">
              {descricaoRisco}
            </div>
          </div>
        </div>

        {/* Xπ – INTERPRETAÇÃO EXECUTIVA */}
        <div className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 backdrop-blur-sm p-6">
          <div className="flex items-center gap-3 mb-4">
            <span className="text-2xl">🧠</span>
            <h2 className="text-xl font-bold text-white">Xπ – Interpretação Executiva</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-[#0F2A1A]/50 rounded-xl p-4 border border-[#34D399]/10">
              <div className="text-xs text-[#A7F3D0]/50 uppercase tracking-wider">Interpretação</div>
              <div className={`text-2xl font-bold ${corGMD} mt-1`}>{interpretacaoGMD}</div>
              <div className="text-sm text-[#A7F3D0]/70 mt-2">{impactoGMD}</div>
              <div className="text-sm text-[#A7F3D0]/60 mt-2">✅ {acaoGMD}</div>
            </div>
            <div className="bg-[#0F2A1A]/50 rounded-xl p-4 border border-[#34D399]/10">
              <div className="text-xs text-[#A7F3D0]/50 uppercase tracking-wider">Benchmark</div>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div>
                  <div className="text-xs text-[#A7F3D0]/40">GMD consolidado da fazenda</div>
                  <div className="text-lg font-bold text-white">{gmd === null ? "—" : gmd.toFixed(3)}</div>
                </div>
                <div>
                  <div className="text-xs text-[#A7F3D0]/40">Benchmark regional</div>
                  <div className="text-sm font-semibold text-[#A7F3D0]/60">Fonte não configurada</div>
                </div>
                <div className="col-span-2 text-xs text-[#A7F3D0]/45">
                  Referências comparativas só serão exibidas quando houver uma fonte regional identificada e validada.
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Xπ+ – DECISÃO EXECUTIVA */}
        <div className="rounded-2xl border border-[#34D399]/20 bg-gradient-to-br from-[#1A3F2A]/90 to-[#0F2A1A] p-6 shadow-xl">
          <div className="flex items-center gap-3 mb-4">
            <span className="text-2xl">🎯</span>
            <h2 className="text-xl font-bold text-white">Xπ+ – Decisão Executiva</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-[#0F2A1A]/50 rounded-xl p-4 border border-[#34D399]/10">
              <div className="text-xs text-[#A7F3D0]/50 uppercase tracking-wider">Lucro Projetado</div>
              <div className="text-3xl font-bold text-[#A7F3D0]/60">—</div>
              <div className="text-sm text-[#A7F3D0]/60 mt-2">Aguardando custos, receitas e pesagens por animal.</div>
            </div>
            <div className="bg-[#0F2A1A]/50 rounded-xl p-4 border border-[#34D399]/10">
              <div className="text-xs text-[#A7F3D0]/50 uppercase tracking-wider">Recomendação</div>
              <div className="text-xl font-bold text-white">Aguardando dados econômicos</div>
              <div className="text-sm text-[#A7F3D0]/60 mt-2">
                A decisão de venda exige margem, custos e histórico individual validados.
              </div>
            </div>
          </div>
        </div>

        {/* COMPONENTES OPERACIONAIS */}
        <CentroCognitivoEngorda
          diagnostico={{
            gmd,
            conversao: conversaoMedia,
            eficiencia: null,
            risco: null,
          }}
          decisao="Aguardando conversão alimentar, consumo e dados térmicos validados para emitir recomendação."
        />
        <EngordaExecutivePanel
          total={lotes.length}
          margem={null}
          risco={null}
          pi={null}
          compliance={null}
          esg={null}
        />

        {/* RASTREABILIDADE INDIVIDUAL — REBANHO ↔ ENGORDA */}
        <EngordaAnimalAssociationPanel />

        {/* 🌾 TABELA DE LOTES COM NUTRIÇÃO */}
        <EngordaLotesTable lotes={lotes} />
      </div>
    </div>
  );
}