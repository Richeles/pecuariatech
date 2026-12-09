"use client";

import { useEffect, useMemo, useState } from "react";
import { useDashboard } from "../../DashboardContext";

import RebanhoSanidadePainel from "./RebanhoSanidadePainel";
import CentroCognitivoRebanho from "./cognitivo/CentroCognitivoRebanho";
import CadastroAnimal from "./CadastroAnimal";
import UploadPlanilha from "../../components/UploadPlanilha";

/* =========================================================
   TYPES
========================================================= */

type PreventiveAlert = {
  id: string;
  level: "info" | "attention" | "critical";
  title: string;
  message: string;
  action: string;
  confidence: "high" | "partial";
  source_name?: string | null;
  source_url?: string | null;
  source_date?: string | null;
};

type NuraPreventiva = {
  version?: string;
  records?: {
    animals?: Array<{ animal_id: string; brinco: string | null; lote: string | null; sexo: string | null; data_nascimento: string | null }>;
    brucellosis_candidates?: Array<{
      animal_id: string | null;
      brinco: string | null;
      lote: string | null;
      data_nascimento: string;
      idade_meses: number;
      status_registro: "registro_localizado_na_janela" | "registro_localizado_data_indeterminada" | "registro_localizado_fora_da_janela" | "sem_registro_localizado";
      registros_brucelose: Array<{
        imunogeno: string | null;
        data_aplicacao: string | null;
        lote_imunogeno: string | null;
        responsavel_tecnico: string | null;
        idade_na_aplicacao_meses: number | null;
      }>;
    }>;
    vaccinations?: Array<{ animal_id: string | null; brinco: string | null; lote: string | null; tipo: string | null; descricao: string | null; data_aplicacao: string | null; imunogeno: string | null; lote_imunogeno: string | null; responsavel_tecnico: string | null; proxima_dose: string | null }>;
    generic_vaccination_dates?: Array<{ animal_id: string; brinco: string | null; lote: string | null; data_vacina: string; data_nascimento: string | null; imunogeno_identificado: boolean }>;
    treatments?: Array<{ animal_id: string | null; brinco: string | null; lote: string | null; tipo: string | null; descricao: string | null; data_aplicacao: string | null; imunogeno: string | null; lote_imunogeno: string | null; responsavel_tecnico: string | null; proxima_dose: string | null }>;
    sanitary_events?: Array<{ animal_id: string | null; brinco: string | null; lote: string | null; tipo: string | null; descricao: string | null; data_evento: string | null }>;
    management?: {
      animals_with_paddock_label?: Array<{ animal_id: string; brinco: string | null; lote: string | null; piquete_informado: string; nome_correspondente_no_cadastro: string | null; correspondencia_exata_por_nome: boolean; area_ha: number | string | null; capacidade_ua: number | string | null }>;
      animals_without_paddock_label?: Array<{ animal_id: string; brinco: string | null; lote: string | null }>;
      animals_with_paddock_label_total?: number;
      animals_without_paddock_label_total?: number;
      animals_with_exact_paddock_name_match?: number;
      animals_without_exact_paddock_name_match?: number;
      paddocks?: Array<{ id: string; nome: string; area_ha: number | string | null; capacidade_ua: number | string | null; status: string | null }>;
      relationship_note?: string;
    };
    climate?: {
      provider_configured?: boolean;
      data_available?: boolean;
      source_name?: string | null;
      source_url?: string | null;
      reason?: string | null;
      location_name?: string | null;
      current_weather?: { time: string | null; temperature_2m: number | null; relative_humidity_2m: number | null; apparent_temperature: number | null; precipitation: number | null; wind_speed_10m: number | null } | null;
      daily_forecast?: Array<{ date: string; temperature_max: number | null; temperature_min: number | null; precipitation_mm: number | null }>;
      locations?: Array<{ nome: string; latitude: number | string; longitude: number | string }>;
    };
  };
  status?: "READY" | "PARTIAL" | "UNAVAILABLE";
  generated_at?: string | null;
  alerts?: PreventiveAlert[];
  data_gaps?: string[];
  evidence?: {
    animals?: number | null;
    females?: number | null;
    females_with_generic_vaccine_date?: number | null;
    females_in_brucellosis_age_range?: number | null;
    birth_date_available?: boolean | null;
    vaccine_type_available?: boolean | null;
    treatment_records?: number | null;
    sanitary_event_records?: number | null;
    temperature_sensor_records?: number | null;
    pastures?: number | null;
    paddocks?: number | null;
  };
  disclaimer?: string;
};

