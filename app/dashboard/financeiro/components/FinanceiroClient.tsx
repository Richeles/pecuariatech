"use client";

import Link from "next/link";
import { useDashboard } from "../../DashboardContext";
import UploadPlanilha from "../../components/UploadPlanilha";
import {
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  ResponsiveContainer,
  Tooltip,
} from "recharts";

function numeroOuNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function formatarPercentual(value: number | null): string {
  return value === null ? "—" : `${value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
}

function formatarNumero(value: number | null): string {
  return value === null ? "—" : value.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
}

function formatarMoeda(value: number | null): string {
  if (value === null) return "—";
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 2 });
}

export default function FinanceiroClient() {
  const { data, loading, dashboardRefreshKey } = useDashboard();

  const roi = numeroOuNull(data?.roi);
  const margem = numeroOuNull(data?.margem);
  const ebitda = numeroOuNull(data?.ebitda);
  const scorePi = numeroOuNull(data?.score_pi);
  const capitalScore = numeroOuNull(data?.capital_score);
  const riscoBruto =
    typeof data?.risco_estrutural === "string"
      ? data.risco_estrutural.trim().toUpperCase()
      : "";
  const risco =
    riscoBruto && !["N/D", "N/A", "NULL", "NONE", "INDISPONIVEL"].includes(riscoBruto)
      ? riscoBruto
      : null;

  const interpretacaoRisco =
    risco === "BAIXO"
      ? "RISCO CONTROLADO"
      : risco === "MODERADO"
        ? "ATENÇÃO"
        : risco
          ? "RISCO ELEVADO"
          : "SEM CLASSIFICAÇÃO";

  const radarData = [
    ...(roi !== null ? [{ pilar: "ROI", valor: roi }] : []),
    ...(margem !== null ? [{ pilar: "Margem", valor: margem }] : []),
    ...(scorePi !== null ? [{ pilar: "Score π", valor: scorePi }] : []),
    ...(capitalScore !== null ? [{ pilar: "Capital Score", valor: capitalScore }] : []),
  ];
  const radarDisponivel = radarData.length >= 3;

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
      if (!res.ok) {
        const payload = await res.json().catch(() => null);
        throw new Error(
          payload?.error ||
          payload?.message ||
          "Falha ao gerar o relatório financeiro."
        );
      }

      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("spreadsheetml")) {
        throw new Error("O servidor retornou um arquivo inválido.");
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `relatorio_financeiro_completo_${new Date().toISOString().slice(0, 10)}.xlsx`;
      a.click();
    } catch (error) {
      console.error("Erro ao exportar:", error);
      alert(
        error instanceof Error
          ? error.message
          : "Erro ao gerar relatório. Tente novamente."
      );
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh] bg-[#0F2A1A]">
        <div className="animate-pulse text-[#A7F3D0]/60">Carregando dados financeiros...</div>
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
            🧬 ULTRA BIOLOGICAL COGNITIVE RUNTIME
          </div>
          <h1 className="mt-6 text-5xl font-black tracking-tight text-white">Financeiro Inteligente</h1>
          <p className="mt-3 max-w-3xl text-lg leading-relaxed text-emerald-100/80">
            Runtime financeiro cognitivo com dados em tempo real
          </p>
        </div>
      </div>

      {/* IMPORTAÇÃO DE DADOS – AGORA COM DETECÇÃO AUTOMÁTICA DE TIPO */}
      <UploadPlanilha tipo="auto" />

      {/* KPI GRID COM BADGES E TENDÊNCIAS */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* ROI */}
        <div className="rounded-3xl border border-emerald-100 bg-white p-6 shadow-sm transition-all duration-200 hover:scale-[1.02]">
          <div className="flex items-center justify-between">
            <span className="text-sm text-slate-500">ROI</span>
            <span className="text-xs font-bold text-emerald-600">{roi === null ? "SEM DADOS" : "INDICADOR REGISTRADO"}</span>
          </div>
          <div className="text-3xl font-black text-slate-900 mt-1">{formatarPercentual(roi)}</div>
          <div className="text-xs text-slate-500 mt-1">{roi === null ? "Aguardando fonte validada" : "Série histórica não disponível"}</div>
        </div>

        {/* Margem */}
        <div className="rounded-3xl border border-emerald-100 bg-white p-6 shadow-sm transition-all duration-200 hover:scale-[1.02]">
          <div className="flex items-center justify-between">
            <span className="text-sm text-slate-500">Margem</span>
            <span className="text-xs font-bold text-emerald-600">{margem === null ? "SEM DADOS" : "INDICADOR REGISTRADO"}</span>
          </div>
          <div className="text-3xl font-black text-slate-900 mt-1">{formatarPercentual(margem)}</div>
          <div className="text-xs text-slate-500 mt-1">{margem === null ? "Aguardando fonte validada" : "Série histórica não disponível"}</div>
        </div>

        {/* EBITDA */}
        <div className="rounded-3xl border border-emerald-100 bg-white p-6 shadow-sm transition-all duration-200 hover:scale-[1.02]">
          <div className="flex items-center justify-between">
            <span className="text-sm text-slate-500">EBITDA</span>
            <span className="text-xs font-bold text-slate-500">{ebitda === null ? "SEM DADO" : "VALOR REGISTRADO"}</span>
          </div>
          <div className="text-3xl font-black text-slate-900 mt-1">{formatarMoeda(ebitda)}</div>
          <div className="text-xs text-slate-500 mt-1">EBITDA não é inferido a partir do resultado operacional.</div>
        </div>

        {/* Score π */}
        <div className="rounded-3xl border border-emerald-100 bg-white p-6 shadow-sm transition-all duration-200 hover:scale-[1.02]">
          <div className="flex items-center justify-between">
            <span className="text-sm text-slate-500">Score π</span>
            <span className="text-xs font-bold text-emerald-600">{scorePi === null ? "SEM DADOS" : "SEM CLASSIFICAÇÃO"}</span>
          </div>
          <div className="text-3xl font-black text-slate-900 mt-1">{formatarNumero(scorePi)}</div>
          <div className="text-xs text-slate-500 mt-1">Fonte consolidada do Score π</div>
        </div>

        {/* Capital Score */}
        <div className="rounded-3xl border border-emerald-100 bg-white p-6 shadow-sm transition-all duration-200 hover:scale-[1.02]">
          <div className="flex items-center justify-between">
            <span className="text-sm text-slate-500">Capital Score</span>
            <span className="text-xs font-bold text-emerald-600">{capitalScore === null ? "SEM DADOS" : "SEM CLASSIFICAÇÃO"}</span>
          </div>
          <div className="text-3xl font-black text-emerald-700 mt-1">{formatarNumero(capitalScore)}</div>
          <div className="text-xs text-slate-500 mt-1">Fonte consolidada de Capital Score</div>
        </div>

        {/* Risco */}
        <div
          className={`rounded-3xl border p-6 shadow-sm transition-all duration-200 hover:scale-[1.02] ${
            risco === "BAIXO"
              ? "border-green-200 bg-green-50"
              : risco === "MODERADO"
                ? "border-yellow-200 bg-yellow-50"
                : risco === "ALTO" || risco === "CRÍTICO" || risco === "CRITICO"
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
              risco === "BAIXO"
                ? "text-green-600"
                : risco === "MODERADO"
                  ? "text-yellow-600"
                  : risco === "ALTO" || risco === "CRÍTICO" || risco === "CRITICO"
                    ? "text-red-600"
                    : "text-slate-500"
            }`}
          >
            {risco ?? "INDISPONÍVEL"}
          </div>
          <div className="text-xs text-slate-500 mt-1">Sem série histórica de risco</div>
        </div>
      </div>

      {/* RADAR FINANCEIRO 360° */}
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
                <Radar name="Valor registrado" dataKey="valor" stroke="#34D399" fill="#34D399" fillOpacity={0.3} />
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
          <div className="mt-4 flex min-h-48 items-center justify-center rounded-xl border border-dashed border-[#34D399]/20 px-5 text-center text-sm text-[#A7F3D0]/60">
            O radar exige pelo menos três indicadores válidos. Métricas ausentes não são preenchidas com zero.
          </div>
        )}
      </div>

      {/* BOTÕES DE EXPORTAÇÃO E CONTAS */}
      <div className="flex flex-wrap gap-4">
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
    </section>
  );
}