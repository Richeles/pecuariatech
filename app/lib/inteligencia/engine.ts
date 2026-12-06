// app/lib/inteligencia/engine.ts
// CFO EXECUTIVO — Motor de análise financeira
// Equação X + Equação Y + Regra Z + Triângulo 360
//
// Consome somente views financeiras existentes por sessão autenticada.
// Não acessa tabelas diretamente, não executa escrita e não presume caixa,
// dívida, histórico ou impacto financeiro sem fonte correspondente.

import { getFinanceiroSnapshot } from "@/app/services/financeiro/getFinanceiroSnapshot";

type Eixo360 = "contabil" | "operacional" | "estrategico";
type Severidade = "alta" | "media" | "baixa";
type CFODataStatus = "available" | "empty" | "partial" | "unavailable";

type SinalCFO = {
  eixo: Eixo360;
  tipo: "alerta" | "info";
  codigo: string;
  severidade: Severidade;
  prioridade: 1 | 2 | 3 | 4 | 5;
  mensagem: string;
  acao_sugerida?: string;
};

type CFOAction = {
  prioridade: 1 | 2 | 3;
  eixo: Eixo360;
  titulo: string;
  descricao: string;
};

type CFOComparativoMensal = {
  periodoAtual: string;
  periodoAnterior: string;
  variacaoReceitaPct: number | null;
  variacaoResultado: number;
};

type CFOResponse = {
  ok: boolean;
  domain: "financeiro";
  ts: string;
  degraded: boolean;
  data_status: CFODataStatus;
  source: "public.vw_financeiro_resumo";
  periodo: string | null;
  updated_at: string | null;
  comparativo_mensal: CFOComparativoMensal | null;
  kpis: {
    receita_total: number | null;
    custos_totais: number | null;
    resultado_operacional: number | null;
    margem_operacional_pct: number | null;
  };
  sinais: SinalCFO[];
  plano_acao: CFOAction[];
  resumo_executivo: string;
  metadata: {
    runtime: string;
    analytics_ready: boolean;
    python_ready: false;
    source: string;
    limitations: string[];
  };
  error?: string;
};

function nowIso(): string {
  return new Date().toISOString();
}

function degradedResponse(status: CFODataStatus, error: string): CFOResponse {
  const summary =
    status === "empty"
      ? "As views financeiras foram consultadas, mas não retornaram registros para esta conta. Não há base para classificar o desempenho."
      : status === "partial"
        ? "A fonte financeira retornou dados incompletos. O CFO suspendeu a classificação e as recomendações até que os campos necessários estejam disponíveis."
        : "Não foi possível validar a fonte financeira. Nenhum indicador foi interpretado como zero e nenhuma decisão financeira foi sugerida.";

  return {
    ok: false,
    domain: "financeiro",
    ts: nowIso(),
    degraded: true,
    data_status: status,
    source: "public.vw_financeiro_resumo",
    periodo: null,
    updated_at: null,
    comparativo_mensal: null,
    kpis: {
      receita_total: null,
      custos_totais: null,
      resultado_operacional: null,
      margem_operacional_pct: null,
    },
    sinais: [],
    plano_acao: [],
    resumo_executivo: summary,
    metadata: {
      runtime: "pecuariatech-cfo-ultra-runtime",
      analytics_ready: false,
      python_ready: false,
      source: "public.vw_financeiro_resumo",
      limitations: [
        "Caixa e dívida não fazem parte das views consumidas por este motor.",
        "A análise financeira não substitui conciliação contábil ou bancária.",
      ],
    },
    error,
  };
}

function top3PlanoAcao(sinais: SinalCFO[]): CFOAction[] {
  const ranked = [...sinais]
    .filter((signal) => signal.tipo === "alerta" && signal.acao_sugerida)
    .sort((a, b) => {
      const severity = (value: Severidade) =>
        value === "alta" ? 0 : value === "media" ? 1 : 2;
      return severity(a.severidade) - severity(b.severidade) || a.prioridade - b.prioridade;
    });

  return ranked.slice(0, 3).map((signal, index) => ({
    prioridade: (index + 1) as 1 | 2 | 3,
    eixo: signal.eixo,
    titulo:
      signal.eixo === "contabil"
        ? "Revisão financeira"
        : signal.eixo === "operacional"
          ? "Revisão operacional"
          : "Acompanhamento estratégico",
    descricao: signal.acao_sugerida!,
  }));
}

