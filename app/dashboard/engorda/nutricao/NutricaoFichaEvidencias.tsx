"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import type { ContextoNuraLote } from "@/app/services/engorda/getContextoNuraLote";

type Lot = { id: string; lote?: string | null; data_inicio?: string | null };
type Ficha = {
  id: string;
  engorda_id: string;
  data_referencia: string;
  quantidade_animais?: number | null;
  peso_medio_kg?: number | null;
  raca_grupo_genetico?: string | null;
  categoria_sexual?: string | null;
  idade_media_meses?: number | null;
  sistema_producao?: string | null;
  objetivo?: string | null;
  gmd_desejado_kg_dia?: number | null;
  forragem_base?: string | null;
  forragem_analise_id?: string | null;
  observacoes?: string | null;
};
type NutrientItem = { id: string; nome: string };
type Analysis = {
  id: string;
  nome_amostra: string;
  tipo_amostra: string;
  origem_dado: string;
  base_materia: string;
  data_coleta: string;
  laboratorio?: string | null;
  status_validacao: string;
  proteina_bruta_percent?: number | null;
  fdn_percent?: number | null;
  fda_percent?: number | null;
  ndt_percent?: number | null;
  energia_mcal_kg?: number | null;
};

type ApiBody<T> = { ok: boolean; data?: T; error?: string };
type BrCorteResult = {
  modelo: string;
  edicao: string;
  status: string;
  resultados: {
    consumo_ms_kg_dia: number;
    energia_metabolizavel_total_mcal_dia: number;
    ndt_kg_dia: number;
    ndt_percent_ms: number;
    proteina_metabolizavel_total_g_dia: number;
  };
  pronto_para_recomendacao: boolean;
  bloqueios_recomendacao: string[];
  fontes: { titulo: string; ano: number; url: string; doi: string };
};

function formatarDecimalFinanceiro(valor: string) {
  const negativo = valor.startsWith("-");
  const [inteiro, centavos] = (negativo ? valor.slice(1) : valor).split(".");
  return `${negativo ? "-" : ""}${BigInt(inteiro).toLocaleString("pt-BR")},${centavos}`;
}

function formatarValorOperacional(valor: string | null) {
  return valor === null ? "Indisponível" : `R$ ${formatarDecimalFinanceiro(valor)}`;
}

