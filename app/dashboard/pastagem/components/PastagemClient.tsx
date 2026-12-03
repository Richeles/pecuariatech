"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { useDashboard } from "../../DashboardContext";
import PastagemPiquetesTable from "./PastagemPiquetesTable";
import PastagemTriangulo360 from "./PastagemTriangulo360";

type Piquete = {
  id: string;
  numero: number | null;
  nome: string;
  pastagem_id: string;
  area_ha: number | string;
  tipo_pasto: string | null;
  capacidade_ua: number | string | null;
  status: string;
};

type Pastagem = {
  id: string;
  nome: string;
};

function num(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function fmt(value: number, digits = 1) {
  return value.toLocaleString("pt-BR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export default function PastagemClient() {
  const { dashboardRefreshKey, triggerDashboardRefresh } = useDashboard();
  const pathname = usePathname();
  const lang = pathname.startsWith("/es/") ? "es" : "pt";
  const clientSelectionHref = `/${lang}/dashboard/admin/usuarios`;

  const [piquetes, setPiquetes] = useState<Piquete[]>([]);
  const [pastagens, setPastagens] = useState<Pastagem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [needsClientSelection, setNeedsClientSelection] = useState(false);
  const [targetUserId, setTargetUserId] = useState("");

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError(null);
      setNeedsClientSelection(false);

      const selectedUserId =
        new URLSearchParams(window.location.search).get("user_id") ?? "";
      setTargetUserId(selectedUserId);
      const query = selectedUserId
        ? `?user_id=${encodeURIComponent(selectedUserId)}`
        : "";

      try {
        const res = await fetch(`/api/pastagem/piquetes${query}`, {
          cache: "no-store",
          credentials: "include",
        });

        const json = await res.json().catch(() => null);

        if (!res.ok || !json?.ok) {
          throw new Error(json?.error || "Falha ao carregar os piquetes.");
        }

        if (!active) return;

        setPiquetes(
          Array.isArray(json.data?.piquetes) ? json.data.piquetes : []
        );

        setPastagens(
          Array.isArray(json.data?.pastagens) ? json.data.pastagens : []
        );
      } catch (err) {
        if (active) {
          const message =
            err instanceof Error
              ? err.message
              : "Não foi possível conectar à API de pastagem.";
          setError(message);
          setNeedsClientSelection(
            message === "Selecione um cliente válido para acessar as pastagens."
          );
          setPiquetes([]);
          setPastagens([]);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    load();

    return () => {
      active = false;
    };
  }, [dashboardRefreshKey]);

  const metrics = useMemo(() => {
    let area = 0;
    let capacidade = 0;
    let ocupados = 0;
    let manutencao = 0;
    let disponiveis = 0;

    for (const piquete of piquetes) {
      area += num(piquete.area_ha);
      capacidade += num(piquete.capacidade_ua);

      const status = String(piquete.status ?? "").toLowerCase();

      if (status.includes("ocup")) {
        ocupados++;
      } else if (status.includes("manut")) {
        manutencao++;
      } else {
        disponiveis++;
      }
    }

    return {
      total: piquetes.length,
      area,
      capacidade,
      ocupados,
      manutencao,
      disponiveis,
      pastagens: pastagens.length,
    };
  }, [piquetes, pastagens]);

  const connectionStatus = loading
    ? "carregando"
    : needsClientSelection
      ? "aguardando_cliente"
      : error
        ? "indisponivel"
        : "sincronizado";

  const metricValue = (value: string) =>
    loading ? "..." : error ? "—" : value;

  const refresh = () => triggerDashboardRefresh();

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0F2A1A] via-[#1A3F2A] to-[#0F2A1A] p-4 md:p-8">
      <div className="mx-auto max-w-7xl space-y-8">

        {/* CABEÇALHO EXECUTIVO — PADRÃO REBANHO */}
        <section className="relative overflow-hidden rounded-3xl border border-[#34D399]/20 bg-gradient-to-br from-[#1A3F2A]/90 to-[#0F2A1A] p-6 shadow-2xl shadow-[#34D399]/5 md:p-10">
          <div className="absolute right-0 top-0 h-64 w-64 rounded-full bg-[#34D399]/10 blur-3xl" />
          <div className="absolute bottom-0 left-0 h-48 w-48 rounded-full bg-[#10B981]/10 blur-3xl" />

          <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-3xl">
              <div className="inline-flex rounded-full border border-emerald-400/20 bg-emerald-500/10 px-4 py-1.5 text-xs font-black tracking-[0.25em] text-emerald-200">
                ULTRA BIOLOGICAL COGNITIVE RUNTIME
              </div>

              <h1 className="mt-4 text-3xl font-black tracking-tight text-white md:text-5xl">
                Governança Cognitiva das Pastagens
              </h1>

              <p className="mt-3 text-[#A7F3D0]/70">
                Gestão territorial, forrageira e operacional integrada à
                estrutura PecuariaTech 360°.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 lg:w-[440px]">
              <div className="rounded-2xl border border-[#34D399]/20 bg-[#0F2A1A]/60 p-4 text-center">
                <div className="text-xs font-bold text-[#A7F3D0]/50">
                  PIQUETES
                </div>
                <div className="mt-1 text-3xl font-black text-white">
                  {metricValue(String(metrics.total))}
                </div>
              </div>

              <div className="rounded-2xl border border-[#34D399]/20 bg-[#0F2A1A]/60 p-4 text-center">
                <div className="text-xs font-bold text-[#A7F3D0]/50">
                  ÁREA REGISTRADA
                </div>
                <div className="mt-1 text-2xl font-black text-white">
                  {metricValue(`${fmt(metrics.area)} ha`)}
                </div>
              </div>

              <div className="rounded-2xl border border-[#34D399]/20 bg-[#0F2A1A]/60 p-4 text-center">
                <div className="text-xs font-bold text-[#A7F3D0]/50">
                  CAPACIDADE CADASTRADA
                </div>
                <div className="mt-1 text-2xl font-black text-white">
                  {metricValue(`${fmt(metrics.capacidade)} UA`)}
                </div>
              </div>

              <div className="rounded-2xl border border-[#34D399]/20 bg-[#0F2A1A]/60 p-4 text-center">
                <div className="text-xs font-bold text-[#A7F3D0]/50">
                  PASTAGENS VINCULADAS
                </div>
                <div className="mt-1 text-3xl font-black text-white">
                  {metricValue(String(metrics.pastagens))}
                </div>
              </div>
            </div>
          </div>

          <div className="relative z-10 mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#34D399]/10 pt-5">
            <span className="text-xs font-bold tracking-wider text-[#A7F3D0]/60">
              {loading
                ? "SINCRONIZANDO DADOS"
                : needsClientSelection
                  ? "AGUARDANDO SELEÇÃO DO CLIENTE"
                  : error
                    ? "API INDISPONÍVEL"
                    : "DADOS CARREGADOS DA API"}
            </span>

            {!needsClientSelection && (
              <Link
                href={`/dashboard/pastagem/piquetes/novo${targetUserId ? `?user_id=${encodeURIComponent(targetUserId)}` : ""}`}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#34D399] to-[#10B981] px-5 py-3 font-black text-[#0F2A1A] shadow-lg shadow-[#34D399]/20 transition hover:brightness-110"
              >
                + Novo Piquete
              </Link>
            )}
          </div>
        </section>

        {/* LEITURA OPERACIONAL REAL */}
        <section className="rounded-3xl border border-[#34D399]/10 bg-[#1A3F2A]/60 p-6 backdrop-blur-sm">
          <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
            <div>
              <div className="text-xs font-black tracking-[0.25em] text-[#A7F3D0]/50">
                CENTRO OPERACIONAL
              </div>
              <h2 className="mt-2 text-xl font-bold text-white">
                Distribuição dos piquetes
              </h2>
              <p className="mt-1 text-sm text-[#A7F3D0]/50">
                Contagem calculada a partir do status efetivamente registrado.
              </p>
            </div>

            <div className="text-xs text-[#A7F3D0]/40">
              Sem estimativas agronômicas artificiais
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-emerald-400/10 bg-[#0F2A1A]/50 p-4">
              <div className="text-xs font-bold text-[#A7F3D0]/50">
                DISPONÍVEIS
              </div>
              <div className="mt-2 text-3xl font-black text-emerald-300">
                {metricValue(String(metrics.disponiveis))}
              </div>
            </div>

            <div className="rounded-2xl border border-yellow-400/10 bg-[#0F2A1A]/50 p-4">
              <div className="text-xs font-bold text-[#A7F3D0]/50">
                OCUPADOS
              </div>
              <div className="mt-2 text-3xl font-black text-yellow-300">
                {metricValue(String(metrics.ocupados))}
              </div>
            </div>

            <div className="rounded-2xl border border-orange-400/10 bg-[#0F2A1A]/50 p-4">
              <div className="text-xs font-bold text-[#A7F3D0]/50">
                EM MANUTENÇÃO
              </div>
              <div className="mt-2 text-3xl font-black text-orange-300">
                {metricValue(String(metrics.manutencao))}
              </div>
            </div>
          </div>
        </section>

        {needsClientSelection ? (
          <div className="rounded-2xl border border-emerald-400/30 bg-emerald-400/10 p-6">
            <h2 className="font-bold text-emerald-200">
              Selecione um cliente para administrar a Pastagem
            </h2>
            <p className="mt-2 text-sm text-[#A7F3D0]/80">
              O Admin Master precisa escolher explicitamente a conta do produtor.
              Assim, as consultas e operações permanecem limitadas ao cliente selecionado.
            </p>
            <Link
              href={clientSelectionHref}
              className="mt-4 inline-flex rounded-xl bg-gradient-to-r from-[#34D399] to-[#10B981] px-5 py-3 font-black text-[#0F2A1A]"
            >
              Selecionar cliente
            </Link>
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-5">
            <div className="font-bold text-red-300">
              Não foi possível atualizar a Pastagem
            </div>
            <p className="mt-1 text-sm text-red-200/80">{error}</p>
            <button
              onClick={refresh}
              className="mt-3 rounded-lg border border-red-400/30 px-4 py-2 text-sm font-bold text-red-200 hover:bg-red-400/10"
            >
              Tentar novamente
            </button>
          </div>
        ) : null}

        {/* TABELA OPERACIONAL */}
        {!needsClientSelection && (
          <PastagemPiquetesTable
            piquetes={piquetes}
            pastagens={pastagens}
            loading={loading}
            onRefresh={refresh}
            targetUserId={targetUserId}
          />
        )}

        {/* TRIÂNGULO ESPELHADO 360 */}
        <PastagemTriangulo360 status={connectionStatus} />
      </div>
    </div>
  );
}