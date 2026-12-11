"use client";

// KPIs CFO — EBITDA, Margem, Tendência
// Dados reais via APIs existentes

import { useEffect, useState } from "react";

type KPI = {
  ebitda: number | null;
  margem: number | null;
  tendencia: "alta" | "estavel" | "queda";
};

function finiteNumber(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function formatKpi(value: number | null, fractionDigits: number): string {
  return value === null
    ? "—"
    : value.toLocaleString("pt-BR", {
        minimumFractionDigits: fractionDigits,
        maximumFractionDigits: fractionDigits,
      });
}

export default function CFOIndicators() {
  const [kpi, setKpi] = useState<KPI | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function carregar() {
      try {
        const [ebitdaRes, tendenciaRes] = await Promise.all([
          fetch("/api/financeiro/ebitda", { credentials: "include" }),
          fetch("/api/financeiro/tendencia", { credentials: "include" }),
        ]);

        if (!ebitdaRes.ok || !tendenciaRes.ok) return;

        const ebitdaJson = await ebitdaRes.json();
        const tendenciaJson = await tendenciaRes.json();

        setKpi({
          ebitda: finiteNumber(ebitdaJson?.ebitda),
          margem: finiteNumber(ebitdaJson?.margem_percentual),
          tendencia:
            tendenciaJson?.tendencia === "alta" || tendenciaJson?.tendencia === "queda"
              ? tendenciaJson.tendencia
              : "estavel",
        });
      } catch {
        setKpi(null);
      } finally {
        setLoading(false);
      }
    }

    carregar();
  }, []);

  if (loading) {
    return <p className="text-sm text-gray-400">Carregando KPIs do CFO...</p>;
  }

  if (!kpi) {
    return <p className="text-sm text-gray-400">KPIs indisponíveis.</p>;
  }

  return (
    <section className="grid grid-cols-1 sm:grid-cols-3 gap-6">
      <Card
        titulo="EBITDA"
        valor={kpi.ebitda === null ? "—" : `R$ ${formatKpi(kpi.ebitda, 2)}`}
      />
      <Card
        titulo="Margem Operacional"
        valor={kpi.margem === null ? "—" : `${formatKpi(kpi.margem, 1)}%`}
      />
      <Card
        titulo="Tendência"
        valor={
          kpi.tendencia === "alta"
            ? "↑ Alta"
            : kpi.tendencia === "queda"
            ? "↓ Queda"
            : "→ Estável"
        }
        destaque
      />
    </section>
  );
}

function Card({
  titulo,
  valor,
  destaque,
}: {
  titulo: string;
  valor: string;
  destaque?: boolean;
}) {
  return (
    <div
      className={`rounded-xl p-5 border ${
        destaque
          ? "border-blue-500 bg-blue-900/20"
          : "border-white/10 bg-white/5"
      }`}
    >
      <p className="text-sm text-gray-300">{titulo}</p>
      <p className="text-2xl font-semibold text-white mt-2">{valor}</p>
    </div>
  );
}
