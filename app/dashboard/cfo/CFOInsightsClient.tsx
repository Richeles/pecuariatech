"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import FinanceiroAtalho from "../financeiro/components/FinanceiroAtalho";
import { useDashboard } from "../DashboardContext";
import {
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  ResponsiveContainer,
  Tooltip,
} from "recharts";


type CFOIntelligenceSignal = {
  eixo: "contabil" | "operacional" | "estrategico";
  tipo: "alerta" | "info";
  codigo: string;
  severidade: "alta" | "media" | "baixa";
  prioridade: 1 | 2 | 3 | 4 | 5;
  mensagem: string;
  acao_sugerida?: string;
};

type CFOIntelligenceResponse = {
  ok: boolean;
  degraded: boolean;
  data_status: "available" | "empty" | "partial" | "unavailable";
  source: string;
  ts: string;
  periodo?: string | null;
  updated_at?: string | null;
  comparativo_mensal: null | {
    periodoAtual: string;
    periodoAnterior: string;
    variacaoReceitaPct: number | null;
    variacaoResultado: number;
  };
  kpis: {
    receita_total: number | null;
    custos_totais: number | null;
    resultado_operacional: number | null;
    margem_operacional_pct: number | null;
    quantidade_receitas: number | null;
    quantidade_despesas: number | null;
    movimentacoes: number | null;
    volume_movimentado: number | null;
  };
  sinais: CFOIntelligenceSignal[];
  plano_acao: Array<{
    prioridade: 1 | 2 | 3;
    eixo: "contabil" | "operacional" | "estrategico";
    titulo: string;
    descricao: string;
  }>;
  resumo_executivo: string;
  metadata?: {
    runtime?: string;
    analytics_ready?: boolean;
    python_ready?: boolean;
    source?: string;
    limitations?: string[];
  };
  error?: string;
};

