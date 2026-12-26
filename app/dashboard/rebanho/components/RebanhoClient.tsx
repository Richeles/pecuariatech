"use client";

import { useEffect, useMemo, useState } from "react";
import { useDashboard } from "../../DashboardContext";
import Link from "next/link";
import { usePathname } from "next/navigation";

import RebanhoSanidadePainel from "./RebanhoSanidadePainel";
import CadastroAnimal from "./CadastroAnimal";
import UploadPlanilha from "../../components/UploadPlanilha";
import RebanhoIntegracoesPanel from "./RebanhoIntegracoesPanel";

/* =========================================================
   TYPES
========================================================= */

type SensorMetricApi = {
  tipo: string;
  valor_texto: string | null;
  valor_numero: number | null;
  unidade: string | null;
  sensor_id: string | null;
  leitura_em: string | null;
  registrado_em: string | null;
  qualidade_dado: number | null;
};

type AnimalTelemetryApi = Partial<
  Record<"chip_rfid" | "peso" | "temperatura" | "gps", SensorMetricApi>
> & {
  outras?: SensorMetricApi[];
};

type ApiRow = {
  animal_id: string;
  animal_brinco: string | null;
  raca: string | null;
  sexo: string | null;
  peso: number | null;
  status: string | null;
  status_biologico: string | null;
  movimentacao_tipo: string | null;
  movimentacao_local: string | null;
  movimentacao_data_entrada: string | null;
  movimentacao_data_saida: string | null;
  telemetria?: AnimalTelemetryApi;
  engorda_association_status?: "available" | "not_included" | "error";
  engorda_atual?: {
    association_id: string;
    engorda_id: string;
    lote: string | null;
    data_entrada: string;
    peso_entrada_kg: number | string | null;
  } | null;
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

type AnimalUI = {
  animal_id: string;
  brinco: string;
  raca: string;
  sexo: string;
  peso: number | null;
  status_biologico: string;
  ultima_localizacao: string;
  telemetria: AnimalTelemetryApi;
  engorda_association_status?: "available" | "not_included" | "error";
  engorda_atual?: {
    association_id: string;
    engorda_id: string;
    lote: string | null;
    data_entrada: string;
    peso_entrada_kg: number | string | null;
  } | null;
};

function formatarDataHoraLeitura(value?: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("pt-BR");
}

function formatarLeituraNumerica(
  metric?: SensorMetricApi
): string {
  if (metric?.valor_numero === null || metric?.valor_numero === undefined) {
    return "—";
  }
  const value = metric.valor_numero.toLocaleString("pt-BR", {
    maximumFractionDigits: 2,
  });
  return metric.unidade ? `${value} ${metric.unidade}` : value;
}

/* =========================================================
   COMPONENT
========================================================= */

export default function RebanhoClient() {
  const { loading: dtoLoading, dashboardRefreshKey } = useDashboard();

  const [rows, setRows] = useState<ApiRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [sensorSourceStatus, setSensorSourceStatus] = useState<
    "loading" | "available" | "no_data" | "unavailable"
  >("loading");
  const [localRefreshKey, setLocalRefreshKey] = useState(0);
  const pathname = usePathname();
  const lang = pathname.startsWith("/es/") ? "es" : "pt";

  // dashboardRefreshKey já dispara a consulta abaixo; não incrementar uma segunda vez.

  useEffect(() => {
    let ativo = true;
    const controller = new AbortController();

    async function load() {
      setLoading(true);
      setErro(null);
      setSensorSourceStatus("loading");
      try {
        const res = await fetch("/api/rebanho", {
          cache: "no-store",
          credentials: "include",
          signal: controller.signal,
        });

        if (!res.ok) {
          if (ativo) setErro("Erro ao carregar dados do rebanho");
          return;
        }

        const json = await res.json().catch(() => null);
        if (!ativo) return;

        if (json?.ok && Array.isArray(json?.rows)) {
          setRows(json.rows);
          setSensorSourceStatus(
            json.sensor_source_status === "available"
              ? "available"
              : json.sensor_source_status === "unavailable"
                ? "unavailable"
                : "no_data"
          );
        } else {
          setRows([]);
          setSensorSourceStatus("unavailable");
        }

      } catch (e) {
        if (controller.signal.aborted) return;
        console.error("Erro fetch rebanho:", e);
        if (ativo) setErro("Falha de conexão com o servidor");
      } finally {
        if (ativo) setLoading(false);
      }
    }

    load();
    return () => { ativo = false; controller.abort(); };
  }, [dashboardRefreshKey, localRefreshKey]); // ← recarrega quando há novo upload

  const animals = useMemo<AnimalUI[]>(() => {
    if (!rows?.length) return [];

    const map = new Map<string, AnimalUI>();

    for (const r of rows) {
      if (!r?.animal_id) continue;
      if (!map.has(r.animal_id)) {
        map.set(r.animal_id, {
          animal_id: r.animal_id,
          brinco: r.animal_brinco ?? "—",
          raca: r.raca ?? "—",
          sexo: r.sexo ?? "—",
          peso: r.peso ?? null,
          status_biologico: r.status_biologico ?? "—",
          ultima_localizacao: r.movimentacao_local ?? "—",
          telemetria: r.telemetria ?? {},
          engorda_association_status: r.engorda_association_status,
          engorda_atual: r.engorda_atual ?? null,
        });
      }
    }

    return Array.from(map.values()).sort((a, b) =>
      a.brinco.localeCompare(b.brinco)
    );
  }, [rows]);

  const animaisComChipRfid = animals.filter(
    (animal) => Boolean(animal.telemetria.chip_rfid?.valor_texto)
  ).length;
  const animaisComLeituras = animals.filter((animal) => {
    const knownReadings = [
      animal.telemetria.chip_rfid,
      animal.telemetria.peso,
      animal.telemetria.temperatura,
      animal.telemetria.gps,
    ];
    return (
      knownReadings.some((metric) =>
        Boolean(
          metric &&
          (metric.leitura_em ||
            metric.registrado_em ||
            metric.valor_texto ||
            metric.valor_numero !== null)
        )
      ) || Boolean(animal.telemetria.outras?.length)
    );
  }).length;

  const filtered = useMemo(() => {
    if (!q.trim()) return animals;
    const term = q.toLowerCase();
    return animals.filter((a) =>
      [
        a.brinco,
        a.raca,
        a.sexo,
        a.status_biologico,
        a.ultima_localizacao,
        a.engorda_atual?.lote ?? "",
      ].join(" ")
        .toLowerCase()
        .includes(term)
    );
  }, [animals, q]);

  const resumo = useMemo(() => {
    if (!filtered.length) {
      return { total: 0, semLocalizacao: 0, semPeso: 0, machos: 0, femeas: 0, racasTop: [] };
    }

    let semLocalizacao = 0;
    let semPeso = 0;
    let machos = 0;
    let femeas = 0;
    const racas = new Map<string, number>();

    for (const a of filtered) {
      if (!a.ultima_localizacao || a.ultima_localizacao === "—") semLocalizacao++;
      if (a.peso == null) semPeso++;

      const sx = a.sexo.toLowerCase();
      if (sx.includes("macho")) machos++;
      if (sx.includes("fêmea") || sx.includes("femea")) femeas++;

      const r = a.raca.trim();
      racas.set(r, (racas.get(r) ?? 0) + 1);
    }

    const racasTop = Array.from(racas.entries())
      .filter(([nome]) => nome && nome !== "—")
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([nome, qtd]) => ({ nome, qtd }));

    return { total: filtered.length, semLocalizacao, semPeso, machos, femeas, racasTop };
  }, [filtered]);

  if (loading || dtoLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh] bg-[#0F2A1A]">
        <div className="animate-pulse text-[#A7F3D0]/60">Carregando dados do rebanho...</div>
      </div>
    );
  }

  if (erro) {
    return (
      <div className="flex items-center justify-center min-h-[60vh] bg-[#0F2A1A] p-6">
        <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-8 text-center">
          <p className="text-red-400">{erro}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0F2A1A] via-[#1A3F2A] to-[#0F2A1A] p-4 md:p-8">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* PAINEL OPERACIONAL DO REBANHO */}
        <section className="relative overflow-hidden rounded-3xl border border-[#34D399]/20 bg-gradient-to-br from-[#1A3F2A]/90 to-[#0F2A1A] p-6 shadow-2xl shadow-[#34D399]/5 md:p-9">
          <div className="absolute right-0 top-0 h-64 w-64 rounded-full bg-[#34D399]/10 blur-3xl" />
          <div className="relative z-10">
            <div className="inline-flex rounded-full border border-emerald-400/20 bg-emerald-500/10 px-4 py-1.5 text-xs font-black tracking-[0.25em] text-emerald-200">
              GESTÃO OPERACIONAL · REBANHO
            </div>
            <h1 className="mt-4 text-3xl font-black tracking-tight text-white md:text-5xl">
              Gestão do Rebanho
            </h1>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#D7EADD]">
              Cadastro, rastreabilidade, pesagens, sensores, movimentações e histórico individual.
              A análise preventiva da NURA possui painel próprio.
            </p>
            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-[#34D399]/20 bg-[#0F2A1A]/60 p-4">
                <p className="text-xs font-bold uppercase tracking-wide text-[#BFE0C8]">Animais cadastrados</p>
                <p className="mt-2 text-3xl font-black text-white">{animals.length}</p>
              </div>
              <div className="rounded-2xl border border-[#34D399]/20 bg-[#0F2A1A]/60 p-4">
                <p className="text-xs font-bold uppercase tracking-wide text-[#BFE0C8]">Machos</p>
                <p className="mt-2 text-3xl font-black text-white">{resumo.machos}</p>
              </div>
              <div className="rounded-2xl border border-[#34D399]/20 bg-[#0F2A1A]/60 p-4">
                <p className="text-xs font-bold uppercase tracking-wide text-[#BFE0C8]">Fêmeas</p>
                <p className="mt-2 text-3xl font-black text-white">{resumo.femeas}</p>
              </div>
            </div>
          </div>
        </section>

        <section className="flex flex-col gap-4 rounded-3xl border border-[#7d9f86] bg-[#d1ddd3] p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="max-w-3xl">
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#28553b]">
              Inteligência preventiva
            </p>
            <h2 className="mt-1 text-xl font-black text-[#102d1e] sm:text-2xl">
              NURA Preventiva 360°
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#294a35]">
              Painel exclusivo para vacinação, sanidade, clima, manejo, GMD e
              pendências, baseado nos registros e nas fontes configuradas para a fazenda.
            </p>
            <ul className="mt-3 space-y-1 text-sm font-medium text-[#173c29]">
              {animals.length === 0 && <li>Nenhum animal disponível para análise.</li>}
              {animals.length > 0 && <li>Conferir identificação ou peso cadastrado em {animals.filter(a =>
                !a.brinco.trim() || a.brinco === "—" || !(Number(a.peso) > 0)).length} de {animals.length} animais.</li>}
              {animals.some(a => a.engorda_association_status === "error") &&
                <li>Consulta de vínculos da Engorda indisponível.</li>}
              {animals.some(a => a.engorda_association_status === "available") && <li>
                {animals.filter(a => a.engorda_association_status === "available" && a.engorda_atual).length} com etapa de Engorda ativa.
                Confira os vínculos dos animais destinados à terminação.
              </li>}
            </ul>
          </div>
          <Link
            href={`/dashboard/rebanho/nura?lang=${lang}`}
            className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl bg-[#102c20] px-5 py-3 text-sm font-black text-white shadow-sm transition hover:bg-[#1d4931] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2f7950] focus-visible:ring-offset-2"
          >
            Abrir NURA Rebanho →
          </Link>
        </section>

        <Link href="/dashboard/pastagem#planejamento-regional" className="inline-flex rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 font-semibold text-emerald-100 hover:bg-emerald-500/20">
          Planejamento regional do rebanho · pastagem, recria e carcaça
        </Link>

        {/* Motor π grava em animais, a fonte lida pelo endpoint /api/rebanho. */}        {/* Motor π grava em animais, a fonte lida pelo endpoint /api/rebanho. */}
        <UploadPlanilha tipo="rebanho" />

        {/* CADASTRO ANIMAL */}
        <div id="cadastro-animal"><CadastroAnimal key={localRefreshKey} /></div>

        {/* SANIDADE */}
        <div id="sanidade-animal">
        <RebanhoSanidadePainel
          key={localRefreshKey}
          total={resumo.total}
          semLocalizacao={resumo.semLocalizacao}
          semPeso={resumo.semPeso}
          machos={resumo.machos}
          femeas={resumo.femeas}
          racasTop={resumo.racasTop}
        />
        </div>

        {/* BRINCOS RFID E SENSORES — leitura somente de animal_dados */}
        <section
          aria-labelledby="rebanho-sensores-title"
          className="rounded-3xl border border-[#34D399]/15 bg-[#0F2A1A]/70 p-6 md:p-8"
        >
          <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
            <div>
              <div className="text-xs font-black tracking-[0.25em] text-[#34D399]">
                RASTREABILIDADE ELETRÔNICA
              </div>
              <h2
                id="rebanho-sensores-title"
                className="mt-2 text-2xl font-black text-white"
              >
                Brincos RFID e Sensores
              </h2>
              <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#A7F3D0]/65">
                Últimas leituras registradas no Supabase por animal. O RFID identifica
                o animal; peso, GPS, temperatura e métricas adicionais dependem dos
                sensores e do gateway utilizados.
              </p>
            </div>
            <span
              className={`inline-flex w-fit rounded-full border px-3 py-1 text-xs font-bold ${
                sensorSourceStatus === "available"
                  ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-200"
                  : sensorSourceStatus === "unavailable"
                    ? "border-amber-400/30 bg-amber-500/10 text-amber-200"
                    : "border-white/10 bg-white/5 text-[#A7F3D0]/70"
              }`}
              role="status"
            >
              {sensorSourceStatus === "available"
                ? "Leituras encontradas"
                : sensorSourceStatus === "unavailable"
                  ? "Fonte de leituras indisponível"
                  : sensorSourceStatus === "loading"
                    ? "Consultando sensores"
                    : "Aguardando primeira leitura"}
            </span>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-[#34D399]/10 bg-[#1A3F2A]/50 p-4">
              <div className="text-xs uppercase tracking-wider text-[#A7F3D0]/50">
                Animais cadastrados
              </div>
              <div className="mt-2 text-3xl font-black text-white">{animals.length}</div>
            </div>
            <div className="rounded-2xl border border-[#34D399]/10 bg-[#1A3F2A]/50 p-4">
              <div className="text-xs uppercase tracking-wider text-[#A7F3D0]/50">
                Chips RFID identificados
              </div>
              <div className="mt-2 text-3xl font-black text-white">{animaisComChipRfid}</div>
            </div>
            <div className="rounded-2xl border border-[#34D399]/10 bg-[#1A3F2A]/50 p-4">
              <div className="text-xs uppercase tracking-wider text-[#A7F3D0]/50">
                Animais com telemetria
              </div>
              <div className="mt-2 text-3xl font-black text-white">{animaisComLeituras}</div>
            </div>
          </div>

          {sensorSourceStatus === "unavailable" ? (
            <p className="mt-5 rounded-xl border border-amber-400/20 bg-amber-500/5 p-4 text-sm text-amber-100">
              Não foi possível consultar as leituras eletrônicas. O cadastro e a
              consulta dos animais continuam disponíveis.
            </p>
          ) : sensorSourceStatus === "no_data" ? (
            <p className="mt-5 rounded-xl border border-white/10 bg-white/5 p-4 text-sm text-[#A7F3D0]/75">
              Nenhuma leitura de RFID, peso, temperatura, GPS ou outra métrica foi
              registrada para os animais desta fazenda. Os três animais continuam
              cadastrados; a aquisição eletrônica ainda não enviou eventos para esta fazenda.
            </p>
          ) : (
            <div className="mt-5 overflow-x-auto rounded-2xl border border-[#34D399]/10">
              <table className="w-full min-w-[820px] text-sm">
                <thead className="bg-[#1A3F2A]/70">
                  <tr>
                    <th className="p-3 text-left text-xs uppercase tracking-wider text-[#A7F3D0]/55">Brinco</th>
                    <th className="p-3 text-left text-xs uppercase tracking-wider text-[#A7F3D0]/55">Chip RFID</th>
                    <th className="p-3 text-left text-xs uppercase tracking-wider text-[#A7F3D0]/55">Peso sensor</th>
                    <th className="p-3 text-left text-xs uppercase tracking-wider text-[#A7F3D0]/55">Temperatura</th>
                    <th className="p-3 text-left text-xs uppercase tracking-wider text-[#A7F3D0]/55">GPS</th>
                    <th className="p-3 text-left text-xs uppercase tracking-wider text-[#A7F3D0]/55">Outras métricas</th>
                    <th className="p-3 text-left text-xs uppercase tracking-wider text-[#A7F3D0]/55">Leitor / sensor</th>
                    <th className="p-3 text-left text-xs uppercase tracking-wider text-[#A7F3D0]/55">Última leitura / registro</th>
                  </tr>
                </thead>
                <tbody>
                  {animals.map((animal) => {
                    const telemetry = animal.telemetria;
                    const readings = [
                      telemetry.chip_rfid,
                      telemetry.peso,
                      telemetry.temperatura,
                      telemetry.gps,
                      ...(telemetry.outras ?? []),
                    ].filter((metric): metric is SensorMetricApi => Boolean(metric));
                    const latestRead = readings
                      .map((metric) => metric.leitura_em ?? metric.registrado_em)
                      .filter((value): value is string => Boolean(value))
                      .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0];
                    const sensorIds = Array.from(
                      new Set(
                        readings
                          .map((metric) => metric.sensor_id)
                          .filter((value): value is string => Boolean(value))
                      )
                    );

                    return (
                      <tr key={animal.animal_id} className="border-t border-[#34D399]/10">
                        <td className="p-3 font-bold text-white">{animal.brinco}</td>
                        <td className="p-3 text-[#A7F3D0]/80">
                          <div>{telemetry.chip_rfid?.valor_texto ?? "—"}</div>
                          {telemetry.chip_rfid?.sensor_id ? (
                            <div className="mt-1 text-[10px] text-[#A7F3D0]/45">
                              Leitor: {telemetry.chip_rfid.sensor_id}
                            </div>
                          ) : null}
                        </td>
                        <td className="p-3 text-[#A7F3D0]/80">{formatarLeituraNumerica(telemetry.peso)}</td>
                        <td className="p-3 text-[#A7F3D0]/80">{formatarLeituraNumerica(telemetry.temperatura)}</td>
                        <td className="p-3 text-[#A7F3D0]/80">{telemetry.gps?.valor_texto ?? "—"}</td>
                        <td className="p-3 text-xs text-[#A7F3D0]/75">
                          {telemetry.outras?.length ? (
                            <div className="space-y-1">
                              {telemetry.outras.map((metric) => (
                                <div key={metric.tipo}>
                                  <span className="font-semibold text-white">{metric.tipo}:</span>{" "}
                                  {metric.valor_numero !== null
                                    ? metric.valor_numero.toLocaleString("pt-BR", { maximumFractionDigits: 2 })
                                    : metric.valor_texto ?? "—"}
                                  {metric.unidade ? ` ${metric.unidade}` : ""}
                                </div>
                              ))}
                            </div>
                          ) : "—"}
                        </td>
                        <td className="p-3 text-xs text-[#A7F3D0]/60">
                          {sensorIds.length ? sensorIds.join(", ") : "—"}
                        </td>
                        <td className="p-3 text-xs text-[#A7F3D0]/60">
                          {formatarDataHoraLeitura(latestRead)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <RebanhoIntegracoesPanel
          animals={animals.map((animal) => ({
            animal_id: animal.animal_id,
            brinco: animal.brinco,
          }))}
          onUpdated={() => setLocalRefreshKey((current) => current + 1)}
        />

        {/* TABELA EXECUTIVA */}
        <div className="rounded-3xl border border-[#34D399]/10 bg-[#1A3F2A]/60 backdrop-blur-sm overflow-hidden">
          <div className="flex flex-col gap-4 p-6 md:flex-row md:items-center md:justify-between border-b border-[#34D399]/10">
            <div>
              <div className="text-xl font-bold text-white">Rebanho Inteligente</div>
              <div className="text-sm text-[#A7F3D0]/40">Rastreabilidade biológica • Brincos inteligentes • Governança operacional</div>
            </div>
            <div className="w-full md:w-80">
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Buscar animal, raça, status..."
                className="w-full rounded-xl border border-[#34D399]/20 bg-[#0F2A1A]/70 px-4 py-2.5 text-sm text-white placeholder-[#A7F3D0]/40 focus:outline-none focus:ring-2 focus:ring-[#34D399]/60"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#0F2A1A]/50">
                <tr>
                  <th className="p-4 text-left text-xs font-black uppercase tracking-wider text-[#A7F3D0]/50">Brinco</th>
                  <th className="p-4 text-left text-xs font-black uppercase tracking-wider text-[#A7F3D0]/50">Raça</th>
                  <th className="p-4 text-left text-xs font-black uppercase tracking-wider text-[#A7F3D0]/50">Sexo</th>
                  <th className="p-4 text-right text-xs font-black uppercase tracking-wider text-[#A7F3D0]/50">Peso</th>
                  <th className="p-4 text-left text-xs font-black uppercase tracking-wider text-[#A7F3D0]/50">Status</th>
                  <th className="p-4 text-left text-xs font-black uppercase tracking-wider text-[#A7F3D0]/50">Localização</th>
                  <th className="p-4 text-left text-xs font-black uppercase tracking-wider text-[#A7F3D0]/50">Engorda atual</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((a) => (
                  <tr key={a.animal_id} className="border-t border-[#34D399]/5 hover:bg-[#34D399]/5 transition-colors">
                    <td className="p-4 font-bold text-white">{a.brinco}</td>
                    <td className="p-4 text-[#A7F3D0]/80">{a.raca}</td>
                    <td className="p-4 text-[#A7F3D0]/80">{a.sexo}</td>
                    <td className="p-4 text-right font-semibold text-white">{a.peso ?? "—"} kg</td>
                    <td className="p-4">
                      <span className="inline-flex rounded-full border border-[#34D399]/20 bg-[#34D399]/10 px-3 py-1 text-xs font-black tracking-wider text-[#34D399]">
                        {a.status_biologico}
                      </span>
                    </td>
                    <td className="p-4 text-[#A7F3D0]/60">{a.ultima_localizacao}</td>
                    <td className="p-4">
                      {a.engorda_association_status === "available" ? (
                        a.engorda_atual ? (
                          <Link prefetch={false}
                            href={`/dashboard/engorda/nutricao?lote=${encodeURIComponent(a.engorda_atual.engorda_id)}#nura-zootecnica-evidencias`}
                            className="inline-flex rounded-full border border-[#83C783]/25 bg-[#83C783]/10 px-3 py-1 text-xs font-semibold text-[#B9E3B6] underline"
                            title="Abrir ficha do lote na NURA (conforme acesso do plano)">
                            {a.engorda_atual.lote || "Etapa ativa"}
                            {!(Number(a.engorda_atual.peso_entrada_kg) > 0) && " · Conferir peso de entrada"}
                          </Link>
                        ) : (
                          <span className="text-xs text-[#A7F3D0]/45">Sem etapa ativa</span>
                        )
                      ) : a.engorda_association_status === "not_included" ? (
                        <span className="text-xs text-[#A7F3D0]/35">Fora do plano</span>
                      ) : (
                        <span className="text-xs text-[#A7F3D0]/35">Indisponível</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}