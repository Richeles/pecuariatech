"use client";

import { useDashboard } from "../../DashboardContext";
import CentroCognitivoEngorda from "./cognitivo/CentroCognitivoEngorda";
import EngordaExecutivePanel from "./cognitivo/EngordaExecutivePanel";
import EngordaLotesTable from "./EngordaLotesTable";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

type NumericValue = number | string | null | undefined;

type EngordaRow = {
  id?: string;
  lote?: string | null;
  peso_inicial?: NumericValue;
  peso_final?: NumericValue;
  peso_atual?: NumericValue;
  gmd?: NumericValue;
  duracao_dias?: number | null;
  data_inicio?: string | null;
  data_fim?: string | null;
  tipo_racao?: string | null;
  suplemento?: string | null;
  silagem?: string | null;
  consumo_diario?: NumericValue;
  eficiencia_conversao?: NumericValue;
  custo_alimentar_dia?: NumericValue;
  status?: string | null;
};

type ApiState = "loading" | "available" | "unavailable";

function finiteNumber(value: NumericValue): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function mean(values: NumericValue[]): number | null {
  const valid = values
    .map(finiteNumber)
    .filter((value): value is number => value !== null);
  if (valid.length === 0) return null;
  return valid.reduce((sum, value) => sum + value, 0) / valid.length;
}

function normalizeRisk(value?: string | null): string {
  const normalized = value?.trim().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();

  if (!normalized || ["N/D", "N/A", "NULL", "NONE", "INDISPONIVEL"].includes(normalized)) {
    return "INDISPONÍVEL";
  }
  if (normalized === "LOW") return "BAIXO";
  if (normalized === "MEDIUM" || normalized === "MEDIO") return "MODERADO";
  if (normalized === "HIGH") return "ALTO";
  return normalized;
}

function riskColor(risk: string): string {
  if (risk === "BAIXO") return "text-green-400";
  if (risk === "MODERADO") return "text-yellow-400";
  if (risk === "ALTO" || risk === "CRÍTICO" || risk === "CRITICO") return "text-red-400";
  return "text-[#A7F3D0]/60";
}

function formatted(value: number | null, digits = 1): string {
  return value === null
    ? "—"
    : value.toLocaleString("pt-BR", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      });
}

