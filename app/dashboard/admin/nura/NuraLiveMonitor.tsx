"use client";

import { useCallback, useEffect, useState } from "react";

type ProbeStatus = "available" | "empty" | "partial" | "unavailable";
type Probe = {
  id: string;
  label: string;
  category: "database" | "runtime" | "observability" | "application";
  status: ProbeStatus;
  checkedAt: string;
  latencyMs: number | null;
  records: number | null;
  summary: string;
  evidence?: string;
};
type Report = {
  ok: true;
  generatedAt: string;
  refreshIntervalSeconds: number;
  overall: "operational" | "attention" | "unavailable";
  probes: Probe[];
  summary: { available: number; empty: number; partial: number; unavailable: number };
  deployment: { environment: string; branch: string | null; commit: string | null; host: string | null };
  notes: string[];
};

const statusLabel: Record<ProbeStatus, string> = {
  available: "Disponível",
  empty: "Sem registros",
  partial: "Parcial",
  unavailable: "Indisponível",
};
const statusStyle: Record<ProbeStatus, string> = {
  available: "border-emerald-200 bg-emerald-50 text-emerald-800",
  empty: "border-slate-200 bg-slate-50 text-slate-700",
  partial: "border-amber-200 bg-amber-50 text-amber-900",
  unavailable: "border-rose-200 bg-rose-50 text-rose-800",
};
const categoryLabel = {
  database: "Supabase",
  runtime: "Runtime",
  observability: "Observabilidade",
  application: "Aplicação",
};

export default function NuraLiveMonitor() {
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const response = await fetch("/api/admin/nura?mode=live", {
        method: "GET",
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok) {
        throw new Error(payload?.error || "Não foi possível atualizar o monitor.");
      }
      setReport(payload as Report);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha de comunicação com o monitor.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => { void load(); }, 30_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const checkedAt = report
    ? new Date(report.generatedAt).toLocaleString("pt-BR", { timeZone: "America/Cuiaba" })
    : "Aguardando primeira leitura";

  const overall = report?.overall;
  const overallLabel = overall === "operational"
    ? "Fontes consultadas sem falha"
    : overall === "attention"
      ? "Atenção: fontes parciais ou sem feed"
      : overall === "unavailable"
        ? "Há fontes indisponíveis"
        : "Consultando fontes";

  return (
    <section className="overflow-hidden rounded-3xl border border-[#234a35] bg-[#0e281c] text-white shadow-xl">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 bg-gradient-to-r from-[#153a27] via-[#17452d] to-[#1c5235] px-6 py-6">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.24em] text-emerald-200">NURA · Observabilidade executiva</p>
          <h2 className="mt-2 text-2xl font-black">Monitoramento ao vivo 360°</h2>
          <p className="mt-2 max-w-2xl text-sm text-emerald-50/75">
            Consultas somente leitura a cada 30 segundos. Cada fonte informa sua própria evidência, horário e latência de leitura.
          </p>
        </div>
        <div className="flex flex-col items-start gap-2 sm:items-end">
          <span className={`rounded-full border px-3 py-1.5 text-xs font-black ${overall === "operational" ? "border-emerald-200/30 bg-emerald-400/10 text-emerald-100" : overall === "unavailable" ? "border-rose-200/30 bg-rose-400/10 text-rose-100" : "border-amber-200/30 bg-amber-400/10 text-amber-100"}`}>
            {overallLabel}
          </span>
          <button
            type="button"
            onClick={() => void load(true)}
            disabled={loading || refreshing}
            className="rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-xs font-bold text-white hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {refreshing ? "Atualizando…" : "Atualizar agora"}
          </button>
          <span className="text-[10px] text-emerald-100/65">Última leitura: {checkedAt}</span>
        </div>
      </div>

      <div className="grid gap-3 border-b border-white/10 px-6 py-5 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Disponíveis", report?.summary.available ?? "—", "text-emerald-200"],
          ["Sem registros", report?.summary.empty ?? "—", "text-slate-200"],
          ["Parciais", report?.summary.partial ?? "—", "text-amber-200"],
          ["Indisponíveis", report?.summary.unavailable ?? "—", "text-rose-200"],
        ].map(([label, value, color]) => (
          <div key={label} className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
            <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-100/60">{label}</p>
            <p className={`mt-1 text-2xl font-black ${color}`}>{value}</p>
          </div>
        ))}
      </div>

      {error ? (
        <div className="mx-6 mt-5 rounded-xl border border-rose-300/30 bg-rose-400/10 p-4 text-sm text-rose-100">
          {error}
          <button type="button" onClick={() => void load(true)} className="ml-3 underline">Tentar novamente</button>
        </div>
      ) : null}

      <div className="grid gap-3 p-6 md:grid-cols-2 xl:grid-cols-3">
        {loading && !report ? (
          <p className="text-sm text-emerald-100/70">Consultando fontes executivas…</p>
        ) : report?.probes.map((probe) => (
          <article key={probe.id} className="rounded-2xl border border-white/10 bg-white/[0.045] p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[9px] font-black uppercase tracking-[0.18em] text-emerald-100/45">{categoryLabel[probe.category]}</p>
                <h3 className="mt-1 text-sm font-bold text-white">{probe.label}</h3>
              </div>
              <span className={`shrink-0 rounded-full border px-2 py-1 text-[9px] font-black uppercase tracking-wide ${statusStyle[probe.status]}`}>
                {statusLabel[probe.status]}
              </span>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-emerald-50/75">{probe.summary}</p>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-[10px] text-emerald-100/50">
              <span>{probe.latencyMs === null ? "latência n/d" : `${probe.latencyMs} ms de consulta`}</span>
              <span>{probe.records === null ? "total n/d" : `${probe.records.toLocaleString("pt-BR")} registro(s)`}</span>
            </div>
            {probe.evidence ? <p className="mt-2 break-words text-[9px] text-emerald-100/35">{probe.evidence}</p> : null}
          </article>
        ))}
      </div>

      {report ? (
        <div className="border-t border-white/10 px-6 py-4">
          <div className="grid gap-2 text-[10px] text-emerald-100/55 sm:grid-cols-3">
            <p>Ambiente: <strong className="text-emerald-50">{report.deployment.environment}</strong></p>
            <p>Branch: <strong className="text-emerald-50">{report.deployment.branch ?? "n/d"}</strong></p>
            <p>Commit: <strong className="text-emerald-50">{report.deployment.commit?.slice(0, 7) ?? "n/d"}</strong></p>
          </div>
          <div className="mt-4 space-y-1">
            {report.notes.map((note, index) => <p key={index} className="text-[10px] leading-relaxed text-emerald-100/45">• {note}</p>)}
          </div>
        </div>
      ) : null}
    </section>
  );
}