function formatCFOCurrency(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatCFOFixed(value: unknown, fractionDigits: number, suffix = ""): string {
  const numericValue =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : null;

  if (numericValue === null || !Number.isFinite(numericValue)) return "—";
  return `${numericValue.toFixed(fractionDigits)}${suffix}`;
}

function formatCFOPercent(value: number | null): string {
  return formatCFOFixed(value, 2, "%");
}

function cfoDataStatusLabel(status: CFOIntelligenceResponse["data_status"]): string {
  switch (status) {
    case "available": return "Dados disponíveis";
    case "empty": return "Fonte consultada — sem registros";
    case "partial": return "Dados parciais";
    default: return "Fonte indisponível";
  }
}

export default function CFOInsightsClient() {
  // ✅ Agora inclui dashboardRefreshKey para reagir a uploads de qualquer módulo
  const { data, loading, dashboardRefreshKey } = useDashboard();

  const [cfoIntelligence, setCfoIntelligence] = useState<CFOIntelligenceResponse | null>(null);
  const [cfoIntelligenceLoading, setCfoIntelligenceLoading] = useState(true);
  const [cfoIntelligenceError, setCfoIntelligenceError] = useState<string | null>(null);

  useEffect(() => {
    if (loading) return;

    const controller = new AbortController();
    let active = true;

    async function loadCFOIntelligence() {
      setCfoIntelligenceLoading(true);
      setCfoIntelligenceError(null);

      try {
        const response = await fetch("/api/inteligencia/financeiro", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });

        const payload = (await response.json().catch(() => null)) as CFOIntelligenceResponse | null;

        if (!response.ok) {
          throw new Error("Não foi possível consultar o motor financeiro.");
        }
        if (!payload || typeof payload.degraded !== "boolean" || !payload.data_status) {
          throw new Error("O motor financeiro retornou uma resposta em formato inválido.");
        }

        if (active) setCfoIntelligence(payload);
      } catch (error) {
        if (!active || (error instanceof Error && error.name === "AbortError")) return;
        setCfoIntelligence(null);
        setCfoIntelligenceError(
          error instanceof Error ? error.message : "Falha na consulta do CFO."
        );
      } finally {
        if (active) setCfoIntelligenceLoading(false);
      }
    }

    void loadCFOIntelligence();

    return () => {
      active = false;
      controller.abort();
    };
  }, [dashboardRefreshKey, loading]);

  // As métricas só são exibidas quando a fonte correspondente confirma registros.
  const financeiroDisponivel =
    cfoIntelligence?.data_status === "available" && cfoIntelligence.degraded === false;
  const numericOrNull = (value: unknown): number | null =>
    typeof value === "number" && Number.isFinite(value) ? value : null;
  const receitaFonte = financeiroDisponivel
    ? numericOrNull(cfoIntelligence.kpis.receita_total)
    : null;
  const resultadoFonte = financeiroDisponivel
    ? numericOrNull(cfoIntelligence.kpis.resultado_operacional)
    : null;
  const roi =
    receitaFonte !== null && receitaFonte > 0 && resultadoFonte !== null
      ? (resultadoFonte / receitaFonte) * 100
      : null;
  const margem = financeiroDisponivel
    ? numericOrNull(cfoIntelligence.kpis.margem_operacional_pct)
    : null;
  // Preserva o EBITDA do DTO oficial do Motor π quando a fonte financeira confirma dados.
  const ebitda: number | null = financeiroDisponivel ? numericOrNull(data?.ebitda) : null;

  const quantidadeAnimais = numericOrNull(data?.quantidade) ?? 0;
  const areaPastagem = numericOrNull(data?.area_total_ha) ?? 0;
  const baseOperacionalDisponivel = quantidadeAnimais > 0 || areaPastagem > 0;
  const scorePi = baseOperacionalDisponivel
    ? numericOrNull(data?.score_pi)
    : null;
  const capitalScore = baseOperacionalDisponivel
    ? numericOrNull(data?.capital_score)
    : null;
  const gmd = quantidadeAnimais > 0
    ? numericOrNull(data?.gmd)
    : null;
  const lotacao = quantidadeAnimais > 0 && areaPastagem > 0
    ? numericOrNull(data?.lotacao)
    : null;
  const risco = baseOperacionalDisponivel && data?.risco_estrutural
    ? data.risco_estrutural.toUpperCase()
    : "N/D";

  // ============================================================
  // 1. BADGES DE INTERPRETAÇÃO
  // ============================================================
  const interpretacaoROI = roi === null ? "SEM DADOS" : "RESULTADO / RECEITA";
  const interpretacaoMargem = margem === null ? "SEM DADOS" : "MARGEM SOBRE RECEITA";
  const interpretacaoScore = scorePi === null
    ? "SEM DADOS"
    : scorePi > 80 ? "EXCELENTE" : scorePi > 60 ? "BOM" : "ATENÇÃO";
  const interpretacaoCapital = capitalScore === null
    ? "SEM DADOS"
    : capitalScore > 80 ? "MATURIDADE ELEVADA" : capitalScore > 60 ? "MATURIDADE INTERMEDIÁRIA" : "ATENÇÃO";
  const interpretacaoRisco = risco === "BAIXO" ? "RISCO BAIXO" : risco === "MODERADO" ? "RISCO MODERADO" : risco === "ALTO" ? "RISCO ALTO" : "SEM CLASSIFICAÇÃO";

  // ============================================================
  // 2. INDICADORES DE TENDÊNCIA
  // ============================================================
  const tendenciaROI = "Sem série histórica";
  const tendenciaMargem = "Sem série histórica";
  const tendenciaScore = "Sem série histórica";
  const tendenciaGMD = "Sem histórico de pesagens";

  // ============================================================
  // 3. RADAR FINANCEIRO
  // ============================================================
  const radarData = [
    { pilar: "Resultado/receita", valor: roi === null ? null : Math.min(roi / 10, 100) },
    { pilar: "Margem", valor: margem === null ? null : Math.min(margem, 100) },
    { pilar: "Score π", valor: scorePi },
    { pilar: "Capital Score", valor: capitalScore },
    { pilar: "GMD", valor: gmd === null ? null : Math.min(gmd * 80, 100) },
    { pilar: "Lotação", valor: lotacao === null ? null : Math.min(lotacao * 200, 100) },
  ];
  const radarDisponivel = radarData.some((item) => item.valor !== null);

  // ============================================================
  // 4. RECOMENDAÇÃO EXECUTIVA
  // ============================================================
  const recomendacao = !financeiroDisponivel && !baseOperacionalDisponivel
    ? "Não há registros financeiros, de rebanho ou de pastagem suficientes para uma recomendação executiva. Cadastre ou importe dados reais; o painel não transforma ausência de registros em zero ou classificação de risco."
    : "A leitura atual representa os indicadores consolidados disponíveis. Recomendações de expansão, redução de custos ou mudança operacional exigem comparação entre períodos e validação dos lançamentos de origem.";


  // ============================================================
  // EXPORTAÇÃO RELATÓRIO COMPLETO
  // ============================================================
  const exportarRelatorio = async () => {
    try {
      const res = await fetch("/api/relatorio/excel-completo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dados: data,
        }),
      });
      if (!res.ok) throw new Error("Falha na exportação do relatório");
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `relatorio_completo_${new Date().toISOString().slice(0, 10)}.xlsx`;
      a.click();
    } catch (error) {
      console.error("Erro ao exportar:", error);
      alert("Erro ao gerar relatório. Tente novamente.");
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh] bg-[#0F2A1A]">
        <div className="animate-pulse text-[#A7F3D0]/60">Carregando dados financeiros cognitivos...</div>
      </div>
    );
  }

  return (
    <section className="space-y-8" key={dashboardRefreshKey}>
      {/* HEADER EXECUTIVO */}
      <div className="relative overflow-hidden rounded-[40px] border border-emerald-500/20 bg-gradient-to-br from-[#03140d] via-[#072117] to-[#0b2d1f] p-10 shadow-[0_30px_120px_rgba(0,0,0,0.45)]">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.12),transparent_35%)]" />
        <div className="relative z-10">
          <div className="inline-flex rounded-full border border-emerald-400/20 bg-emerald-500/10 px-5 py-2 text-xs font-black tracking-[0.25em] text-emerald-200">
            CFO ULTRA Runtime
          </div>
          <h1 className="mt-6 text-5xl font-black tracking-tight text-white">CFO Inteligente</h1>
          <div className="mt-4"><FinanceiroAtalho /></div>
          <p className="mt-3 max-w-3xl text-lg leading-relaxed text-emerald-100/80">
            Análise financeira cognitiva com dados em tempo real
          </p>
        </div>
      </div>

      {/* KPI GRID COM BADGES E TENDÊNCIAS */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* ROI */}
        <div className="rounded-3xl border border-emerald-100 bg-white p-6 shadow-sm transition-all duration-200 hover:scale-[1.02]">
          <div className="flex items-center justify-between">
            <span className="text-sm text-slate-500">Resultado / receita</span>
            <span className="text-xs font-bold text-emerald-600">{interpretacaoROI}</span>
          </div>
          <div className="text-3xl font-black text-slate-900 mt-1">{formatCFOFixed(roi, 1, "%")}</div>
          <div className="text-xs text-emerald-500 mt-1">{tendenciaROI}</div>
        </div>

        {/* Margem */}
        <div className="rounded-3xl border border-emerald-100 bg-white p-6 shadow-sm transition-all duration-200 hover:scale-[1.02]">
          <div className="flex items-center justify-between">
            <span className="text-sm text-slate-500">Margem</span>
            <span className="text-xs font-bold text-emerald-600">{interpretacaoMargem}</span>
          </div>
          <div className="text-3xl font-black text-slate-900 mt-1">{formatCFOFixed(margem, 1, "%")}</div>
          <div className="text-xs text-emerald-500 mt-1">{tendenciaMargem}</div>
        </div>

        {/* EBITDA */}
        <div className="rounded-3xl border border-emerald-100 bg-white p-6 shadow-sm transition-all duration-200 hover:scale-[1.02]">
          <div className="flex items-center justify-between">
            <span className="text-sm text-slate-500">EBITDA</span>
            <span className="text-xs font-bold text-slate-500">FORA DA FONTE ATUAL</span>
          </div>
          <div className="text-3xl font-black text-slate-900 mt-1">{ebitda === null ? "—" : `R$ ${ebitda.toLocaleString()}`}</div>
          <div className="text-xs text-slate-500 mt-1">Não disponível na view financeira atual</div>
        </div>

        {/* Score π */}
        <div className="rounded-3xl border border-emerald-100 bg-white p-6 shadow-sm transition-all duration-200 hover:scale-[1.02]">
          <div className="flex items-center justify-between">
            <span className="text-sm text-slate-500">Score π</span>
            <span className="text-xs font-bold text-emerald-600">{interpretacaoScore}</span>
          </div>
          <div className="text-3xl font-black text-slate-900 mt-1">{formatCFOFixed(scorePi, 1)}</div>
          <div className="text-xs text-emerald-500 mt-1">{tendenciaScore}</div>
        </div>

        {/* Capital Score */}
        <div className="rounded-3xl border border-emerald-100 bg-white p-6 shadow-sm transition-all duration-200 hover:scale-[1.02]">
          <div className="flex items-center justify-between">
            <span className="text-sm text-slate-500">Capital Score</span>
            <span className="text-xs font-bold text-emerald-600">{interpretacaoCapital}</span>
          </div>
          <div className="text-3xl font-black text-emerald-700 mt-1">{formatCFOFixed(capitalScore, 1)}</div>
          <div className="text-xs text-slate-500 mt-1">Índice consolidado</div>
        </div>

        {/* Risco */}
        <div
          className={`rounded-3xl border p-6 shadow-sm transition-all duration-200 hover:scale-[1.02] ${
            risco === "BAIXO"
              ? "border-green-200 bg-green-50"
              : risco === "MODERADO"
              ? "border-yellow-200 bg-yellow-50"
              : risco === "ALTO"
              ? "border-red-200 bg-red-50"
              : "border-slate-200 bg-slate-50"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-sm text-slate-500">Risco</span>
            <span className="text-xs font-bold text-emerald-600">{interpretacaoRisco}</span>
          </div>
          <div
            className={`text-3xl font-black mt-1 ${
              risco === "BAIXO" ? "text-green-600" : risco === "MODERADO" ? "text-yellow-600" : risco === "ALTO" ? "text-red-600" : "text-slate-600"
            }`}
          >
            {risco}
          </div>
          <div className="text-xs text-slate-500 mt-1">Classificação atual</div>
        </div>
      </div>

      {/* MÉTRICAS ADICIONAIS COM TENDÊNCIA */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="rounded-3xl border border-emerald-100 bg-white p-6 shadow-sm transition-all duration-200 hover:scale-[1.02]">
          <div className="flex items-center justify-between">
            <span className="text-sm text-slate-500">GMD (kg/dia)</span>
            <span className="text-xs font-bold text-emerald-600">
              {gmd === null ? "SEM DADOS" : gmd > 1.2 ? "DESEMPENHO SUPERIOR" : gmd > 0.8 ? "MODERADO" : "ATENÇÃO"}
            </span>
          </div>
          <div className="text-3xl font-black text-slate-900 mt-1">{formatCFOFixed(gmd, 3)}</div>
          <div className="text-xs text-emerald-500 mt-1">{tendenciaGMD}</div>
        </div>
        <div className="rounded-3xl border border-emerald-100 bg-white p-6 shadow-sm transition-all duration-200 hover:scale-[1.02]">
          <div className="flex items-center justify-between">
            <span className="text-sm text-slate-500">Lotação (UA/ha)</span>
            <span className="text-xs font-bold text-emerald-600">
              INDICADOR OPERACIONAL
            </span>
          </div>
          <div className="text-3xl font-black text-slate-900 mt-1">{formatCFOFixed(lotacao, 2)}</div>
          <div className="text-xs text-slate-500 mt-1">Sem série histórica</div>
        </div>
      </div>

      {/* MOTOR CFO INTELIGENTE — API EXISTENTE / FONTE Y */}
      <div className="rounded-3xl border border-[#34D399]/20 bg-white p-7 shadow-xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-black tracking-[0.18em] text-[#17452d]">MOTOR CFO INTELIGENTE</h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Dados da conta autenticada, consultados nas views financeiras existentes e na série mensal por competência.
            </p>
          </div>
          <span className={`rounded-full px-3 py-2 text-xs font-bold ${
            cfoIntelligenceLoading
              ? "bg-slate-100 text-slate-600"
              : cfoIntelligence?.data_status === "available"
                ? "bg-emerald-50 text-emerald-700"
                : "bg-amber-50 text-amber-800"
          }`}>
            {cfoIntelligenceLoading
              ? "Consultando fonte"
              : cfoIntelligence
                ? cfoDataStatusLabel(cfoIntelligence.data_status)
                : "Aguardando leitura"}
          </span>
        </div>

        {cfoIntelligenceLoading && (
          <p className="mt-5 text-sm text-slate-500">Atualizando a análise financeira...</p>
        )}

        {cfoIntelligenceError && (
          <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" role="status">
            {cfoIntelligenceError}
          </p>
        )}

        {cfoIntelligence && (
          <div className="mt-5 space-y-5">
            <p className="text-sm leading-relaxed text-slate-700">
              {cfoIntelligence.resumo_executivo}
            </p>

            {cfoIntelligence.data_status === "available" && !cfoIntelligence.degraded ? (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
                  {[
                    ["Receita bruta registrada", formatCFOCurrency(cfoIntelligence.kpis.receita_total)],
                    ["Despesas registradas", formatCFOCurrency(cfoIntelligence.kpis.custos_totais)],
                    ["Resultado operacional registrado", formatCFOCurrency(cfoIntelligence.kpis.resultado_operacional)],
                    ["Margem sobre receita", formatCFOPercent(cfoIntelligence.kpis.margem_operacional_pct)],
                    ["Volume lançado (receitas + despesas)", formatCFOCurrency(cfoIntelligence.kpis.volume_movimentado)],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                      <p className="text-xs font-semibold text-slate-500">{label}</p>
                      <p className="mt-2 text-lg font-black text-slate-900">{value}</p>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
                  <div>
                    <p className="text-xs text-slate-500">Lançamentos de receita</p>
                    <p className="mt-1 text-base font-black text-slate-900">
                      {cfoIntelligence.kpis.quantidade_receitas?.toLocaleString("pt-BR") ?? "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Lançamentos de despesa</p>
                    <p className="mt-1 text-base font-black text-slate-900">
                      {cfoIntelligence.kpis.quantidade_despesas?.toLocaleString("pt-BR") ?? "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Movimentações analisadas</p>
                    <p className="mt-1 text-base font-black text-slate-900">
                      {cfoIntelligence.kpis.movimentacoes?.toLocaleString("pt-BR") ?? "—"}
                    </p>
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-slate-500">
                  O volume lançado soma receitas e despesas registradas; não equivale a fluxo de caixa liquidado. O resultado é receita menos despesas registradas e não equivale a lucro líquido contábil.
                </p>

                {cfoIntelligence.comparativo_mensal ? (
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs font-black uppercase tracking-wide text-slate-700">Comparação mensal</h4>
                      <span className="text-xs text-slate-500">
                        {cfoIntelligence.comparativo_mensal.periodoAnterior} → {cfoIntelligence.comparativo_mensal.periodoAtual}
                      </span>
                    </div>
                    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <p className="text-xs text-slate-500">Variação da receita</p>
                        <p className="mt-1 text-lg font-black text-slate-900">
                          {cfoIntelligence.comparativo_mensal.variacaoReceitaPct === null
                            ? "Sem base percentual"
                            : formatCFOPercent(cfoIntelligence.comparativo_mensal.variacaoReceitaPct)}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">Variação do resultado</p>
                        <p className="mt-1 text-lg font-black text-slate-900">
                          {formatCFOCurrency(cfoIntelligence.comparativo_mensal.variacaoResultado)}
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500">
                    A comparação mensal será exibida quando houver pelo menos duas competências válidas na fonte.
                  </p>
                )}

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  <div>
                    <h4 className="text-xs font-black uppercase tracking-wide text-slate-700">Sinais identificados</h4>
                    {cfoIntelligence.sinais.length > 0 ? (
                      <div className="mt-3 space-y-2">
                        {cfoIntelligence.sinais.map((signal) => (
                          <div key={signal.codigo} className="rounded-xl border border-slate-200 p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-bold text-slate-800">{signal.eixo.toUpperCase()}</span>
                              <span className={`rounded-full px-2 py-1 text-[10px] font-bold ${
                                signal.severidade === "alta"
                                  ? "bg-red-50 text-red-700"
                                  : signal.severidade === "media"
                                    ? "bg-amber-50 text-amber-700"
                                    : "bg-slate-100 text-slate-600"
                              }`}>
                                {signal.severidade.toUpperCase()}
                              </span>
                            </div>
                            <p className="mt-2 text-sm text-slate-700">{signal.mensagem}</p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-3 text-sm text-slate-500">Nenhum sinal de alerta nos critérios disponíveis.</p>
                    )}
                  </div>

                  <div>
                    <h4 className="text-xs font-black uppercase tracking-wide text-slate-700">Plano de ação sugerido</h4>
                    {cfoIntelligence.plano_acao.length > 0 ? (
                      <div className="mt-3 space-y-2">
                        {cfoIntelligence.plano_acao.map((action) => (
                          <div key={action.prioridade} className="rounded-xl border border-slate-200 p-3">
                            <p className="text-xs font-bold text-emerald-800">PRIORIDADE {action.prioridade} · {action.titulo}</p>
                            <p className="mt-2 text-sm leading-relaxed text-slate-700">{action.descricao}</p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-3 text-sm text-slate-500">Nenhuma ação prioritária foi gerada a partir dos dados disponíveis.</p>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                {cfoIntelligence.data_status === "empty"
                  ? "A fonte foi consultada, mas não apresentou registros. O CFO não classificou os zeros como resultado financeiro."
                  : cfoIntelligence.data_status === "partial"
                    ? "A fonte retornou campos incompletos. Indicadores e recomendações foram suspensos para evitar conclusões indevidas."
                    : "A fonte financeira está indisponível nesta consulta. Nenhum valor foi presumido."}
              </div>
            )}

            <div className="border-t border-slate-200 pt-3 text-[11px] leading-relaxed text-slate-500">
              Fonte: {cfoIntelligence.source}
              {cfoIntelligence.periodo ? ` · Período: ${cfoIntelligence.periodo}` : ""}
              {cfoIntelligence.updated_at ? ` · Atualizado em: ${cfoIntelligence.updated_at}` : ""}
              {cfoIntelligence.metadata?.limitations?.length
                ? ` · Limites: ${cfoIntelligence.metadata.limitations.join(" ")}`
                : ""}
            </div>
          </div>
        )}
      </div>

      {/* RADAR FINANCEIRO */}
      <div className="rounded-3xl border border-[#34D399]/20 bg-[#1A3F2A]/60 backdrop-blur-sm p-8 shadow-xl">
        <h3 className="text-sm font-black tracking-[0.25em] text-[#34D399]">📊 Radar Financeiro 360°</h3>
        <p className="mt-1 text-xs text-[#A7F3D0]/40">Visão integrada dos pilares financeiros e operacionais</p>
        {radarDisponivel ? (
          <div className="h-64 mt-4">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData}>
                <PolarGrid stroke="#2A5A3A" />
                <PolarAngleAxis dataKey="pilar" tick={{ fill: "#A7F3D0", fontSize: 11 }} />
                <PolarRadiusAxis stroke="#A7F3D0" tick={{ fill: "#A7F3D0", fontSize: 10 }} />
                <Radar name="Valor" dataKey="valor" stroke="#34D399" fill="#34D399" fillOpacity={0.3} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#1A3F2A",
                    borderColor: "#34D399/30",
                    borderRadius: "12px",
                    color: "#fff",
                  }}
                />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="mt-4 rounded-xl border border-[#34D399]/10 p-6 text-sm text-[#A7F3D0]/60">
            O radar será apresentado após a confirmação de dados operacionais ou financeiros reais.
          </p>
        )}
      </div>

      {/* RECOMENDAÇÃO EXECUTIVA */}
      <div className="rounded-3xl border border-[#34D399]/20 bg-gradient-to-br from-[#1A3F2A]/90 to-[#0F2A1A] p-8 shadow-xl">
        <h3 className="text-sm font-black tracking-[0.25em] text-[#34D399]">🎯 Recomendação Executiva</h3>
        <p className="mt-3 text-[#A7F3D0]/80 text-lg leading-relaxed">{recomendacao}</p>
      </div>

      {/* CFO COGNITIVO BIOFINANCEIRO + EXPORTAÇÃO E CONTAS */}
      <div className="rounded-3xl border border-[#34D399]/20 bg-[#1A3F2A]/60 backdrop-blur-sm p-8 shadow-xl">
        <h3 className="text-sm font-black tracking-[0.25em] text-[#34D399]">CFO Cognitivo BioFinanceiro</h3>
        <p className="mt-3 text-[#A7F3D0]/70">
          O runtime financeiro opera sobre governança semântica, integrado ao Motor π, ICBC 360 e inteligência operacional
          biofinanceira do PecuariaTech.
        </p>
        <div className="mt-4 flex flex-wrap gap-4 text-xs text-[#A7F3D0]/80">
          <span className="flex items-center gap-1">
            <span className="text-[#34D399]">✅</span> Resultado/receita: {formatCFOFixed(roi, 1, "%")}
          </span>
          <span className="flex items-center gap-1">
            <span className="text-[#34D399]">✅</span> EBITDA: {ebitda === null ? "—" : `R$ ${ebitda.toLocaleString()}`}
          </span>
          <span className="flex items-center gap-1">
            <span className="text-[#34D399]">✅</span> Risco: {risco}
          </span>
          <span className="flex items-center gap-1">
            <span className="text-[#34D399]">✅</span> Score π: {formatCFOFixed(scorePi, 1)}
          </span>
        </div>

        {/* BOTÕES DE EXPORTAÇÃO E CONTAS */}
        <div className="mt-6 flex flex-wrap gap-4 border-t border-[#34D399]/10 pt-6">
          <button
            onClick={exportarRelatorio}
            className="px-4 py-2 rounded-xl bg-[#34D399] text-[#0F2A1A] font-bold hover:bg-[#10B981] transition shadow-lg shadow-[#34D399]/30 text-sm flex items-center gap-2"
          >
            📊 Exportar Relatório Financeiro Completo
          </button>
          <Link href="/dashboard/financeiro/contas">
            <button className="px-4 py-2 rounded-xl bg-[#FBBF24] text-[#0F2A1A] font-bold hover:bg-[#F59E0B] transition text-sm flex items-center gap-2">
              💳 Gerenciar Contas
            </button>
          </Link>
        </div>
      </div>
    </section>
  );
}