function EvidenciasDoLote({ contexto }: { contexto: ContextoNuraLote }) {
  const { gmd_medido: gmd, custo_alimentar_dia_informado: custo, financeiro } = contexto;

  const gmdDescricao = {
    disponivel: "",
    sem_pesagens_validas: "Aguardando registros válidos de entrada e saída.",
    limite_consulta: "O lote excede o limite de pesagens desta consulta.",
    indisponivel: "Consulta de pesagens indisponível.",
  }[gmd.status];

  const financeiroDescricao = {
    sem_beneficio: "Seu plano não inclui este acesso ao Financeiro.",
    indisponivel: "Consulta ao Financeiro indisponível.",
    sem_eventos: "Nenhum lançamento financeiro vinculado ao lote.",
    classificacao_pendente: "Os lançamentos precisam de classificação operacional válida.",
    limite_consulta: "O lote excede o limite de lançamentos desta consulta.",
    calculo_indisponivel: "Cálculo financeiro indisponível.",
    disponivel: "",
  }[financeiro.status];

  return (
    <div className="rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
      <h4 className="font-bold text-slate-900">Evidências operacionais do lote</h4>
      <dl className="mt-2 grid gap-3 sm:grid-cols-3">
        <div>
          <dt className="font-semibold">GMD medido na Engorda</dt>
          <dd>{gmd.status === "disponivel"
            ? `${gmd.kg_dia.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} kg/animal/dia · ${gmd.pesagens_validas} registros válidos`
            : gmdDescricao}</dd>
        </div>
        <div>
          <dt className="font-semibold">Custo alimentar diário informado</dt>
          <dd>{custo === null
            ? "Aguardando valor no cadastro da Engorda."
            : custo.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</dd>
        </div>
        <div>
          <dt className="font-semibold">Financeiro do lote</dt>
          <dd>
            {"eventos_vinculados" in financeiro && financeiro.eventos_vinculados > 0 && (
              <span className="block">{financeiro.eventos_vinculados.toLocaleString("pt-BR")} lançamentos vinculados.</span>
            )}
            {financeiroDescricao}
            {financeiro.status === "disponivel" && financeiro.resumo && (
              <div className="mt-1 space-y-1">
                <p>{financeiro.periodo.inicio.split("-").reverse().join("/")} a {financeiro.periodo.fim.split("-").reverse().join("/")}</p>
                <p>Receitas registradas · {formatarValorOperacional(financeiro.resumo.receitas_rs)}</p>
                <p>Custos e despesas registrados · {formatarValorOperacional(financeiro.resumo.custos_despesas_rs)}</p>
                <p>Resultado dos lançamentos · {formatarValorOperacional(financeiro.resumo.resultado_rs)}</p>
                <p>Margem dos lançamentos · {financeiro.resumo.margem_pct === null
                  ? "Aguardando receitas e despesas"
                  : `${formatarDecimalFinanceiro(financeiro.resumo.margem_pct)}%`}</p>
                {financeiro.eventos_excluidos > 0 && (
                  <p>{financeiro.eventos_excluidos} registros de investimento ou ajuste excluídos.</p>
                )}
              </div>
            )}
          </dd>
        </div>
      </dl>
    </div>
  );
}

const initialFicha = {
  quantidade_animais: "",
  peso_medio_kg: "",
  raca_grupo_genetico: "",
  categoria_sexual: "",
  idade_media_meses: "",
  sistema_producao: "",
  objetivo: "",
  gmd_desejado_kg_dia: "",
  forragem_base: "",
  forragem_analise_id: "",
  observacoes: "",
};

const initialAnalysis = {
  nome_amostra: "",
  tipo_amostra: "forragem",
  origem_dado: "laboratorio",
  base_materia: "",
  data_coleta: "",
  data_analise: "",
  laboratorio: "",
  metodo_analitico: "",
  item_id: "",
  materia_seca_percent: "",
  proteina_bruta_percent: "",
  fdn_percent: "",
  fda_percent: "",
  extrato_etereo_percent: "",
  materia_mineral_percent: "",
  ndt_percent: "",
  energia_mcal_kg: "",
  calcio_percent: "",
  fosforo_percent: "",
  sodio_percent: "",
  enxofre_percent: "",
  identificacao_amostra: "",
  documento_nome: "",
  documento_referencia: "",
  observacoes: "",
};

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    credentials: "include",
    cache: "no-store",
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  const body = (await response.json().catch(() => null)) as ApiBody<T> | null;
  if (!response.ok || !body?.ok || body.data === undefined) {
    throw new Error(body?.error || `Falha na API (HTTP ${response.status}).`);
  }
  return body.data;
}

function nullableNumber(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  step,
  min,
  max,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  step?: string;
  min?: string;
  max?: string;
  placeholder?: string;
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1.5 block font-semibold text-slate-700">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        step={step}
        min={min}
        max={max}
        placeholder={placeholder}
        className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15"
      />
    </label>
  );
}

