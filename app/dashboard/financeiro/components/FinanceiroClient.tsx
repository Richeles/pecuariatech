"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useState } from "react";
import { useDashboard } from "../../DashboardContext";
import UploadPlanilha from "../../components/UploadPlanilha";
import { acessoImportacaoFinanceira } from "@/app/lib/financeiro/acesso-importacao";
import {
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  ResponsiveContainer,
  Tooltip,
} from "recharts";

const ConciliacaoLocal = dynamic(() => import("./ConciliacaoLocal"), { ssr: false });

function leitura<T>(valor: number | null | undefined, formatar: (valor: number) => T): T | null {
  return typeof valor === "number" && Number.isFinite(valor) ? formatar(valor) : null;
}

export default function FinanceiroClient() {
  // ✅ Agora inclui dashboardRefreshKey para reagir a uploads de qualquer módulo
  const { data, loading, dashboardRefreshKey } = useDashboard();
  const [mostrarConciliacao, setMostrarConciliacao] = useState(false);
  const [statusPlano, setStatusPlano] = useState<unknown>(null);
  const acesso = acessoImportacaoFinanceira(statusPlano);

  const percentual = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1, style: "percent" });
  const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
  const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  const risco = data?.risco_estrutural?.trim();
  const metricas = [
    { titulo: "Resultado/receita", valor: leitura(data?.roi, valor => percentual.format(valor / 100)) },
    { titulo: "Margem", valor: leitura(data?.margem, valor => percentual.format(valor / 100)) },
    { titulo: "EBITDA", valor: leitura(data?.ebitda, valor => moeda.format(valor)) },
    { titulo: "Score π", valor: leitura(data?.score_pi, valor => decimal.format(valor)) },
    { titulo: "Capital Score", valor: leitura(data?.capital_score, valor => decimal.format(valor)) },
    {
      titulo: "Risco estrutural",
      valor: risco && !["indeterminado", "indisponivel", "indisponível", "n/d", "sem_dados", "sem dados", "unknown"].includes(risco.toLowerCase())
        ? risco.replaceAll("_", " ")
        : null,
    },
  ];
  const radarData = [
    { pilar: "Resultado/receita", valor: leitura(data?.roi, valor => Math.min(valor / 10, 100)) },
    { pilar: "Margem", valor: leitura(data?.margem, valor => Math.min(valor, 100)) },
    { pilar: "Score π", valor: leitura(data?.score_pi, valor => valor) },
    { pilar: "Capital Score", valor: leitura(data?.capital_score, valor => valor) },
    { pilar: "GMD", valor: leitura(data?.gmd, valor => Math.min(valor * 80, 100)) },
    { pilar: "Lotação", valor: leitura(data?.lotacao, valor => Math.min(valor * 200, 100)) },
  ];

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
    <section className="min-h-screen space-y-8 bg-gradient-to-br from-[#0F2A1A] via-[#1A3F2A] to-[#0F2A1A] p-4 md:p-8" key={dashboardRefreshKey}>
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
      <div id="importacao-financeira" className="scroll-mt-8 space-y-4">
      <UploadPlanilha tipo="auto" formatosNura={acesso === "avancado"} onStatusPlano={setStatusPlano} />
      {acesso === "avancado" && <>
        <button type="button" aria-expanded={mostrarConciliacao} className="rounded-xl border border-emerald-400/30 bg-[#1A3F2A]/60 px-4 py-3 font-semibold text-emerald-200" onClick={() => setMostrarConciliacao(v => !v)}>{mostrarConciliacao ? "Fechar conferência (limpa a sessão)" : "Conferir NF-e e extratos bancários"}</button>
        {mostrarConciliacao && <ConciliacaoLocal />}
      </>}
      {acesso === "essencial" && <p className="text-xs text-emerald-100/80">Pré-conciliação fiscal e bancária disponível a partir do plano Profissional.</p>}
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        {metricas.map(({ titulo, valor }) => (
          <div key={titulo} className="rounded-3xl border border-[#34D399]/20 bg-[#1A3F2A] p-6 shadow-sm">
            <h2 className="text-sm font-semibold text-[#A7F3D0]">{titulo}</h2>
            <p className="mt-1 break-words text-2xl font-black text-white">{valor ?? "—"}</p>
            {valor === null && <p className="mt-1 text-xs text-[#A7F3D0]/80">Indicador indisponível</p>}
          </div>
        ))}
      </div>

      {/* RADAR FINANCEIRO 360° */}
      <div className="rounded-3xl border border-[#34D399]/20 bg-[#1A3F2A]/60 backdrop-blur-sm p-8 shadow-xl">
        <h3 className="text-sm font-black tracking-[0.25em] text-[#34D399]">📊 Radar Financeiro 360°</h3>
        <p className="mt-1 text-xs text-[#A7F3D0]/80">Visão integrada dos pilares financeiros e operacionais</p>
        {radarData.every(({ valor }) => valor !== null) ? <div className="h-64 mt-4">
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
        </div> : <p className="mt-4 text-sm text-emerald-100/80">Aguardando dados dos pilares para montar o radar.</p>}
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