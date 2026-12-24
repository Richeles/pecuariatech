"use client";

import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import NutricaoFichaEvidencias from "./NutricaoFichaEvidencias";
import DiarioDieta from "./DiarioDieta";
import EficienciaMedida from "./EficienciaMedida";
import ImportacaoOperacional from "@/app/dashboard/components/ImportacaoOperacional";
import Link from "next/link";
import {contextoDoLote,montarPerguntaNura,type LoteNutri,type FichaLoteNutri,type LaudoLote,type MedicaoLote} from "@/app/services/nutricao/contextoIntegrado";
import {opcoesUF,situacoes,perfilUF,VERSAO_REGIONAL} from "@/app/services/pastagem/planejamentoRegional";
import { DIETA_COLUNAS } from "@/app/lib/importacao-operacional";

/* =====================================================
   TIPOS — CONTRATO DAS APIs DE NUTRIÇÃO
===================================================== */

type ApiEnvelope<T> = {
  ok: boolean;
  data?: T;
  error?: string;
};

type NutricaoItem = {
  id: string;
  nome: string;
  tipo: string;
  marca?: string | null;
  unidade_medida: string;
  custo_unitario_rs?: number | string | null;
  pb_percent?: number | string | null;
  ndt_percent?: number | string | null;
  energia_mcal_kg?: number | string | null;
  observacao?: string | null;
  ativo?: boolean;
};

type NutricaoAplicacao = {
  id: string;
  item_id: string;
  item_nome?: string | null;
  animal_id?: string | null;
  piquete_id?: string | null;
  dose_dia: number | string;
  unidade_dose: string;
  data_inicio: string;
  data_fim?: string | null;
  observacao?: string | null;
  ativo?: boolean;
};

type NutricaoCustoLinha = {
  aplicacao_id: string;
  item_nome: string;
  calculavel: boolean;
  motivo_pendencia: string | null;
  custo_nutricao_rs_dia: number | string | null;
};

type NutricaoResumo = {
  total?: number | string | null;
  custo_nutricao_rs_dia?: number | string | null;
  total_parcial_calculado?: number | string | null;
  calculo_completo?: boolean;
  aplicacoes_total?: number;
  aplicacoes_calculadas?: number;
  aplicacoes_pendentes?: number;
  limite_atingido?: boolean;
  rows?: NutricaoCustoLinha[];
};

type DadosNutricionais = {
  itens: NutricaoItem[];
  aplicacoes: NutricaoAplicacao[];
  custoDia: NutricaoResumo;
};

/* =====================================================
   HELPERS
===================================================== */

function numeroOuNull(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === "") {
    return null;
  }

  const numero = Number(valor);

  return Number.isFinite(numero) ? numero : null;
}

function moedaBRL(valor: number | null): string {
  if (valor === null) {
    return "Não disponível";
  }

  return valor.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function formatarNumero(valor: unknown): string {
  const numero = numeroOuNull(valor);

  if (numero === null) {
    return "—";
  }

  return numero.toLocaleString("pt-BR", {
    maximumFractionDigits: 3,
  });
}

function formatarPercentual(valor: unknown): string {
  const numero = numeroOuNull(valor);

  return numero === null
    ? "—"
    : numero.toLocaleString("pt-BR", {
        maximumFractionDigits: 2,
      }) + "%";
}

function formatarData(valor?: string | null): string {
  if (!valor) {
    return "—";
  }

  const partes = valor.split("-");

  if (
    partes.length === 3 &&
    partes.every((parte) => /^\d+$/.test(parte))
  ) {
    return partes[2] + "/" + partes[1] + "/" + partes[0];
  }

  const data = new Date(valor);

  if (Number.isNaN(data.getTime())) {
    return "—";
  }

  return data.toLocaleDateString("pt-BR");
}

function nomeTipo(tipo: string): string {
  return tipo
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letra) => letra.toUpperCase());
}

/* =====================================================
   CLIENTE HTTP — SESSÃO POR COOKIE DO NAVEGADOR
===================================================== */

async function buscarApi<T>(
  caminho: string,
  signal: AbortSignal
): Promise<T> {
  const response = await fetch(caminho, {
    method: "GET",
    cache: "no-store",
    credentials: "include",
    signal,
    headers: {
      Accept: "application/json",
    },
  });

  const body = (await response.json().catch(() => null)) as
    | ApiEnvelope<T>
    | null;

  if (!response.ok) {
    const mensagem =
      body?.error ||
      "Falha na consulta da API. HTTP " + response.status;

    throw new Error(mensagem);
  }

  if (!body || body.ok !== true || body.data === undefined) {
    throw new Error(
      body?.error || "Resposta da API fora do contrato esperado."
    );
  }

  return body.data;
}