export default function EngordaClient() {
  const { data, loading } = useDashboard();
  const [lotes, setLotes] = useState<EngordaRow[]>([]);
  const [loadingLotes, setLoadingLotes] = useState(true);
  const [apiState, setApiState] = useState<ApiState>("loading");

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function carregarLotes() {
      setLoadingLotes(true);
      setApiState("loading");

      try {
        const response = await fetch("/api/engorda", {
          cache: "no-store",
          credentials: "include",
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`Engorda API HTTP ${response.status}`);
        }

        const payload = await response.json();
        if (!payload?.ok || !Array.isArray(payload.rows)) {
          throw new Error("Resposta inválida da API de Engorda.");
        }

        if (active) {
          setLotes(payload.rows as EngordaRow[]);
          setApiState("available");
        }
      } catch (error) {
        if (active && !controller.signal.aborted) {
          console.error("Erro ao carregar lotes:", error);
          setLotes([]);
          setApiState("unavailable");
        }
      } finally {
        if (active) setLoadingLotes(false);
      }
    }

    void carregarLotes();

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  const loteMetrics = useMemo(() => ({
    gmd: mean(lotes.map((lote) => lote.gmd)),
    conversao: mean(lotes.map((lote) => lote.eficiencia_conversao)),
  }), [lotes]);

  // Normaliza os tipos retornados pelo Supabase para o contrato tipado da tabela.
  const lotesTabela = useMemo(() => lotes.map((lote) => ({
    id: lote.id,
    lote: lote.lote ?? undefined,
    peso_inicial: finiteNumber(lote.peso_inicial) ?? undefined,
    peso_atual: finiteNumber(lote.peso_atual) ?? undefined,
    peso_final: finiteNumber(lote.peso_final) ?? undefined,
    gmd: finiteNumber(lote.gmd) ?? undefined,
    duracao_dias: lote.duracao_dias ?? undefined,
    data_inicio: lote.data_inicio ?? undefined,
    data_fim: lote.data_fim ?? undefined,
    tipo_racao: lote.tipo_racao ?? undefined,
    suplemento: lote.suplemento ?? undefined,
    silagem: lote.silagem ?? undefined,
    consumo_diario: finiteNumber(lote.consumo_diario) ?? undefined,
    status: lote.status ?? undefined,
  })), [lotes]);

  if (loading || loadingLotes) {
    return (
      <div className="flex items-center justify-center min-h-[60vh] bg-[#0F2A1A]">
        <div className="animate-pulse text-[#A7F3D0]/60">Carregando dados da engorda...</div>
      </div>
    );
  }

  // O Dashboard DTO é a única fonte para Score π, ICBC, ESG, Compliance
  // e risco estrutural. Não criar defaults locais nesses indicadores.
  const gmd = finiteNumber(data?.gmd) ?? loteMetrics.gmd;
  const scorePi = finiteNumber(data?.score_pi);
  const capitalScore = finiteNumber(data?.capital_score);
  const compliance = finiteNumber(data?.compliance);
  const esg = finiteNumber(data?.esg);
  const margem = finiteNumber(data?.margem);
  const ebitda = finiteNumber(data?.ebitda);
  const risco = normalizeRisk(data?.risco_estrutural);

  const interpretacaoGMD =
    gmd === null
      ? "AGUARDANDO DADOS VALIDADOS"
      : gmd > 1.2
        ? "DESEMPENHO SUPERIOR"
        : gmd > 0.8
          ? "DESEMPENHO MODERADO"
          : "ATENÇÃO";
  const corGMD =
    gmd === null
      ? "text-[#A7F3D0]/60"
      : gmd > 1.2
        ? "text-emerald-400"
        : gmd > 0.8
          ? "text-yellow-400"
          : "text-red-400";
  const impactoGMD =
    gmd === null
      ? "Sem GMD validado nas fontes atuais."
      : gmd > 1.2
        ? "Ganho acima da faixa operacional configurada."
        : gmd > 0.8
          ? "Dentro da faixa operacional configurada."
          : "Abaixo da faixa operacional configurada.";
  const acaoGMD =
    gmd === null
      ? "Registre peso e período de avaliação antes de recomendar ajustes."
      : "Use os dados do lote e da nutrição para avaliar a próxima decisão.";

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0F2A1A] via-[#1A3F2A] to-[#0F2A1A] p-4 md:p-8">
      <div className="max-w-7xl mx-auto space-y-8">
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
                Performance e conversão animal com inteligência cognitiva.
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
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 backdrop-blur-sm p-5">
            <div className="text-xs text-[#A7F3D0]/50 uppercase tracking-wider">GMD</div>
            <div className={`text-3xl font-bold ${corGMD} mt-1`}>
              {gmd === null ? "—" : `${formatted(gmd, 3)} kg/dia`}
            </div>
            <div className="text-xs text-[#34D399] mt-1 font-bold">{interpretacaoGMD}</div>
            <div className="text-xs text-[#A7F3D0]/40 mt-1">{impactoGMD}</div>
          </div>

          <div className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 backdrop-blur-sm p-5">
            <div className="text-xs text-[#A7F3D0]/50 uppercase tracking-wider">Score π</div>
            <div className="text-3xl font-bold text-white mt-1">{formatted(scorePi)}</div>
            <div className="text-xs text-[#A7F3D0]/40 mt-1">
              {scorePi === null ? "Cobertura incompleta" : scorePi > 80 ? "EXCELENTE" : scorePi > 60 ? "BOM" : "ATENÇÃO"}
            </div>
          </div>

          <div className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 backdrop-blur-sm p-5">
            <div className="text-xs text-[#A7F3D0]/50 uppercase tracking-wider">Capital Score</div>
            <div className="text-3xl font-bold text-[#34D399] mt-1">{formatted(capitalScore)}</div>
            <div className="text-xs text-[#A7F3D0]/40 mt-1">
              {capitalScore === null ? "Cobertura incompleta" : capitalScore > 80 ? "MATURIDADE ELEVADA" : capitalScore > 60 ? "MATURIDADE INTERMEDIÁRIA" : "ATENÇÃO"}
            </div>
          </div>

          <div className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 backdrop-blur-sm p-5">
            <div className="text-xs text-[#A7F3D0]/50 uppercase tracking-wider">Risco estrutural</div>
            <div className={`text-2xl font-bold mt-1 ${riskColor(risco)}`}>{risco}</div>
            <div className="text-xs text-[#A7F3D0]/40 mt-1">Fonte: Dashboard / ICBC 360</div>
          </div>
        </div>

        <div className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 backdrop-blur-sm p-6">
          <div className="flex items-center gap-3 mb-4">
            <span className="text-2xl">🧠</span>
            <h2 className="text-xl font-bold text-white">Xπ – Interpretação Executiva</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-[#0F2A1A]/50 rounded-xl p-4 border border-[#34D399]/10">
              <div className="text-xs text-[#A7F3D0]/50 uppercase tracking-wider">Interpretação do GMD</div>
              <div className={`text-2xl font-bold ${corGMD} mt-1`}>{interpretacaoGMD}</div>
              <div className="text-sm text-[#A7F3D0]/70 mt-2">{impactoGMD}</div>
              <div className="text-sm text-[#A7F3D0]/60 mt-2">{acaoGMD}</div>
            </div>
            <div className="bg-[#0F2A1A]/50 rounded-xl p-4 border border-[#34D399]/10">
              <div className="text-xs text-[#A7F3D0]/50 uppercase tracking-wider">Comparação externa</div>
              <div className="text-lg font-bold text-white mt-2">Benchmark regional indisponível</div>
              <div className="text-sm text-[#A7F3D0]/60 mt-2">
                Nenhuma fonte regional homologada está vinculada a esta consulta. Não será exibida comparação fixa.
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-[#34D399]/20 bg-gradient-to-br from-[#1A3F2A]/90 to-[#0F2A1A] p-6 shadow-xl">
          <div className="flex items-center gap-3 mb-4">
            <span className="text-2xl">🎯</span>
            <h2 className="text-xl font-bold text-white">Xπ+ – Decisão Executiva</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-[#0F2A1A]/50 rounded-xl p-4 border border-[#34D399]/10">
              <div className="text-xs text-[#A7F3D0]/50 uppercase tracking-wider">EBITDA consolidado</div>
              <div className="text-3xl font-bold text-[#34D399]">
                {ebitda === null ? "INDISPONÍVEL" : `R$ ${formatted(ebitda)}`}
              </div>
              <div className="text-sm text-[#A7F3D0]/60 mt-2">Indicador financeiro global do Dashboard, não lucro projetado por lote.</div>
            </div>
            <div className="bg-[#0F2A1A]/50 rounded-xl p-4 border border-[#34D399]/10">
              <div className="text-xs text-[#A7F3D0]/50 uppercase tracking-wider">Decisão de venda</div>
              <div className="text-xl font-bold text-white">Sem projeção validada por lote</div>
              <div className="text-sm text-[#A7F3D0]/60 mt-2">
                A decisão exige preço de venda, custos e ciclo individualizados. O GMD isolado não determina a data de venda.
              </div>
            </div>
          </div>
        </div>

        <CentroCognitivoEngorda
          gmd={gmd}
          conversao={loteMetrics.conversao}
          eficiencia={null}
          risco={risco}
          apiState={apiState}
        />

        <EngordaExecutivePanel
          totalLotes={lotes.length}
          margemPercentual={margem}
          risco={risco}
          pi={scorePi}
          compliance={compliance}
          esg={esg}
        />

        <EngordaLotesTable lotes={lotesTabela} />
      </div>
    </div>
  );
}
