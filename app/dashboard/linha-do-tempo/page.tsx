"use client";

import { useEffect, useMemo, useState } from "react";
import { useDashboard } from "../DashboardContext";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type HistoryRow = {
  mes: string;
  icbc: number | null;
  caixa_acumulado: number | null;
  divida_exigivel: number | null;
};

type TimelineResponse = {
  ok: boolean;
  status?: "available" | "empty";
  historico?: HistoryRow[];
  competencias?: number;
  note?: string;
  error?: string;
};

function monthLabel(value: string) {
  const date = new Date(`${value}T12:00:00-04:00`);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat("pt-BR", {
    month: "short",
    year: "2-digit",
    timeZone: "America/Cuiaba",
  }).format(date);
}

function currency(value: number | null) {
  if (value === null || !Number.isFinite(value)) return "—";
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 2,
  });
}

function metric(value: number | null | undefined, suffix = "", digits = 1) {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${value.toLocaleString("pt-BR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}${suffix}`;
}

export default function LinhaDoTempo() {
  const { data, loading: dashboardLoading, dashboardRefreshKey } = useDashboard();
  const [periodo, setPeriodo] = useState("12");
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sourceStatus, setSourceStatus] = useState<"available" | "empty" | "unavailable">("empty");
  const [sourceNote, setSourceNote] = useState("Consultando o histórico registrado da conta.");

  useEffect(() => {
    const controller = new AbortController();

    async function loadHistory() {
      setLoadingHistory(true);
      setError(null);

      try {
        const response = await fetch("/api/linha-do-tempo", {
          method: "GET",
          cache: "no-store",
          credentials: "include",
          signal: controller.signal,
        });

        const payload = (await response.json().catch(() => null)) as TimelineResponse | null;

        if (!response.ok || payload?.ok !== true) {
          throw new Error(payload?.error || "Não foi possível consultar o histórico.");
        }

        setHistory(Array.isArray(payload.historico) ? payload.historico : []);
        setSourceStatus(payload.status === "available" ? "available" : "empty");
        setSourceNote(payload.note || "Leitura concluída.");
      } catch (loadError) {
        if (controller.signal.aborted) return;
        setHistory([]);
        setSourceStatus("unavailable");
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Falha ao consultar o histórico."
        );
      } finally {
        if (!controller.signal.aborted) setLoadingHistory(false);
      }
    }

    void loadHistory();
    return () => controller.abort();
  }, [dashboardRefreshKey]);

  const filtered = useMemo(() => {
    const limit = Number.parseInt(periodo, 10);
    return history.slice(-limit).map((row) => ({
      ...row,
      competencia: monthLabel(row.mes),
    }));
  }, [history, periodo]);

  const currentMetrics = [
    { label: "Score π atual", value: metric(data?.score_pi, " pts", 1) },
    { label: "ROI atual", value: metric(data?.roi, "%", 1) },
    { label: "Margem atual", value: metric(data?.margem, "%", 1) },
    { label: "GMD atual", value: metric(data?.gmd, " kg/dia", 2) },
    { label: "Lotação atual", value: metric(data?.lotacao, " UA/ha", 2) },
    { label: "Capital Score atual", value: metric(data?.capital_score, " pts", 1) },
  ];

  const lastHistory = filtered.length > 0 ? filtered[filtered.length - 1] : null;

  if (dashboardLoading && loadingHistory) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center bg-[#0F2A1A]">
        <div className="animate-pulse text-[#A7F3D0]/60">
          Carregando a leitura histórica...
        </div>
      </div>
    );
  }

  return (
    <main className="min-h-screen space-y-8 bg-gradient-to-br from-[#0F2A1A] via-[#1A3F2A] to-[#0F2A1A] p-4 md:p-8">
      <div className="mx-auto max-w-7xl space-y-8">
        <header className="rounded-2xl border border-[#34D399]/20 bg-gradient-to-br from-[#1A3F2A]/90 to-[#0F2A1A] p-6 shadow-xl">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <div className="text-xs font-black uppercase tracking-[0.25em] text-[#34D399]">
                Histórico persistido • Equação Y
              </div>
              <h1 className="mt-2 text-2xl font-bold text-white">Linha do Tempo</h1>
              <p className="mt-2 text-sm text-[#A7F3D0]/60">
                Evolução financeira registrada da conta autenticada, sem séries estimadas.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <select
                className="rounded-xl border border-[#34D399]/20 bg-[#0F2A1A]/70 px-3 py-2 text-sm text-white"
                value={periodo}
                onChange={(event) => setPeriodo(event.target.value)}
              >
                <option value="3">3 competências</option>
                <option value="6">6 competências</option>
                <option value="12">12 competências</option>
              </select>
              <span className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold text-[#A7F3D0]">
                {sourceStatus === "available"
                  ? "HISTÓRICO DISPONÍVEL"
                  : sourceStatus === "empty"
                    ? "SEM HISTÓRICO"
                    : "FONTE INDISPONÍVEL"}
              </span>
            </div>
          </div>
        </header>

        <section className="space-y-3">
          <div>
            <h2 className="text-sm font-black uppercase tracking-[0.2em] text-[#34D399]">
              Snapshot atual
            </h2>
            <p className="mt-1 text-xs text-[#A7F3D0]/50">
              Indicadores atuais do Dashboard HUB. Não representam evolução histórica.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            {currentMetrics.map((item) => (
              <div key={item.label} className="rounded-2xl border border-[#34D399]/15 bg-[#1A3F2A]/60 p-4">
                <p className="text-xs text-[#A7F3D0]/50">{item.label}</p>
                <p className="mt-2 text-xl font-black text-white">{item.value}</p>
              </div>
            ))}
          </div>
        </section>

        {error && (
          <div className="rounded-xl border border-red-400/30 bg-red-400/10 p-4 text-sm text-red-100">
            {error}
          </div>
        )}

        {sourceStatus === "empty" && !loadingHistory && !error && (
          <section className="rounded-2xl border border-amber-300/30 bg-amber-300/10 p-5">
            <h2 className="font-bold text-amber-100">Ainda não há histórico ICBC para esta conta</h2>
            <p className="mt-2 text-sm leading-relaxed text-amber-100/80">
              A Linha do Tempo não fabrica competências nem varia indicadores artificialmente.
              Quando novos snapshots ICBC forem persistidos para esta conta, eles aparecerão aqui.
            </p>
          </section>
        )}

        {sourceStatus === "available" && (
          <>
            <div className="flex flex-wrap items-center gap-3 text-xs text-[#A7F3D0]/60">
              <span>{filtered.length} competência(s) exibida(s)</span>
              <span>•</span>
              <span>{history.length} competência(s) disponíveis na fonte</span>
              {lastHistory && (
                <>
                  <span>•</span>
                  <span>Última competência: {monthLabel(lastHistory.mes)}</span>
                </>
              )}
            </div>

            <section className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 p-6 shadow-xl">
              <div className="mb-4">
                <h2 className="text-lg font-bold text-white">ICBC registrado por competência</h2>
                <p className="mt-1 text-xs text-[#A7F3D0]/45">
                  Um snapshot por mês, usando o registro mais recente da competência.
                </p>
              </div>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={filtered}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#2A5A3A" />
                    <XAxis dataKey="competencia" stroke="#A7F3D0" />
                    <YAxis stroke="#A7F3D0" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#1A3F2A",
                        borderColor: "#34D399",
                        borderRadius: "12px",
                        color: "#fff",
                      }}
                      formatter={(value) => metric(Number(value), "", 2)}
                    />
                    <Line type="monotone" dataKey="icbc" stroke="#34D399" name="ICBC" strokeWidth={3} dot={{ fill: "#34D399" }} connectNulls={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 p-6 shadow-xl">
              <div className="mb-4">
                <h2 className="text-lg font-bold text-white">Caixa acumulado e dívida exigível</h2>
                <p className="mt-1 text-xs text-[#A7F3D0]/45">
                  Valores registrados na fonte ICBC; não representam conciliação bancária.
                </p>
              </div>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={filtered}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#2A5A3A" />
                    <XAxis dataKey="competencia" stroke="#A7F3D0" />
                    <YAxis stroke="#A7F3D0" tickFormatter={(value) => currency(Number(value))} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#1A3F2A",
                        borderColor: "#34D399",
                        borderRadius: "12px",
                        color: "#fff",
                      }}
                      formatter={(value) => currency(Number(value))}
                    />
                    <Area type="monotone" dataKey="caixa_acumulado" stroke="#34D399" fill="#34D399" fillOpacity={0.16} name="Caixa acumulado" connectNulls={false} />
                    <Area type="monotone" dataKey="divida_exigivel" stroke="#FBBF24" fill="#FBBF24" fillOpacity={0.12} name="Dívida exigível" connectNulls={false} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="overflow-x-auto rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 p-5">
              <h2 className="mb-3 text-lg font-bold text-white">Competências registradas</h2>
              <table className="min-w-[640px] w-full text-sm">
                <thead>
                  <tr className="border-b border-[#34D399]/20 text-left text-xs text-[#A7F3D0]/50">
                    <th className="p-3">Mês</th>
                    <th className="p-3 text-right">ICBC</th>
                    <th className="p-3 text-right">Caixa acumulado</th>
                    <th className="p-3 text-right">Dívida exigível</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((row) => (
                    <tr key={row.mes} className="border-b border-[#34D399]/10 text-[#A7F3D0]/80">
                      <td className="p-3">{monthLabel(row.mes)}</td>
                      <td className="p-3 text-right">{metric(row.icbc, "", 2)}</td>
                      <td className="p-3 text-right">{currency(row.caixa_acumulado)}</td>
                      <td className="p-3 text-right">{currency(row.divida_exigivel)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </>
        )}

        {loadingHistory && (
          <p className="text-xs text-[#A7F3D0]/50">Atualizando a leitura histórica…</p>
        )}

        <p className="text-xs leading-relaxed text-[#A7F3D0]/40">
          Fonte: public.icbc_historico. {sourceNote}
        </p>
      </div>
    </main>
  );
}