export default function NutricaoFichaEvidencias() {
  const [lotes, setLotes] = useState<Lot[]>([]);
  const [fichas, setFichas] = useState<Ficha[]>([]);
  const [itens, setItens] = useState<NutrientItem[]>([]);
  const [analises, setAnalises] = useState<Analysis[]>([]);
  const [loteId, setLoteId] = useState("");
  const [ficha, setFicha] = useState(initialFicha);
  const [analise, setAnalise] = useState(initialAnalysis);
  const [loading, setLoading] = useState(true);
  const [savingFicha, setSavingFicha] = useState(false);
  const [savingAnalise, setSavingAnalise] = useState(false);
  const [calculatingBrCorte, setCalculatingBrCorte] = useState(false);
  const [brCorteResult, setBrCorteResult] = useState<(BrCorteResult & { fichaId: string; contexto?: ContextoNuraLote }) | null>(null);
  const [brCorteError, setBrCorteError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loteSelecionado = useMemo(
    () => lotes.find((item) => item.id === loteId) ?? null,
    [lotes, loteId]
  );
  const historicoFicha = useMemo(
    () => fichas.filter((item) => item.engorda_id === loteId),
    [fichas, loteId]
  );
  const ultimaFicha = historicoFicha[0] ?? null;

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [fichaData, itemsData] = await Promise.all([
          api<{ lotes: Lot[]; fichas: Ficha[] }>("/api/nutricao/ficha-lote"),
          api<NutrientItem[]>("/api/nutricao/itens?ativo=true"),
        ]);
        if (!active) return;
        setLotes(fichaData.lotes ?? []);
        setFichas(fichaData.fichas ?? []);
        setItens(itemsData ?? []);
        setLoteId((current) => current || fichaData.lotes?.[0]?.id || "");
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Falha ao carregar a ficha.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    async function loadAnalises() {
      if (!loteId) {
        setAnalises([]);
        setFicha(initialFicha);
        return;
      }
      try {
        const rows = await api<Analysis[]>(
          `/api/nutricao/analises?engorda_id=${encodeURIComponent(loteId)}&limit=100`
        );
        if (!active) return;
        setAnalises(rows ?? []);
        const saved = fichas.find((item) => item.engorda_id === loteId);
        setFicha(saved ? {
          quantidade_animais: saved.quantidade_animais?.toString() ?? "",
          peso_medio_kg: saved.peso_medio_kg?.toString() ?? "",
          raca_grupo_genetico: saved.raca_grupo_genetico ?? "",
          categoria_sexual: saved.categoria_sexual ?? "",
          idade_media_meses: saved.idade_media_meses?.toString() ?? "",
          sistema_producao: saved.sistema_producao ?? "",
          objetivo: saved.objetivo ?? "",
          gmd_desejado_kg_dia: saved.gmd_desejado_kg_dia?.toString() ?? "",
          forragem_base: saved.forragem_base ?? "",
          forragem_analise_id: saved.forragem_analise_id ?? "",
          observacoes: saved.observacoes ?? "",
        } : initialFicha);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Falha ao carregar análises.");
      }
    }
    void loadAnalises();
    return () => { active = false; };
  }, [loteId, fichas]);

  function updateFicha(field: keyof typeof initialFicha, value: string) {
    setBrCorteResult(null);
    setBrCorteError(null);
    setFicha((current) => ({ ...current, [field]: value }));
  }

  function updateAnalysis(field: keyof typeof initialAnalysis, value: string) {
    setAnalise((current) => ({ ...current, [field]: value }));
  }

  async function saveFicha(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!loteId || savingFicha) return;
    setSavingFicha(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await api<Ficha>("/api/nutricao/ficha-lote", {
        method: "POST",
        body: JSON.stringify({
          engorda_id: loteId,
          quantidade_animais: nullableNumber(ficha.quantidade_animais),
          peso_medio_kg: nullableNumber(ficha.peso_medio_kg),
          raca_grupo_genetico: ficha.raca_grupo_genetico,
          categoria_sexual: ficha.categoria_sexual,
          idade_media_meses: nullableNumber(ficha.idade_media_meses),
          sistema_producao: ficha.sistema_producao,
          objetivo: ficha.objetivo,
          gmd_desejado_kg_dia: nullableNumber(ficha.gmd_desejado_kg_dia),
          forragem_base: ficha.forragem_base,
          forragem_analise_id: ficha.forragem_analise_id || null,
          observacoes: ficha.observacoes,
        }),
      });
      setFichas((current) => [saved, ...current.filter((item) => item.id !== saved.id)]);
      setNotice("Ficha zootécnica registrada. O registro anterior foi preservado no histórico.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar a ficha.");
    } finally {
      setSavingFicha(false);
    }
  }

  async function saveAnalise(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!loteId || savingAnalise) return;
    setSavingAnalise(true);
    setError(null);
    setNotice(null);
    try {
      const payload: Record<string, unknown> = {
        engorda_id: loteId,
        item_id: analise.item_id || null,
        nome_amostra: analise.nome_amostra,
        tipo_amostra: analise.tipo_amostra,
        origem_dado: analise.origem_dado,
        base_materia: analise.base_materia,
        data_coleta: analise.data_coleta,
        data_analise: analise.data_analise || null,
        laboratorio: analise.laboratorio,
        metodo_analitico: analise.metodo_analitico,
        identificacao_amostra: analise.identificacao_amostra,
        documento_nome: analise.documento_nome,
        documento_referencia: analise.documento_referencia,
        observacoes: analise.observacoes,
      };
      for (const key of [
        "materia_seca_percent", "proteina_bruta_percent", "fdn_percent", "fda_percent",
        "extrato_etereo_percent", "materia_mineral_percent", "ndt_percent", "energia_mcal_kg",
        "calcio_percent", "fosforo_percent", "sodio_percent", "enxofre_percent",
      ]) {
        payload[key] = nullableNumber(analise[key as keyof typeof initialAnalysis]);
      }
      const saved = await api<Analysis>("/api/nutricao/analises", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setAnalises((current) => [saved, ...current]);
      setAnalise(initialAnalysis);
      setNotice("Análise registrada com status pendente de validação. Os resultados não foram convertidos nem usados em formulação.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível registrar a análise.");
    } finally {
      setSavingAnalise(false);
    }
  }

  const fichaSalvaCorresponde =
    Boolean(ultimaFicha) &&
    Number(ultimaFicha?.peso_medio_kg) === Number(ficha.peso_medio_kg) &&
    Number(ultimaFicha?.gmd_desejado_kg_dia) === Number(ficha.gmd_desejado_kg_dia) &&
    (ultimaFicha?.raca_grupo_genetico ?? "").trim().toLocaleLowerCase() === ficha.raca_grupo_genetico.trim().toLocaleLowerCase() &&
    (ultimaFicha?.categoria_sexual ?? "") === ficha.categoria_sexual &&
    (ultimaFicha?.sistema_producao ?? "").trim().toLocaleLowerCase() === ficha.sistema_producao.trim().toLocaleLowerCase();

  async function calculateBrCorte() {
    if (calculatingBrCorte || !loteId) return;
    setBrCorteError(null);
    setBrCorteResult(null);

    if (!ultimaFicha || !fichaSalvaCorresponde) {
      setBrCorteError("Registre a ficha zootécnica com os dados atuais antes de executar o cálculo.");
      return;
    }

    const peso = Number(ficha.peso_medio_kg);
    const gmd = Number(ficha.gmd_desejado_kg_dia);
    if (!Number.isFinite(peso) || !Number.isFinite(gmd) || peso <= 0 || gmd <= 0) {
      setBrCorteError("Informe peso médio e GMD desejado válidos na ficha do lote.");
      return;
    }

    setCalculatingBrCorte(true);
    try {
      const response = await fetch("/api/nura", {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          pergunta: "Executar o cálculo determinístico de exigências BR-CORTE 2023 com os dados estruturados enviados. Não gerar prescrição de dieta.",
          engorda_id: loteId,
          calculo_brcorte: {
            grupo_genetico: ficha.raca_grupo_genetico,
            classe_sexual: ficha.categoria_sexual,
            sistema_producao: ficha.sistema_producao,
            peso_corporal_kg: peso,
            gmd_kg_dia: gmd,
          },
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(body?.error || body?.detail || "O motor BR-CORTE não aceitou os dados informados.");
      }
      if (!body?.calculo_brcorte?.resultados) {
        throw new Error("A NURA não retornou o objeto de cálculo BR-CORTE esperado.");
      }
      setBrCorteResult({
        ...body.calculo_brcorte as BrCorteResult,
        fichaId: ultimaFicha.id,
        contexto: body.contexto_operacional,
      });
    } catch (err) {
      setBrCorteError(err instanceof Error ? err.message : "Não foi possível executar o BR-CORTE 2023.");
    } finally {
      setCalculatingBrCorte(false);
    }
  }

  const selectClass = "min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15";
  const inputClass = "min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15";

  return (
    <section id="nura-zootecnica-evidencias" className="scroll-mt-6 space-y-5 rounded-[26px] border border-emerald-900/15 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.18em] text-emerald-800">NURA · base técnica</p>
          <h2 className="mt-1 text-2xl font-black text-slate-900">Ficha zootécnica e evidências laboratoriais</h2>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600">
            Registre o perfil real do lote e os resultados do laudo. Campos sem evidência permanecem vazios; toda análise começa pendente de validação técnica.
          </p>
        </div>
        <div className="min-w-0 sm:w-72">
          <label className="mb-1.5 block text-sm font-semibold text-slate-700">Lote de Engorda</label>
          <select className={selectClass} value={loteId} onChange={(event) => { setBrCorteResult(null); setBrCorteError(null); setLoteId(event.target.value); }} disabled={loading || calculatingBrCorte || lotes.length === 0}>
            <option value="">Selecione um lote</option>
            {lotes.map((lot) => <option key={lot.id} value={lot.id}>{lot.lote || lot.id.slice(0, 8)}</option>)}
          </select>
        </div>
      </div>

      {loading && <p role="status" className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Carregando lotes, fichas e catálogo...</p>}
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">{notice}</p>}
      {!loading && lotes.length === 0 && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Nenhum lote de Engorda foi encontrado para esta conta. Cadastre ou vincule um lote antes de criar a ficha.
        </p>
      )}

      {loteSelecionado && (
        <>
          <form onSubmit={saveFicha} className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-slate-900">1. Perfil zootécnico do lote</h3>
              <span className="text-xs text-slate-500">{historicoFicha.length} registro(s) no histórico</span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Número de animais" type="number" min="1" step="1" value={ficha.quantidade_animais} onChange={(v) => updateFicha("quantidade_animais", v)} />
              <Field label="Peso médio (kg)" type="number" min="1" max="2000" step="0.1" value={ficha.peso_medio_kg} onChange={(v) => updateFicha("peso_medio_kg", v)} />
              <Field label="Idade média (meses)" type="number" min="0" max="600" step="0.1" value={ficha.idade_media_meses} onChange={(v) => updateFicha("idade_media_meses", v)} />
              <Field label="Raça / grupo genético" value={ficha.raca_grupo_genetico} onChange={(v) => updateFicha("raca_grupo_genetico", v)} placeholder="Ex.: Nelore, cruzado..." />
              <label className="block text-sm"><span className="mb-1.5 block font-semibold text-slate-700">Categoria sexual</span><select className={selectClass} value={ficha.categoria_sexual} onChange={(e) => updateFicha("categoria_sexual", e.target.value)}><option value="">Não informado</option><option value="machos_inteiros">Machos inteiros</option><option value="machos_castrados">Machos castrados</option><option value="femeas">Fêmeas</option><option value="misto">Misto</option></select></label>
              <Field label="Sistema de produção" value={ficha.sistema_producao} onChange={(v) => updateFicha("sistema_producao", v)} placeholder="Pasto, semi-confinamento..." />
              <Field label="Objetivo do lote" value={ficha.objetivo} onChange={(v) => updateFicha("objetivo", v)} placeholder="Recria, terminação..." />
              <Field label="GMD desejado (kg/dia)" type="number" min="0" max="5" step="0.01" value={ficha.gmd_desejado_kg_dia} onChange={(v) => updateFicha("gmd_desejado_kg_dia", v)} />
              <Field label="Forragem base" value={ficha.forragem_base} onChange={(v) => updateFicha("forragem_base", v)} placeholder="Capim / silagem / volumoso..." />
              <label className="block text-sm"><span className="mb-1.5 block font-semibold text-slate-700">Laudo de forragem vinculado</span><select className={selectClass} value={ficha.forragem_analise_id} onChange={(e) => updateFicha("forragem_analise_id", e.target.value)}><option value="">Sem laudo vinculado</option>{analises.filter((row) => ["forragem", "pastagem", "silagem", "volumoso"].includes(row.tipo_amostra)).map((row) => <option key={row.id} value={row.id}>{row.nome_amostra} · {row.data_coleta}</option>)}</select></label>
            </div>
            <label className="block text-sm"><span className="mb-1.5 block font-semibold text-slate-700">Observações técnicas</span><textarea className={inputClass} rows={3} maxLength={2000} value={ficha.observacoes} onChange={(e) => updateFicha("observacoes", e.target.value)} /></label>
            <button type="submit" disabled={savingFicha} className="min-h-11 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-900 disabled:opacity-50">
              {savingFicha ? "Salvando..." : "Registrar nova versão da ficha"}
            </button>
            <p className="text-xs leading-relaxed text-slate-500">Cada salvamento gera um novo registro histórico; não sobrescreve a ficha anterior.</p>
          </form>

          <section className="space-y-4 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 sm:p-5">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.16em] text-indigo-800">Motor determinístico</p>
              <h3 className="mt-1 text-lg font-bold text-slate-900">BR-CORTE 2023 — exigências nutricionais</h3>
              <p className="mt-1 text-sm text-slate-600">
                Escopo homologado nesta versão: zebuíno puro, macho não castrado, em confinamento,
                com PC de 251 a 593 kg e GMD de 0,63 a 2,32 kg/dia. O motor não presume raça,
                categoria ou sistema produtivo e bloqueia entradas fora dessa faixa.
              </p>
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              O cálculo usa peso médio e GMD registrados na ficha. Salve uma nova versão da ficha após alterar esses campos.
              Não calcula dieta ou dose de suplemento e não aplica correção climática nesta versão.
            </p>
            <button type="button" onClick={calculateBrCorte} disabled={calculatingBrCorte || !fichaSalvaCorresponde || !ultimaFicha}
              className="min-h-11 rounded-xl bg-indigo-800 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-900 disabled:cursor-not-allowed disabled:opacity-50">
              {calculatingBrCorte ? "Calculando..." : "Calcular exigências BR-CORTE 2023"}
            </button>
            {!fichaSalvaCorresponde && ultimaFicha && (
              <p className="text-xs text-amber-800">A ficha foi alterada após o último salvamento. Registre a nova versão antes de calcular.</p>
            )}
            {brCorteError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{brCorteError}</p>}
            {brCorteResult && fichaSalvaCorresponde && brCorteResult.fichaId === ultimaFicha?.id && (
              <div className="space-y-3 rounded-xl border border-indigo-200 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-sm text-slate-900">{brCorteResult.modelo} · {brCorteResult.edicao}</strong>
                  <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">Exigências estimadas — sem prescrição</span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Consumo de matéria seca</p><p className="mt-1 text-xl font-black text-slate-900">{brCorteResult.resultados.consumo_ms_kg_dia.toLocaleString("pt-BR",{maximumFractionDigits:2})} <span className="text-xs font-semibold">kg MS/animal/dia</span></p></div>
                  <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Energia metabolizável total</p><p className="mt-1 text-xl font-black text-slate-900">{brCorteResult.resultados.energia_metabolizavel_total_mcal_dia.toLocaleString("pt-BR",{maximumFractionDigits:2})} <span className="text-xs font-semibold">Mcal/dia</span></p></div>
                  <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">NDT</p><p className="mt-1 text-xl font-black text-slate-900">{brCorteResult.resultados.ndt_kg_dia.toLocaleString("pt-BR",{maximumFractionDigits:2})} <span className="text-xs font-semibold">kg/dia</span></p><p className="mt-1 text-xs text-slate-500">{brCorteResult.resultados.ndt_percent_ms.toLocaleString("pt-BR",{maximumFractionDigits:1})}% da MS</p></div>
                  <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Proteína metabolizável total</p><p className="mt-1 text-xl font-black text-slate-900">{brCorteResult.resultados.proteina_metabolizavel_total_g_dia.toLocaleString("pt-BR",{maximumFractionDigits:1})} <span className="text-xs font-semibold">g/animal/dia</span></p></div>
                </div>
                {brCorteResult.contexto && <EvidenciasDoLote contexto={brCorteResult.contexto} />}
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950">
                  <strong>Bloqueio de recomendação ativo.</strong> Estes valores são estimativas de exigências, não uma dieta balanceada. A NURA ainda precisa comparar composição e consumo real de cada alimento em base de matéria compatível, validar laudos e conferir ambiente/manejo antes de sugerir qualquer alternativa.
                </div>
                <p className="text-xs text-slate-500">
                  Fonte: {brCorteResult.fontes.titulo}, {brCorteResult.fontes.ano}, capítulos 2 e 17.{" "}
                  <a href={brCorteResult.fontes.url} target="_blank" rel="noreferrer" className="font-semibold text-indigo-800 underline">Consultar referência técnica</a>
                </p>
              </div>
            )}
          </section>

          <form onSubmit={saveAnalise} className="space-y-4 rounded-2xl border border-slate-200 p-4 sm:p-5">
            <div>
              <h3 className="text-lg font-bold text-slate-900">2. Análise bromatológica / laudo</h3>
              <p className="mt-1 text-sm text-slate-600">Informe os resultados exatamente como constam no documento. A base de matéria é obrigatória para evitar comparações incompatíveis.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Nome da amostra" value={analise.nome_amostra} onChange={(v) => updateAnalysis("nome_amostra", v)} placeholder="Ex.: Capim mombaça piquete 03" />
              <label className="block text-sm"><span className="mb-1.5 block font-semibold text-slate-700">Tipo de amostra</span><select className={selectClass} value={analise.tipo_amostra} onChange={(e) => updateAnalysis("tipo_amostra", e.target.value)}><option value="forragem">Forragem</option><option value="pastagem">Pastagem</option><option value="silagem">Silagem</option><option value="volumoso">Volumoso</option><option value="suplemento">Suplemento</option><option value="concentrado">Concentrado</option><option value="outro">Outro</option></select></label>
              <label className="block text-sm"><span className="mb-1.5 block font-semibold text-slate-700">Item do catálogo (opcional)</span><select className={selectClass} value={analise.item_id} onChange={(e) => updateAnalysis("item_id", e.target.value)}><option value="">Sem vínculo com item</option>{itens.map((item) => <option key={item.id} value={item.id}>{item.nome}</option>)}</select></label>
              <label className="block text-sm"><span className="mb-1.5 block font-semibold text-slate-700">Origem do dado</span><select className={selectClass} value={analise.origem_dado} onChange={(e) => updateAnalysis("origem_dado", e.target.value)}><option value="laboratorio">Laudo laboratorial</option><option value="garantia_fabricante">Garantia do fabricante</option><option value="tabela_referencia">Tabela de referência</option><option value="informado">Informado pelo usuário</option></select></label>
              <label className="block text-sm"><span className="mb-1.5 block font-semibold text-slate-700">Base dos resultados</span><select required className={selectClass} value={analise.base_materia} onChange={(e) => updateAnalysis("base_materia", e.target.value)}><option value="">Selecione</option><option value="materia_seca">Matéria seca (MS)</option><option value="materia_natural">Matéria natural</option></select></label>
              <Field label="Data da coleta" type="date" value={analise.data_coleta} onChange={(v) => updateAnalysis("data_coleta", v)} />
              <Field label="Data da análise" type="date" value={analise.data_analise} onChange={(v) => updateAnalysis("data_analise", v)} />
              <Field label="Laboratório / instituição" value={analise.laboratorio} onChange={(v) => updateAnalysis("laboratorio", v)} />
              <Field label="Método analítico" value={analise.metodo_analitico} onChange={(v) => updateAnalysis("metodo_analitico", v)} />
              <Field label="Código da amostra" value={analise.identificacao_amostra} onChange={(v) => updateAnalysis("identificacao_amostra", v)} />
            </div>

            <div>
              <h4 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-700">Resultados do laudo — percentuais na base selecionada</h4>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Matéria seca (%)" type="number" min="0" max="100" step="0.01" value={analise.materia_seca_percent} onChange={(v) => updateAnalysis("materia_seca_percent", v)} />
                <Field label="Proteína bruta (%)" type="number" min="0" max="100" step="0.01" value={analise.proteina_bruta_percent} onChange={(v) => updateAnalysis("proteina_bruta_percent", v)} />
                <Field label="FDN (%)" type="number" min="0" max="100" step="0.01" value={analise.fdn_percent} onChange={(v) => updateAnalysis("fdn_percent", v)} />
                <Field label="FDA (%)" type="number" min="0" max="100" step="0.01" value={analise.fda_percent} onChange={(v) => updateAnalysis("fda_percent", v)} />
                <Field label="Extrato etéreo (%)" type="number" min="0" max="100" step="0.01" value={analise.extrato_etereo_percent} onChange={(v) => updateAnalysis("extrato_etereo_percent", v)} />
                <Field label="Matéria mineral (%)" type="number" min="0" max="100" step="0.01" value={analise.materia_mineral_percent} onChange={(v) => updateAnalysis("materia_mineral_percent", v)} />
                <Field label="NDT (%)" type="number" min="0" max="100" step="0.01" value={analise.ndt_percent} onChange={(v) => updateAnalysis("ndt_percent", v)} />
                <Field label="Energia (Mcal/kg)" type="number" min="0" max="10" step="0.001" value={analise.energia_mcal_kg} onChange={(v) => updateAnalysis("energia_mcal_kg", v)} />
                <Field label="Cálcio (%)" type="number" min="0" max="100" step="0.001" value={analise.calcio_percent} onChange={(v) => updateAnalysis("calcio_percent", v)} />
                <Field label="Fósforo (%)" type="number" min="0" max="100" step="0.001" value={analise.fosforo_percent} onChange={(v) => updateAnalysis("fosforo_percent", v)} />
                <Field label="Sódio (%)" type="number" min="0" max="100" step="0.001" value={analise.sodio_percent} onChange={(v) => updateAnalysis("sodio_percent", v)} />
                <Field label="Enxofre (%)" type="number" min="0" max="100" step="0.001" value={analise.enxofre_percent} onChange={(v) => updateAnalysis("enxofre_percent", v)} />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nome do arquivo do laudo (metadado)" value={analise.documento_nome} onChange={(v) => updateAnalysis("documento_nome", v)} placeholder="laudo-2026-12.pdf" />
              <Field label="Referência / caminho do documento" value={analise.documento_referencia} onChange={(v) => updateAnalysis("documento_referencia", v)} placeholder="Referência já existente no Storage (não realiza upload)" />
            </div>
            <label className="block text-sm"><span className="mb-1.5 block font-semibold text-slate-700">Observações</span><textarea className={inputClass} rows={3} maxLength={2000} value={analise.observacoes} onChange={(e) => updateAnalysis("observacoes", e.target.value)} /></label>
            <button type="submit" disabled={savingAnalise} className="min-h-11 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50">
              {savingAnalise ? "Registrando..." : "Registrar evidência laboratorial"}
            </button>
            <p className="text-xs leading-relaxed text-slate-500">O arquivo não é enviado nesta etapa. O campo de referência apenas registra um caminho/identificador informado. O status inicial do laudo é sempre “pendente”.</p>
          </form>

          <section className="rounded-2xl border border-slate-200 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-lg font-bold text-slate-900">3. Histórico de análises</h3>
              <span className="text-xs text-slate-500">{analises.length} registro(s)</span>
            </div>
            {analises.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">Nenhuma análise registrada para este lote.</p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100">
                {analises.map((row) => (
                  <article key={row.id} className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                    <div>
                      <p className="font-semibold text-slate-900">{row.nome_amostra}</p>
                      <p className="text-xs text-slate-500">{row.tipo_amostra} · {row.data_coleta} · {row.base_materia === "materia_seca" ? "Base MS" : "Base matéria natural"}{row.laboratorio ? ` · ${row.laboratorio}` : ""}</p>
                      <p className="mt-1 text-xs text-slate-600">
                        PB: {row.proteina_bruta_percent ?? "—"}% · FDN: {row.fdn_percent ?? "—"}% · FDA: {row.fda_percent ?? "—"}% · NDT: {row.ndt_percent ?? "—"}%
                      </p>
                    </div>
                    <span className="w-fit rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-900">
                      {row.status_validacao === "pendente" ? "Pendente de validação" : row.status_validacao}
                    </span>
                  </article>
                ))}
              </div>
            )}
            {ultimaFicha && <p className="mt-4 text-xs text-slate-500">Última ficha registrada em {ultimaFicha.data_referencia}. Histórico de fichas: {historicoFicha.length} versão(ões).</p>}
          </section>
        </>
      )}
    </section>
  );
}