export async function inteligenciaFinanceiro(): Promise<CFOResponse> {
  try {
    const snapshotResponse = await getFinanceiroSnapshot({ fonte: "consolidada" });

    if (!snapshotResponse.success) {
      const error = snapshotResponse.error ?? "financeiro_snapshot_unavailable";
      const status: CFODataStatus =
        error === "financeiro_snapshot_empty"
          ? "empty"
          : error.startsWith("financeiro_snapshot_incomplete:")
            ? "partial"
            : "unavailable";

      return degradedResponse(status, error);
    }

    const snapshot = snapshotResponse.data;
    const receita = Number(snapshot.receita);
    const despesas = Number(snapshot.despesas);
    const resultado = Number(snapshot.lucro);
    const margem =
      snapshot.margem === null || snapshot.margem === undefined
        ? null
        : Number(snapshot.margem);

    if (
      ![receita, despesas, resultado].every(Number.isFinite) ||
      (margem !== null && !Number.isFinite(margem))
    ) {
      return degradedResponse("partial", "financeiro_snapshot_invalid_numeric_values");
    }

    const monthly = snapshot.serieMensal ?? [];
    const previous = monthly.length >= 2 ? monthly[monthly.length - 2] : null;
    const current = monthly.length >= 2 ? monthly[monthly.length - 1] : null;
    const comparativo_mensal: CFOComparativoMensal | null =
      current && previous
        ? {
            periodoAtual: current.periodo,
            periodoAnterior: previous.periodo,
            variacaoReceitaPct:
              previous.receita > 0
                ? Number((((current.receita - previous.receita) / previous.receita) * 100).toFixed(2))
                : null,
            variacaoResultado: Number((current.resultado - previous.resultado).toFixed(2)),
          }
        : null;

    const kpis = {
      receita_total: receita,
      custos_totais: despesas,
      resultado_operacional: resultado,
      margem_operacional_pct: margem,
    };

    let riskScore = 0;
    if (resultado < 0) riskScore += 35;
    if (receita === 0 && despesas > 0) riskScore += 35;
    else if (receita > 0 && despesas > receita) riskScore += 25;
    if (receita > 0 && margem !== null && margem <= 5) riskScore += 10;

    const sinais: SinalCFO[] = [];

    if (resultado < 0) {
      sinais.push({
        eixo: "contabil",
        tipo: "alerta",
        codigo: "resultado_negativo",
        severidade: "alta",
        prioridade: 1,
        mensagem: "O resultado consolidado disponível está negativo.",
        acao_sugerida:
          "Revisar a composição das despesas, conferir lançamentos extraordinários e identificar os centros de custo que explicam o resultado. Não aplicar cortes sem validar o impacto operacional.",
      });
    }

    if (receita > 0 && margem !== null && margem <= 5) {
      sinais.push({
        eixo: "contabil",
        tipo: "alerta",
        codigo: "margem_critica",
        severidade: "media",
        prioridade: 2,
        mensagem: "A margem consolidada está em faixa crítica pelo critério atual do CFO (até 5%).",
        acao_sugerida:
          "Revisar classificação de receitas e despesas e comparar a margem com períodos equivalentes antes de alterar a operação.",
      });
    }

    if (receita > 0 && despesas > receita) {
      sinais.push({
        eixo: "operacional",
        tipo: "alerta",
        codigo: "custo_acima_receita",
        severidade: "alta",
        prioridade: 2,
        mensagem: "As despesas consolidadas superam a receita registrada.",
        acao_sugerida:
          "Abrir a composição por categoria e competência para localizar os componentes que pressionam o resultado.",
      });
    }

    if (receita === 0 && despesas > 0) {
      sinais.push({
        eixo: "operacional",
        tipo: "alerta",
        codigo: "sem_receita_com_despesas",
        severidade: "alta",
        prioridade: 1,
        mensagem: "A fonte apresenta despesas sem receita no histórico consolidado.",
        acao_sugerida:
          "Conferir a classificação dos lançamentos e se as receitas foram registradas em outra competência.",
      });
    }

    if (
      comparativo_mensal &&
      comparativo_mensal.variacaoReceitaPct !== null &&
      comparativo_mensal.variacaoReceitaPct <= -15
    ) {
      sinais.push({
        eixo: "estrategico",
        tipo: "info",
        codigo: "queda_receita_mensal",
        severidade: "baixa",
        prioridade: 4,
        mensagem:
          "A receita registrada caiu " +
          Math.abs(comparativo_mensal.variacaoReceitaPct).toFixed(1) +
          "% de " + comparativo_mensal.periodoAnterior +
          " para " + comparativo_mensal.periodoAtual + ".",
        acao_sugerida:
          "Verificar sazonalidade, lançamentos pendentes e mudanças no volume de operação antes de concluir que houve perda estrutural de receita.",
      });
    }

    if (receita === 0 && despesas === 0 && resultado === 0) {
      sinais.push({
        eixo: "estrategico",
        tipo: "info",
        codigo: "sem_movimentacao_no_recorte",
        severidade: "baixa",
        prioridade: 5,
        mensagem: "A fonte consultada não apresenta movimentação financeira neste histórico.",
        acao_sugerida:
          "Confirmar o período e a origem dos dados antes de concluir que a operação está financeiramente estável.",
      });
    }

    const plano_acao = top3PlanoAcao(sinais);
    const resumo_executivo =
      riskScore >= 50
        ? "Foram identificados pontos financeiros críticos nos dados consolidados."
        : riskScore >= 25
          ? "Foram identificados pontos de atenção nos indicadores financeiros consolidados."
          : sinais.some((signal) => signal.codigo === "sem_movimentacao_no_recorte")
            ? "Não há movimentação financeira no histórico consultado; a estabilidade financeira não pode ser concluída."
            : "Nenhum alerta foi identificado nos critérios financeiros disponíveis. A avaliação de caixa e dívida não faz parte desta leitura.";

    const limitations = [
      "Caixa e dívida não fazem parte das views consumidas por este motor.",
      "A análise não substitui conciliação contábil ou bancária.",
    ];
    if (snapshot.historicoStatus !== "available" || !comparativo_mensal) {
      limitations.push("Ainda não há duas competências mensais válidas para comparação.");
    }

    return {
      ok: true,
      domain: "financeiro",
      ts: nowIso(),
      degraded: false,
      data_status: "available",
      source: "public.vw_financeiro_resumo",
      periodo: snapshot.periodo ?? null,
      updated_at: snapshot.atualizado_em ?? null,
      comparativo_mensal,
      kpis,
      sinais,
      plano_acao,
      resumo_executivo,
      metadata: {
        runtime: "pecuariatech-cfo-ultra-runtime",
        analytics_ready: true,
        python_ready: false,
        source: "public.vw_financeiro_resumo",
        limitations,
      },
    };
  } catch (error) {
    console.error(
      "[CFO][ENGINE] Erro ao analisar snapshot:",
      error instanceof Error ? error.name : "unknown_error"
    );
    return degradedResponse("unavailable", "financeiro_engine_runtime_error");
  }
}
