"use client";

import { useCallback, useEffect, useState } from "react";
import CentroCognitivoRebanho from "./cognitivo/CentroCognitivoRebanho";

type RuntimeAI = {
  ok?: boolean;
  nura_preventiva?: Record<string, unknown> | null;
  runtime_online?: boolean;
  runtime_status?: string;
  executivo?: string;
  operacional?: string;
  tatico?: string;
  decisao_recomendada?: string;
  advisory?: string[];
  diagnostico?: {
    score_biologico?: number | null;
    risco?: string | null;
    compliance?: number | null;
    pressao?: number | null;
    temperatura?: number | null;
    sanidade?: number | null;
    peso?: number | null;
    ganho?: number | null;
    diagnostico_completo?: boolean;
    metricas_pendentes?: string[];
    metricas_disponiveis?: string[];
  } | null;
  resumo_operacional?: {
    gmd_records_without_validated_unit?: number;
    gmd_medido_kg_dia?: number | null;
    gmd_medido_amostras?: number;
    gmd_medido_associacoes?: number;
    gmd_medido_status?: "available" | "not_included" | "unavailable" | "pending_valid_weights" | "pending_associations";
  };
};

type EngordaApiRow = {
  id: string;
  lote: string | null;
  peso_inicial: number | string | null;
  peso_final: number | string | null;
  data_inicio: string | null;
  data_fim: string | null;
  duracao_dias: number | null;
};

type LoadState = "loading" | "available" | "unavailable";