type RuntimeAI = {
  nura_preventiva?: NuraPreventiva | null;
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
  } | null;
  resumo_operacional?: {
    animais?: number;
    com_peso_atual?: number;
    peso_medio_atual_kg?: number | null;
    gmd_records_without_validated_unit?: number;
  };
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
  engorda_association_status?: "available" | "not_included" | "error";
  engorda_atual?: {
    association_id: string;
    engorda_id: string;
    lote: string | null;
    data_entrada: string;
    peso_entrada_kg: number | string | null;
  } | null;
};

/* =========================================================
   COMPONENT
========================================================= */

export default function RebanhoClient() {
  const { data, loading: dtoLoading, dashboardRefreshKey } = useDashboard();

  const [rows, setRows] = useState<ApiRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [runtimeAI, setRuntimeAI] = useState<RuntimeAI | null>(null);
  const [engordaRows, setEngordaRows] = useState<EngordaApiRow[]>([]);
  const [engordaStatus, setEngordaStatus] = useState<"loading" | "available" | "not_included" | "error">("loading");
  const [localRefreshKey, setLocalRefreshKey] = useState(0);

  // Atualiza localmente sempre que um upload for concluído (dashboardRefreshKey muda)
  useEffect(() => {
    setLocalRefreshKey((prev) => prev + 1);
  }, [dashboardRefreshKey]);

  useEffect(() => {
    let ativo = true;

    async function load() {
      setLoading(true);
      try {
        const res = await fetch("/api/rebanho", {
          cache: "no-store",
          credentials: "include",
        });

        if (!res.ok) {
          if (ativo) setErro("Erro ao carregar dados do rebanho");
          return;
        }

        const json = await res.json().catch(() => null);
        if (!ativo) return;

        if (json?.ok && Array.isArray(json?.rows)) {
          setRows(json.rows);
        } else {
          setRows([]);
        }

        try {
          const ai = await fetch("/api/ai/rebanho", { cache: "no-store" });
          const aiJson = await ai.json();
          if (ativo) setRuntimeAI(aiJson);
        } catch {
          if (ativo) setRuntimeAI(null);
        }
      } catch (e) {
        console.error("Erro fetch rebanho:", e);
        if (ativo) setErro("Falha de conexão com o servidor");
      } finally {
        if (ativo) setLoading(false);
      }
    }

    load();
    return () => { ativo = false; };
  }, [dashboardRefreshKey, localRefreshKey]); // ← recarrega quando há novo upload

  // Consulta somente leitura pela API oficial da Engorda. O endpoint mantém
  // autenticação, bloqueio RTV e Plan Gate engorda_base; a NURA não contorna benefícios.
  useEffect(() => {
    let ativo = true;
    async function loadEngorda() {
      setEngordaStatus("loading");
      try {
        const response = await fetch("/api/engorda", {
          cache: "no-store",
          credentials: "include",
        });
        if (!ativo) return;
        if (response.status === 401 || response.status === 403) {
          setEngordaRows([]);
          setEngordaStatus("not_included");
          return;
        }
        if (!response.ok) {
          setEngordaRows([]);
          setEngordaStatus("error");
          return;
        }
        const payload = await response.json().catch(() => null);
        if (!ativo) return;
        if (payload?.ok && Array.isArray(payload.rows)) {
          setEngordaRows(payload.rows as EngordaApiRow[]);
          setEngordaStatus("available");
        } else {
          setEngordaRows([]);
          setEngordaStatus("error");
        }
      } catch {
        if (ativo) {
          setEngordaRows([]);
          setEngordaStatus("error");
        }
      }
    }
    loadEngorda();
    return () => { ativo = false; };
  }, [dashboardRefreshKey, localRefreshKey]);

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
          engorda_association_status: r.engorda_association_status,
          engorda_atual: r.engorda_atual ?? null,
        });
      }
    }

    return Array.from(map.values()).sort((a, b) =>
      a.brinco.localeCompare(b.brinco)
    );
  }, [rows]);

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

  // Indicadores deste painel pertencem ao diagnóstico cognitivo.
  // Não reutilizar score_pi/capital_score do DTO geral como se fossem resultado biológico.
  const scoreBiologico =
    typeof runtimeAI?.diagnostico?.score_biologico === "number"
      ? runtimeAI.diagnostico.score_biologico
      : "—";
  const risco =
    typeof runtimeAI?.diagnostico?.risco === "string" &&
    runtimeAI.diagnostico.risco.trim()
      ? runtimeAI.diagnostico.risco.toUpperCase()
      : "N/D";
  const compliance =
    typeof runtimeAI?.diagnostico?.compliance === "number"
      ? runtimeAI.diagnostico.compliance
      : "—";
  const gmd = data?.gmd ?? null;
  const quantidade = (data as any)?.quantidade ?? resumo.total;
  const runtimeStatusLabel =
    runtimeAI?.runtime_online === true
      ? "ONLINE"
      : runtimeAI?.runtime_online === false
        ? runtimeAI.runtime_status?.toUpperCase() || "OFFLINE"
        : "INDISPONÍVEL";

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
        {/* HEADER EXECUTIVO */}
        <div className="relative overflow-hidden rounded-3xl border border-[#34D399]/20 bg-gradient-to-br from-[#1A3F2A]/90 to-[#0F2A1A] p-6 md:p-10 shadow-2xl shadow-[#34D399]/5">
          <div className="absolute top-0 right-0 w-64 h-64 bg-[#34D399]/10 rounded-full blur-3xl" />
          <div className="absolute bottom-0 left-0 w-48 h-48 bg-[#10B981]/10 rounded-full blur-3xl" />
          
          <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <div className="inline-flex rounded-full border border-emerald-400/20 bg-emerald-500/10 px-4 py-1.5 text-xs font-black tracking-[0.25em] text-emerald-200">
                ULTRA BIOLOGICAL COGNITIVE RUNTIME
              </div>
              <h1 className="text-3xl md:text-5xl font-black text-white mt-4 tracking-tight">
                Governança Cognitiva do Rebanho
              </h1>
              <p className="text-[#A7F3D0]/70 mt-2 max-w-3xl">
                Plataforma executiva integrada ao motor cognitivo PecuariaTech com rastreabilidade inteligente,
                brincos IoT, sanidade operacional, pressão animal, compliance biológico e governança estrutural contínua.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 lg:w-[420px]">
              <div className="rounded-2xl border border-[#34D399]/20 bg-[#0F2A1A]/60 p-4 text-center">
                <div className="text-xs text-[#A7F3D0]/50">SCORE BIOLÓGICO</div>
                <div className="text-3xl font-bold text-white">{scoreBiologico}</div>
              </div>
              <div className="rounded-2xl border border-[#34D399]/20 bg-[#0F2A1A]/60 p-4 text-center">
                <div className="text-xs text-[#A7F3D0]/50">RISCO OPERACIONAL</div>
                <div className="text-2xl font-bold text-emerald-300">{risco}</div>
              </div>
              <div className="rounded-2xl border border-[#34D399]/20 bg-[#0F2A1A]/60 p-4 text-center">
                <div className="text-xs text-[#A7F3D0]/50">COMPLIANCE</div>
                <div className="text-3xl font-bold text-white">{compliance}%</div>
              </div>
              <div className="rounded-2xl border border-[#34D399]/20 bg-[#0F2A1A]/60 p-4 text-center">
                <div className="text-xs text-[#A7F3D0]/50">STATUS</div>
                <div
                  className={`inline-flex rounded-full px-4 py-1.5 text-sm font-black ${
                    runtimeAI?.runtime_online === true
                      ? "bg-emerald-500/20 text-emerald-100"
                      : "bg-amber-500/15 text-amber-200"
                  }`}
                  role="status"
                >
                  {runtimeStatusLabel}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Motor π grava em animais, a fonte lida pelo endpoint /api/rebanho. */}
        <UploadPlanilha tipo="rebanho" />

        {/* CENTRO COGNITIVO */}
        <CentroCognitivoRebanho
          key={localRefreshKey}
          diagnostico={runtimeAI?.diagnostico}
          advisory={runtimeAI?.advisory || []}
          decisao={runtimeAI?.decisao_recomendada}
          runtimeOnline={runtimeAI?.runtime_online}
          runtimeStatus={runtimeAI?.runtime_status}
          nuraPreventiva={runtimeAI?.nura_preventiva}
          gmdRecordsWithoutValidatedUnit={runtimeAI?.resumo_operacional?.gmd_records_without_validated_unit ?? null}
          engordaRows={engordaRows}
          engordaStatus={engordaStatus}
          onRefresh={() => setLocalRefreshKey((current) => current + 1)}
        />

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

        {/* VISÃO EXECUTIVA */}
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="rounded-2xl border border-[#34D399]/10 bg-[#1A3F2A]/60 backdrop-blur-sm p-6">
            <div className="text-xs font-black tracking-[0.25em] text-[#A7F3D0]/50">GOVERNANÇA EXECUTIVA</div>
            <div className="mt-3 text-[#A7F3D0]/80">
              {runtimeAI?.executivo ||
                (runtimeAI?.runtime_online === true
                  ? "Runtime conectado; diagnóstico biológico aguardando dados estruturados."
                  : "Runtime cognitivo indisponível. Os cadastros do rebanho continuam disponíveis.")}
            </div>
          </div>
          <div className="rounded-2xl border border-[#34D399]/10 bg-[#1A3F2A]/60 backdrop-blur-sm p-6">
            <div className="text-xs font-black tracking-[0.25em] text-[#A7F3D0]/50">MOTOR OPERACIONAL</div>
            <div className="mt-3 text-[#A7F3D0]/80">
              {runtimeAI?.operacional ||
                "Resumo operacional obtido da fonte autenticada de animais."}
            </div>
          </div>
          <div className="rounded-2xl border border-[#34D399]/10 bg-[#1A3F2A]/60 backdrop-blur-sm p-6">
            <div className="text-xs font-black tracking-[0.25em] text-[#A7F3D0]/50">MOTOR TÁTICO</div>
            <div className="mt-3 text-[#A7F3D0]/80">
              {runtimeAI?.tatico ||
                "Sem dados suficientes para emitir score, risco ou compliance sanitário."}
            </div>
          </div>
        </div>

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
                          <span className="inline-flex rounded-full border border-[#83C783]/25 bg-[#83C783]/10 px-3 py-1 text-xs font-semibold text-[#B9E3B6]">
                            {a.engorda_atual.lote || "Etapa ativa"}
                          </span>
                        ) : (
                          <span className="text-xs text-[#A7F3D0]/45">Sem etapa ativa</span>
                        )
                      ) : a.engorda_association_status === "not_included" ? (
                        <span className="text-xs text-[#A7F3D0]/35">Fora do plano</span>
                      ) : (
                        <span className="text-xs text-[#A7F3D0]/35">Não consultado</span>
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