/* =====================================================
   DASHBOARD
===================================================== */

export default function NutricaoDashboard() {
  const [itens, setItens] = useState<NutricaoItem[]>([]);
  const [aplicacoes, setAplicacoes] = useState<NutricaoAplicacao[]>([]);
  const [custoDia, setCustoDia] = useState<NutricaoResumo>({});

  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [recarregar, setRecarregar] = useState(0);

  const [lotes,setLotes]=useState<LoteNutri[]>([]);
  const [fichas,setFichas]=useState<FichaLoteNutri[]>([]);
  const [loteId,setLoteId]=useState("");
  const [loadingLotes,setLoadingLotes]=useState(true);
  const [erroLotes,setErroLotes]=useState("");
  const [medicao,setMedicao]=useState<MedicaoLote|null>(null);
  const [laudo,setLaudo]=useState<LaudoLote|null>(null);
  const [uf,setUf]=useState("");
  const [condicao,setCondicao]=useState("desconhecida");
  const lote=lotes.find(row=>row.id===loteId)??null;
  const fichaSalva=fichas.find(row=>row.engorda_id===loteId)??null;
  const contextoLote=contextoDoLote(lote,fichaSalva,laudo,medicao,recarregar);
  useEffect(()=>{
    const controller=new AbortController();
    buscarApi<{lotes:LoteNutri[];fichas:FichaLoteNutri[]}>("/api/nutricao/ficha-lote",controller.signal)
      .then(data=>{
        if(controller.signal.aborted)return;
        if(!Array.isArray(data.lotes)||!Array.isArray(data.fichas))throw new Error("Resposta de fichas inválida.");
        setLotes(data.lotes);setFichas(data.fichas);
        const requested=new URLSearchParams(window.location.search).get("lote");
        // Apenas seleciona um identificador recebido da API autenticada. Não confia na URL.
        setLoteId(requested ? data.lotes.find(row=>row.id===requested)?.id??"" : data.lotes[0]?.id??"");
        if(requested&&!data.lotes.some(row=>row.id===requested))setErroLotes("Lote solicitado não disponível nesta conta.");
      }).catch(err=>{if(!controller.signal.aborted)setErroLotes(err instanceof Error?err.message:"Não foi possível carregar lotes.");})
      .finally(()=>{if(!controller.signal.aborted)setLoadingLotes(false);});
    return ()=>controller.abort();
  },[]);

  const [perguntaNura, setPerguntaNura] = useState("");
  const [respostaNura, setRespostaNura] = useState("");
  const [consultaNuraLabel,setConsultaNuraLabel]=useState("");
  const [erroNura, setErroNura] = useState<string | null>(null);
  const [consultandoNura, setConsultandoNura] = useState(false);
  const [metaNura, setMetaNura] = useState<{
    fonte?: string;
    rag_ativado?: boolean;
    contexto_zootecnico?: boolean;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function carregarDados() {
      setCarregando(true);
      setErro(null);

      try {
        const [itensApi, aplicacoesApi, custoApi] = await Promise.all([
          buscarApi<NutricaoItem[]>(
            "/api/nutricao/itens?ativo=true",
            controller.signal
          ),
          buscarApi<NutricaoAplicacao[]>(
            "/api/nutricao/aplicacoes?ativo=true&limit=500",
            controller.signal
          ),
          buscarApi<NutricaoResumo>(
            "/api/nutricao/custo-dia",
            controller.signal
          ),
        ]);

        if (!Array.isArray(itensApi)) {
          throw new Error("A API de itens não retornou uma lista válida.");
        }

        if (!Array.isArray(aplicacoesApi)) {
          throw new Error(
            "A API de aplicações não retornou uma lista válida."
          );
        }

        setItens(itensApi);
        setAplicacoes(aplicacoesApi);
        setCustoDia(custoApi || {});
      } catch (erroConsulta) {
        if (
          erroConsulta instanceof DOMException &&
          erroConsulta.name === "AbortError"
        ) {
          return;
        }

        setErro(
          erroConsulta instanceof Error
            ? erroConsulta.message
            : "Não foi possível carregar os dados nutricionais."
        );
      } finally {
        if (!controller.signal.aborted) {
          setCarregando(false);
        }
      }
    }

    void carregarDados();

    return () => controller.abort();
  }, [recarregar]);

  const custoCalculado = numeroOuNull(
    custoDia.custo_nutricao_rs_dia ?? custoDia.total
  );

  const custoParcial = numeroOuNull(
    custoDia.total_parcial_calculado
  );

  const totalAplicacoes =
    numeroOuNull(custoDia.aplicacoes_total) ?? aplicacoes.length;

  const semAplicacoes = totalAplicacoes === 0;

  const pendencias = (custoDia.rows ?? []).filter(
    (linha) => !linha.calculavel && Boolean(linha.motivo_pendencia)
  );

  const quantidadePendentes =
    numeroOuNull(custoDia.aplicacoes_pendentes) ?? pendencias.length;

  const calculoCompleto =
    !semAplicacoes &&
    custoDia.calculo_completo === true &&
    custoCalculado !== null;

  const custoExibido = semAplicacoes
    ? "Sem aplicações"
    : calculoCompleto
      ? moedaBRL(custoCalculado)
      : custoDia.calculo_completo === false
        ? "Incompleto"
        : "Não calculado";

  async function consultarNura() {
    const pergunta = perguntaNura.trim();

    if (!pergunta || consultandoNura) return;

    setConsultandoNura(true);
    setErroNura(null);
    setRespostaNura("");
    setMetaNura(null);

    try {
      const amostraCatalogo=itens.slice(0,12).map(item=>({
        nome:item.nome?.slice(0,120),tipo:item.tipo?.slice(0,40),unidade:item.unidade_medida?.slice(0,20),
        pb_percent:numeroOuNull(item.pb_percent),ndt_percent:numeroOuNull(item.ndt_percent),
        energia_mcal_kg:numeroOuNull(item.energia_mcal_kg),custo_unitario_rs:numeroOuNull(item.custo_unitario_rs)
      }));
      const perfilRegional=perfilUF(uf);
      const contextoTexto=montarPerguntaNura(pergunta,contextoLote,{uf,regiao:perfilRegional?.regiao,foco:perfilRegional?.foco,versao:perfilRegional?VERSAO_REGIONAL:undefined,condicao:situacoes[condicao as keyof typeof situacoes]??situacoes.desconhecida},amostraCatalogo,itens.length,{
        escopo:"propriedade, não do lote",calculo_completo:calculoCompleto,
        total_diario:calculoCompleto?custoCalculado:null,parcial:custoParcial,
        aplicacoes_total:custoDia.aplicacoes_total??aplicacoes.length,
      });

      const response = await fetch("/api/nura", {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          pergunta,
          contexto_zootecnico: contextoTexto,
        }),
      });

      const body = await response.json().catch(() => null);

      if (!response.ok || typeof body?.resposta !== "string") {
        throw new Error(
          body?.error ||
          "Não foi possível obter orientação do NURA."
        );
      }

      if(body.metadata?.contexto_zootecnico!==true)throw new Error("O motor ainda não confirmou a compatibilidade com o contexto integrado. Consulte após a atualização.");
      setConsultaNuraLabel([lote?.lote??"Orientação geral", contextoLote?.ficha?.data ? "ficha "+contextoLote.ficha.data : "sem ficha", contextoLote?.medicao ? contextoLote.medicao.inicio+" a "+contextoLote.medicao.fim : "sem período de pesagens",uf||"UF não informada"].join(" · "));
      setRespostaNura(body.resposta);
      setMetaNura(body.metadata ?? null);
    } catch (error) {
      setErroNura(
        error instanceof Error
          ? error.message
          : "Falha na consulta ao NURA."
      );
    } finally {
      setConsultandoNura(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#e3ece4] px-3 py-4 sm:px-5 lg:px-8">
      <div className="mx-auto grid max-w-[1720px] grid-cols-1 items-start gap-5 xl:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="hidden xl:sticky xl:top-5 xl:block">
          <div className="overflow-hidden rounded-[28px] border border-[#284b39] bg-[#102c20] p-5 text-white shadow-2xl">
            <p className="text-[9px] font-black uppercase tracking-[0.24em] text-[#a8e7bd]">
              PecuariaTech · Nutrition Office
            </p>
            <div className="mt-5 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-emerald-200/30 bg-emerald-300/10 text-lg font-black text-white">
                N
              </div>
              <div>
                <h2 className="text-xl font-black tracking-tight text-white">NURA</h2>
                <p className="text-[11px] text-[#d8eee0]">Nutrição · Engorda</p>
              </div>
            </div>

            <div className="mt-5 rounded-2xl border border-white/15 bg-white/8 p-3">
              <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-[#c5e7ce]">
                Contexto atual
              </p>
              <p className="mt-1 text-sm font-bold text-white">Fazenda autenticada</p>
              <p className="mt-1 text-[10px] leading-relaxed text-[#d8eee0]">
                Catálogo, aplicações e custos nutricionais da propriedade.
              </p>
            </div>

            <nav aria-label="Navegação NURA Nutrição" className="mt-6 space-y-1">
              <a href="#nura-nutricao-overview" className="block rounded-xl bg-emerald-300/15 px-3 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-300/20">
                Visão geral
              </a>
              <a href="#nura-nutricao-costs" className="block rounded-xl px-3 py-2.5 text-sm font-medium text-[#e0f0e5] transition hover:bg-white/10 hover:text-white">
                Indicadores e custos
              </a>
              <a href="#nura-nutricao-catalog" className="block rounded-xl px-3 py-2.5 text-sm font-medium text-[#e0f0e5] transition hover:bg-white/10 hover:text-white">
                Catálogo nutricional
              </a>
              <a href="#nura-nutricao-applications" className="block rounded-xl px-3 py-2.5 text-sm font-medium text-[#e0f0e5] transition hover:bg-white/10 hover:text-white">
                Aplicações
              </a>
              <a href="#nura-nutricao-assistant" className="block rounded-xl px-3 py-2.5 text-sm font-medium text-[#e0f0e5] transition hover:bg-white/10 hover:text-white">
                Assistente NURA
              </a>
            </nav>

            <div className="mt-6 border-t border-white/15 pt-5">
              <a
                href="/dashboard/engorda"
                className="flex min-h-11 items-center justify-center rounded-xl border border-white/20 px-3 py-2.5 text-center text-xs font-black text-white transition hover:bg-white/10"
              >
                ← Voltar à Engorda
              </a>
            </div>

            <p className="mt-5 text-[10px] leading-relaxed text-[#cfe5d5]">
              Orientações da NURA utilizam registros disponíveis e não substituem avaliação zootécnica ou veterinária.
            </p>
          </div>
        </aside>

        <div className="min-w-0 space-y-5">
          <nav aria-label="Atalhos NURA Nutrição" className="flex gap-2 overflow-x-auto rounded-2xl border border-[#c4d7c8] bg-[#edf4ee] p-2 shadow-sm xl:hidden">
            <a href="#nura-nutricao-overview" className="shrink-0 rounded-xl bg-[#153b2a] px-3 py-2 text-xs font-bold text-white">Visão geral</a>
            <a href="#nura-nutricao-costs" className="shrink-0 rounded-xl px-3 py-2 text-xs font-bold text-[#244b34] hover:bg-[#d5e2d5]">Indicadores</a>
            <a href="#nura-nutricao-catalog" className="shrink-0 rounded-xl px-3 py-2 text-xs font-bold text-[#244b34] hover:bg-[#d5e2d5]">Catálogo</a>
            <a href="#nura-nutricao-applications" className="shrink-0 rounded-xl px-3 py-2 text-xs font-bold text-[#244b34] hover:bg-[#d5e2d5]">Aplicações</a>
            <a href="#nura-nutricao-assistant" className="shrink-0 rounded-xl px-3 py-2 text-xs font-bold text-[#244b34] hover:bg-[#d5e2d5]">NURA</a>
          </nav>

      {/* CABEÇALHO */}

      <section id="nura-nutricao-overview" className="scroll-mt-6 overflow-hidden rounded-[28px] border border-[#527b60] shadow-[0_18px_55px_-35px_rgba(16,44,32,0.65)]">
        <div className="relative overflow-hidden bg-[radial-gradient(circle_at_85%_15%,rgba(73,145,101,0.45),transparent_34%),linear-gradient(120deg,#102b20_0%,#18452f_55%,#24583d_100%)] px-6 py-8 text-white sm:px-9 sm:py-9">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="inline-flex rounded-full border border-white/20 bg-white/10 px-4 py-2 text-xs font-bold uppercase tracking-widest">
                Engorda · Nutrição
              </div>

              <h1 className="mt-5 text-3xl font-black tracking-tight sm:text-4xl">
                Nutrição Estratégica
              </h1>

              <p className="mt-4 max-w-3xl text-sm leading-relaxed text-green-100/90">
                Gestão de insumos, aplicações nutricionais e acompanhamento
                dos custos calculados a partir dos registros da propriedade.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setRecarregar((atual) => atual + 1)}
              disabled={carregando}
              className="rounded-xl border border-white/30 bg-white/10 px-5 py-3 text-sm font-bold text-white transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {carregando ? "Atualizando..." : "Atualizar dados"}
            </button>
          </div>
        </div>
      </section>

      {erroLotes && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{erroLotes}</p>}
      <NutricaoFichaEvidencias lotes={lotes} fichas={fichas} setFichas={setFichas} itens={itens}
        loteId={loteId} setLoteId={id=>{setLoteId(id);setMedicao(null);setLaudo(null);setRespostaNura("");setErroNura(null);}}
        loading={loadingLotes} onLaudo={setLaudo} locked={consultandoNura} />
      <nav className="flex flex-wrap gap-3 text-sm font-semibold text-emerald-900">
        <Link prefetch={false} href="/dashboard/pastagem#planejamento-regional">Planejamento regional</Link>
        <Link prefetch={false} href="/dashboard/pastagem#orcamento-forrageiro">Orçamento forrageiro</Link>
        <Link prefetch={false} href="/dashboard/rebanho">Rebanho e rastreabilidade</Link>
      </nav>

      <div className="space-y-4">
        <ImportacaoOperacional
          titulo="Importar dietas diárias"
          orientacao="Use os nomes exatos do catálogo e o brinco ou nome do piquete. A dose se repete da data inicial à final. Com a data final em branco, vale apenas no dia inicial."
          colunas={DIETA_COLUNAS}
          obrigatorias={["item", "dose_dia", "unidade_dose", "data_inicio"]}
          endpoint="/api/nutricao/aplicacoes"
          action="importar_dieta"
          onSuccess={() => setRecarregar(atual => atual + 1)}
        />

        <DiarioDieta revisao={recarregar} loteId={loteId} nomeLote={lote?.lote??""} onMedicao={setMedicao} />
        {lote && <EficienciaMedida key={loteId} nomeLote={lote.lote??""} />}
      </div>

      {/* ERRO DE CONSULTA */}

      {erro && (
        <section
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-6"
        >
          <h2 className="font-bold text-red-800">
            Não foi possível carregar os dados nutricionais
          </h2>

          <p className="mt-2 text-sm leading-relaxed text-red-700">
            {erro}
          </p>

          <button
            type="button"
            onClick={() => setRecarregar((atual) => atual + 1)}
            className="mt-4 rounded-lg border border-red-300 px-4 py-2 text-sm font-bold text-red-800 hover:bg-red-100"
          >
            Tentar novamente
          </button>
        </section>
      )}

      {/* CARREGAMENTO */}

      {carregando && (
        <section
          role="status"
          className="rounded-2xl border border-[#c5d8c9] bg-[#eaf2eb] p-6 text-sm text-[#405c48]"
        >
          Consultando os registros nutricionais da propriedade...
        </section>
      )}

      {/* INDICADORES */}

      <section id="nura-nutricao-costs" className="scroll-mt-6 grid gap-5 md:grid-cols-3">
        <KpiCard
          title="Itens nutricionais"
          value={carregando ? "—" : itens.length}
          insight="Insumos cadastrados e retornados pela API."
        />

        <KpiCard
          title="Aplicações ativas"
          value={carregando ? "—" : totalAplicacoes}
          insight="Total informado pelo cálculo de custo diário."
        />

        <KpiCard
          title="Custo nutricional diário"
          value={carregando ? "—" : custoExibido}
          insight={
            calculoCompleto
              ? "Total consolidado com cálculo completo."
              : "O total só é apresentado quando todas as aplicações podem ser calculadas."
          }
        />
      </section>

      {/* CUSTO PARCIAL E PENDÊNCIAS */}

      {!carregando && !erro && semAplicacoes && (
        <section className="rounded-2xl border border-[#c5d8c9] bg-[#eaf2eb] p-6">
          <h2 className="font-bold text-[#173222]">
            Nenhuma aplicação nutricional ativa
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#557564]">
            Não existem aplicações ativas registradas para consolidar o custo
            nutricional diário. Isso não representa uma confirmação de custo
            operacional zero.
          </p>
        </section>
      )}

      {!carregando && !erro && !semAplicacoes && !calculoCompleto && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
          <h2 className="font-bold text-amber-900">
            Cálculo diário não consolidado
          </h2>

          <p className="mt-2 text-sm leading-relaxed text-amber-800">
            Existem dados insuficientes ou incompatibilidades que impedem
            apresentar um custo diário total confiável.
          </p>

          {custoParcial !== null && (
            <p className="mt-3 text-sm font-semibold text-amber-900">
              Parcial calculado: {moedaBRL(custoParcial)}
            </p>
          )}

          {quantidadePendentes > 0 && (
            <p className="mt-3 text-sm font-semibold text-amber-900">
              Aplicações pendentes: {quantidadePendentes}
            </p>
          )}

          {pendencias.length > 0 && (
            <div className="mt-4">
              <p className="text-xs font-bold uppercase tracking-wide text-amber-900">
                Motivos identificados pela API
              </p>

              <ul className="mt-2 list-disc space-y-2 pl-5 text-sm text-amber-800">
                {pendencias.map((linha) => (
                  <li key={linha.aplicacao_id}>
                    <strong>{linha.item_nome}:</strong>{" "}
                    {linha.motivo_pendencia}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {custoDia.limite_atingido && (
            <p className="mt-4 text-sm font-semibold text-amber-900">
              O limite de consulta foi atingido. Existem registros adicionais
              que não entraram nesta consolidação.
            </p>
          )}
        </section>
      )}

      {/* CATÁLOGO */}

      <section id="nura-nutricao-catalog" className="scroll-mt-6 rounded-3xl border border-[#c5d8c9] bg-[#dce7dc] p-6 shadow-sm sm:p-8">
        <div>
          <h2 className="text-xl font-black text-[#173222]">
            Catálogo Nutricional
          </h2>

          <p className="mt-2 text-sm text-[#557564]">
            Insumos, composição e custo por unidade de medida cadastrada.
          </p>
        </div>

        <div className="mt-7 overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-[#dbe7de] text-left text-xs uppercase tracking-wide text-[#557564]">
                <th className="py-4 pr-4">Nome</th>
                <th className="py-4 pr-4">Tipo</th>
                <th className="py-4 pr-4">Unidade</th>
                <th className="py-4 pr-4 text-right">Custo unitário</th>
                <th className="py-4 pr-4 text-right">PB</th>
                <th className="py-4 text-right">NDT</th>
              </tr>
            </thead>

            <tbody>
              {itens.map((item) => (
                <tr
                  key={item.id}
                  className="border-b border-[#edf2ee] last:border-0"
                >
                  <td className="py-4 pr-4 font-semibold text-[#173222]">
                    {item.nome}
                  </td>

                  <td className="py-4 pr-4 text-[#557564]">
                    {nomeTipo(item.tipo)}
                  </td>

                  <td className="py-4 pr-4 text-[#557564]">
                    {item.unidade_medida || "—"}
                  </td>

                  <td className="py-4 pr-4 text-right font-semibold text-[#173222]">
                    {moedaBRL(numeroOuNull(item.custo_unitario_rs))}
                  </td>

                  <td className="py-4 pr-4 text-right text-[#557564]">
                    {formatarPercentual(item.pb_percent)}
                  </td>

                  <td className="py-4 text-right text-[#557564]">
                    {formatarPercentual(item.ndt_percent)}
                  </td>
                </tr>
              ))}

              {!carregando && itens.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="py-8 text-center text-[#718579]"
                  >
                    Nenhum item nutricional ativo foi encontrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* APLICAÇÕES */}

      <section id="nura-nutricao-applications" className="scroll-mt-6 rounded-3xl border border-[#c5d8c9] bg-[#dce7dc] p-6 shadow-sm sm:p-8">
        <div>
          <h2 className="text-xl font-black text-[#173222]">
            Aplicações Nutricionais
          </h2>

          <p className="mt-2 text-sm text-[#557564]">
            Doses, alvos e períodos registrados no sistema.
          </p>
        </div>

        <div className="mt-7 overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-[#dbe7de] text-left text-xs uppercase tracking-wide text-[#557564]">
                <th className="py-4 pr-4">Item</th>
                <th className="py-4 pr-4">Alvo</th>
                <th className="py-4 pr-4">Dose diária</th>
                <th className="py-4 pr-4">Início</th>
                <th className="py-4">Fim</th>
              </tr>
            </thead>

            <tbody>
              {aplicacoes.map((aplicacao) => (
                <tr
                  key={aplicacao.id}
                  className="border-b border-[#edf2ee] last:border-0"
                >
                  <td className="py-4 pr-4 font-semibold text-[#173222]">
                    {aplicacao.item_nome || aplicacao.item_id}
                  </td>

                  <td className="py-4 pr-4 text-[#557564]">
                    {aplicacao.animal_id
                      ? "Animal"
                      : aplicacao.piquete_id
                        ? "Piquete"
                        : "Não identificado"}
                  </td>

                  <td className="py-4 pr-4 text-[#557564]">
                    {formatarNumero(aplicacao.dose_dia)}{" "}
                    {aplicacao.unidade_dose || ""}
                  </td>

                  <td className="py-4 pr-4 text-[#557564]">
                    {formatarData(aplicacao.data_inicio)}
                  </td>

                  <td className="py-4 text-[#557564]">
                    {aplicacao.data_fim
                      ? formatarData(aplicacao.data_fim)
                      : "Em andamento"}
                  </td>
                </tr>
              ))}

              {!carregando && aplicacoes.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="py-8 text-center text-[#718579]"
                  >
                    Nenhuma aplicação nutricional ativa foi encontrada.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* RESPONSABILIDADE TÉCNICA */}

      {/* ASSISTENTE NURA — MOTOR EXISTENTE */}
      <section id="nura-nutricao-assistant" className="scroll-mt-6 rounded-3xl border border-[#c5d8c9] bg-[#dce7dc] p-6 shadow-sm sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="inline-flex rounded-full border border-[#a8e7bd] bg-[#dff3e5] px-3 py-1 text-xs font-bold uppercase tracking-wider text-[#17613a]">
              Inteligência nutricional
            </span>

            <h2 className="mt-3 text-xl font-black text-[#173222]">
              NURA — Assistente de Nutrição e Engorda
            </h2>

            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#557564]">
              Consulte orientações sobre alimentos, minerais, suplementos,
              aplicações e manejo nutricional. O assistente recebe o contexto
              da ficha salva, do laudo vinculado e do período de pesagens consultado para o mesmo lote.
            </p>
          </div>

          <div className="shrink-0 rounded-xl border border-[#dbe7de] bg-[#f5faf6] px-4 py-3 text-xs text-[#557564]">
            Motor NURA existente
          </div>
        </div>

        <div className="mt-6 space-y-4">
          <div className="rounded-xl border border-[#c5d8c9] bg-white p-4 text-sm text-[#173222]">
            <strong>Lote: {lote?.lote || "nenhum — orientação geral"}</strong>
            <p className="mt-1">Ficha salva: {contextoLote?.ficha?.data ?? "não disponível"} · Laudo: {contextoLote?.laudo?.status_validacao ?? "não vinculado"} · GMD observado: {contextoLote?.medicao?.gmd_observado_kg_dia==null?"não disponível":formatarNumero(contextoLote.medicao.gmd_observado_kg_dia)+" kg/dia"}</p>
            <p className="mt-1">Meta registrada: {contextoLote?.ficha?.meta_gmd_kg_dia==null?"não disponível":formatarNumero(contextoLote.ficha.meta_gmd_kg_dia)+" kg/dia"} · consumo e conversão reais ainda não medidos neste painel.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 font-semibold">UF (declarada)
                <select disabled={consultandoNura} value={uf} onChange={e=>{setUf(e.target.value);setCondicao("desconhecida");setRespostaNura("");}} className="rounded-lg border border-[#c5d8c9] p-2">
                  <option value="">Não informada</option>{opcoesUF.map(u=><option key={u.sigla} value={u.sigla}>{u.nome}</option>)}
                </select>
              </label>
              <label className="grid gap-1 font-semibold">Condição observada
                <select disabled={consultandoNura} value={condicao} onChange={e=>{setCondicao(e.target.value);setRespostaNura("");}} className="rounded-lg border border-[#c5d8c9] p-2">
                  {Object.entries(situacoes).map(([k,v])=><option key={k} value={k}>{v}</option>)}
                </select>
              </label>
            </div>
          </div>
          <label className="block space-y-2">
            <span className="text-sm font-bold text-[#173222]">
              Sua dúvida nutricional
            </span>

            <textarea
              rows={4}
              maxLength={3000}
              value={perguntaNura}
              onChange={(event) => setPerguntaNura(event.target.value)}
              placeholder="Ex.: Como posso avaliar os minerais e suplementos cadastrados para os lotes? Quais dados ainda preciso levantar?"
              className="w-full rounded-xl border border-[#cbdacf] bg-white p-4 text-sm text-[#173222] outline-none transition placeholder:text-[#89998e] focus:border-[#26966a] focus:ring-2 focus:ring-[#26966a]/10"
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#718579]">
              Contexto limitado a até 12 itens do catálogo; custos globais não são atribuídos ao lote. Nenhuma aplicação planejada é tratada como consumo.
            </p>

            <button
              type="button"
              onClick={() => void consultarNura()}
              disabled={consultandoNura || !perguntaNura.trim()}
              className="rounded-xl bg-[#5BD7B2] px-6 py-3 text-sm font-black text-[#102c20] transition hover:bg-[#a8e7bd] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {consultandoNura ? "Consultando NURA..." : "Consultar assistente"}
            </button>
          </div>

          {erroNura && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
            >
              {erroNura}
            </div>
          )}

          {consultandoNura && (
            <div
              role="status"
              className="rounded-xl border border-[#dbe7de] bg-[#f5faf6] p-4 text-sm text-[#557564]"
            >
              O NURA está analisando a pergunta e o contexto nutricional disponível...
            </div>
          )}

          {respostaNura && (
            <article className="rounded-2xl border border-[#c5d8c9] bg-[#eaf2eb] p-5">
              <h3 className="font-bold text-[#173222]">
                Orientação do NURA
              </h3>
              <p className="mt-1 text-xs text-[#557564]">Contexto da consulta: {consultaNuraLabel}</p>

              <div className="mt-4 text-sm leading-7 text-[#294c37]">
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    h1: ({ node: _node, ...props }) => (
                      <h1 className="mb-3 mt-5 text-xl font-black text-[#173222]" {...props} />
                    ),
                    h2: ({ node: _node, ...props }) => (
                      <h2 className="mb-3 mt-5 text-lg font-bold text-[#173222]" {...props} />
                    ),
                    h3: ({ node: _node, ...props }) => (
                      <h3 className="mb-2 mt-4 text-base font-bold text-[#173222]" {...props} />
                    ),
                    p: ({ node: _node, ...props }) => (
                      <p className="my-3 leading-7" {...props} />
                    ),
                    ul: ({ node: _node, ...props }) => (
                      <ul className="my-3 list-disc space-y-2 pl-6" {...props} />
                    ),
                    ol: ({ node: _node, ...props }) => (
                      <ol className="my-3 list-decimal space-y-2 pl-6" {...props} />
                    ),
                    li: ({ node: _node, ...props }) => (
                      <li className="pl-1" {...props} />
                    ),
                    strong: ({ node: _node, ...props }) => (
                      <strong className="font-bold text-[#173222]" {...props} />
                    ),
                    blockquote: ({ node: _node, ...props }) => (
                      <blockquote className="my-4 border-l-4 border-[#5BD7B2] bg-[#eaf2eb] px-4 py-3 italic" {...props} />
                    ),
                    hr: () => <hr className="my-5 border-[#dbe7de]" />,
                    table: ({ node: _node, ...props }) => (
                      <div className="my-4 overflow-x-auto rounded-xl border border-[#dbe7de]">
                        <table className="w-full min-w-[520px] border-collapse text-left text-sm" {...props} />
                      </div>
                    ),
                    th: ({ node: _node, ...props }) => (
                      <th className="border-b border-[#dbe7de] bg-[#eaf5ed] px-4 py-3 font-bold text-[#173222]" {...props} />
                    ),
                    td: ({ node: _node, ...props }) => (
                      <td className="border-b border-[#e5eee7] px-4 py-3 align-top" {...props} />
                    ),
                    a: ({ node: _node, ...props }) => (
                      <a className="font-semibold text-[#28553b] underline" {...props} />
                    )
                  }}
                >
                  {respostaNura}
                </ReactMarkdown>
              </div>

              {metaNura && (
                <div className="mt-5 border-t border-[#dbe7de] pt-3 text-xs text-[#718579]">
                  Origem informada pelo motor: {metaNura.fonte ?? "não especificada"}.
                  {metaNura.rag_ativado === false
                    ? " A base RAG está desativada nesta execução; não considere a resposta uma revisão bibliográfica validada."
                    : ""}
                </div>
              )}
            </article>
          )}
        </div>
      </section>
      <footer className="rounded-3xl border border-[#c5d8c9] bg-[#dce7dc] p-6 text-xs leading-relaxed text-[#405c48] shadow-sm">
        O PecuariaTech apresenta informações operacionais e econômicas
        calculadas a partir dos registros disponíveis. Os resultados dependem
        da qualidade e da completude dos dados cadastrados. As informações
        não substituem prescrição veterinária ou zootécnica.
      </footer>
        </div>
      </div>
    </main>
  );
}

/* =====================================================
   KPI
===================================================== */

function KpiCard({
  title,
  value,
  insight,
}: {
  title: string;
  value: string | number;
  insight: string;
}) {
  return (
    <section className="rounded-3xl border border-[#c5d8c9] bg-[#dce7dc] p-7 shadow-sm">
      <p className="text-sm text-[#557564]">{title}</p>

      <p className="mt-4 break-words text-2xl font-black text-[#173222] sm:text-3xl">
        {value}
      </p>

      <p className="mt-4 text-sm leading-relaxed text-[#557564]">
        {insight}
      </p>
    </section>
  );
}