export default function NuraRebanhoDashboardClient() {
  const [runtimeAI, setRuntimeAI] = useState<RuntimeAI | null>(null);
  const [engordaRows, setEngordaRows] = useState<EngordaApiRow[]>([]);
  const [engordaStatus, setEngordaStatus] = useState<
    "loading" | "available" | "not_included" | "error"
  >("loading");
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const refresh = useCallback(() => {
    setRefreshKey((current) => current + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function load() {
      setLoadState("loading");
      setError(null);
      setEngordaStatus("loading");

      const [nuraResult, engordaResult] = await Promise.allSettled([
        fetch("/api/ai/rebanho", {
          method: "GET",
          cache: "no-store",
          credentials: "include",
          signal: controller.signal,
          headers: { Accept: "application/json" },
        }),
        fetch("/api/engorda", {
          method: "GET",
          cache: "no-store",
          credentials: "include",
          signal: controller.signal,
          headers: { Accept: "application/json" },
        }),
      ]);

      if (!active || controller.signal.aborted) return;

      if (nuraResult.status === "fulfilled" && nuraResult.value.ok) {
        const payload = await nuraResult.value.json().catch(() => null);
        if (!active) return;
        setRuntimeAI(payload && typeof payload === "object" ? payload : null);
        setLoadState(payload?.nura_preventiva ? "available" : "unavailable");
        if (!payload?.nura_preventiva) {
          setError(
            "O motor respondeu, mas não retornou o contexto preventivo nesta consulta."
          );
        }
      } else {
        setRuntimeAI(null);
        setLoadState("unavailable");
        setError(
          nuraResult.status === "fulfilled"
            ? `A NURA Rebanho respondeu com HTTP ${nuraResult.value.status}.`
            : "Não foi possível consultar o Motor Rebanho."
        );
      }

      if (engordaResult.status === "fulfilled") {
        const response = engordaResult.value;
        if (response.status === 401 || response.status === 403) {
          setEngordaRows([]);
          setEngordaStatus("not_included");
        } else if (!response.ok) {
          setEngordaRows([]);
          setEngordaStatus("error");
        } else {
          const payload = await response.json().catch(() => null);
          if (!active) return;
          if (payload?.ok && Array.isArray(payload.rows)) {
            setEngordaRows(payload.rows as EngordaApiRow[]);
            setEngordaStatus("available");
          } else {
            setEngordaRows([]);
            setEngordaStatus("error");
          }
        }
      } else {
        setEngordaRows([]);
        setEngordaStatus("error");
      }
    }

    void load();

    return () => {
      active = false;
      controller.abort();
    };
  }, [refreshKey]);

  return (
    <div className="space-y-4">
      <section
        id="nura-rebanho-overview"
        className="overflow-hidden rounded-[28px] border border-[#527b60] bg-[radial-gradient(circle_at_85%_15%,rgba(73,145,101,0.45),transparent_34%),linear-gradient(120deg,#102b20_0%,#18452f_55%,#24583d_100%)] px-6 py-7 text-white shadow-sm sm:px-8"
      >
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.22em] text-[#d6f0dc]">
              NURA · Sanidade · Clima · Vacinação
            </p>
            <h1 className="mt-3 text-3xl font-black tracking-tight text-white sm:text-4xl">
              NURA Preventiva 360°
            </h1>
            <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[#e5f1e8]">
              Central de acompanhamento sanitário e preventivo do rebanho, com
              evidências por animal, calendário oficial, clima da propriedade e
              lacunas de dados.
            </p>
          </div>
          <button
            type="button"
            onClick={refresh}
            disabled={loadState === "loading"}
            className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/10 px-5 py-3 text-sm font-black text-white transition hover:bg-white/20 disabled:cursor-wait disabled:opacity-60"
          >
            {loadState === "loading" ? "Atualizando..." : "Atualizar análise"}
          </button>
        </div>
        <div className="mt-5 flex flex-wrap gap-2 text-[10px] font-black tracking-[0.12em]">
          <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1.5">
            {runtimeAI?.runtime_online === true ? "MOTOR π ONLINE" : "MOTOR π — STATUS NÃO CONFIRMADO"}
          </span>
          <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1.5">
            {runtimeAI?.nura_preventiva && typeof runtimeAI.nura_preventiva === "object"
              ? (runtimeAI.nura_preventiva as { status?: string }).status ?? "ANÁLISE PARCIAL"
              : "AGUARDANDO EVIDÊNCIAS"}
          </span>
          <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1.5">
            CONSULTA SOMENTE PELAS APIs EXISTENTES
          </span>
        </div>
      </section>

      {loadState === "loading" && (
        <div
          role="status"
          className="rounded-2xl border border-[#c5d8c9] bg-[#eaf2eb] p-5 text-sm font-medium text-[#31543b]"
        >
          Consultando registros do Rebanho, histórico sanitário, clima e Motor π...
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm leading-relaxed text-amber-950"
        >
          {error} Os cadastros e os históricos continuam disponíveis nas APIs
          próprias; esta análise não substitui os registros oficiais.
        </div>
      )}

      <CentroCognitivoRebanho
        key={refreshKey}
        diagnostico={runtimeAI?.diagnostico}
        advisory={runtimeAI?.advisory ?? []}
        decisao={runtimeAI?.decisao_recomendada}
        runtimeOnline={runtimeAI?.runtime_online}
        runtimeStatus={runtimeAI?.runtime_status}
        nuraPreventiva={
          (runtimeAI?.nura_preventiva as never) ?? null
        }
        gmdRecordsWithoutValidatedUnit={
          runtimeAI?.resumo_operacional?.gmd_records_without_validated_unit ?? null
        }
        measuredGmdKgDay={runtimeAI?.resumo_operacional?.gmd_medido_kg_dia ?? null}
        measuredGmdSamples={runtimeAI?.resumo_operacional?.gmd_medido_amostras ?? 0}
        measuredGmdAssociations={runtimeAI?.resumo_operacional?.gmd_medido_associacoes ?? 0}
        measuredGmdStatus={runtimeAI ? runtimeAI.resumo_operacional?.gmd_medido_status ?? "pending_associations" : "loading"}
        engordaRows={engordaRows}
        engordaStatus={engordaStatus}
        onRefresh={refresh}
      />

      <section className="rounded-2xl border border-[#c5d8c9] bg-[#eaf2eb] p-4 text-xs leading-relaxed text-[#405c48] sm:p-5">
        <strong className="text-[#173b27]">Como interpretar esta análise:</strong>{" "}
        a NURA organiza registros, aplica regras preventivas e apresenta fontes
        identificáveis. Ausência de registro não comprova ausência de vacinação,
        doença ou tratamento. Suspeitas clínicas, diagnóstico, prescrição e
        decisões sanitárias devem ser avaliadas pelo médico-veterinário
        responsável e pelo Serviço Veterinário Oficial quando aplicável.
      </section>
    </div>
  );
}
