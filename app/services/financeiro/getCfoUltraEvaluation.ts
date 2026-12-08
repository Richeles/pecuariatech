export type CfoUltraLevel = "normal" | "critico" | "sem_dados";

export type CfoUltraEvaluation = {
  status: "ok" | "sem_dados";
  source: "public.vw_financeiro_resumo";
  generated_at: string;
  analyzed_records: number;
  avaliacao: {
    nivel: CfoUltraLevel;
    resultado_operacional: number | null;
    margem_percentual: number | null;
    total_receitas: number | null;
    total_despesas: number | null;
    quantidade_receitas: number;
    quantidade_despesas: number;
    mensagem: string;
  };
};

function finiteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function currencyBRL(value: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 2,
  }).format(value);
}

/**
 * Avalia exclusivamente o resumo financeiro oficial do titular.
 * Não cria zeros artificiais: sem linhas na view, a resposta é sem_dados.
 */
export async function getCfoUltraEvaluation(
  supabase: any,
  userId: string
): Promise<CfoUltraEvaluation> {
  const { data, error } = await supabase
    .from("vw_financeiro_resumo")
    .select(
      "user_id,total_receitas,total_despesas,lucro,qtde_receitas,qtde_despesas"
    )
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    console.error("[CFO_ULTRA][SOURCE]", error.code ?? "query_failed");
    throw new Error("cfo_financial_source_unavailable");
  }

  const generatedAt = new Date().toISOString();
  const source = "public.vw_financeiro_resumo" as const;

  if (!data) {
    return {
      status: "sem_dados",
      source,
      generated_at: generatedAt,
      analyzed_records: 0,
      avaliacao: {
        nivel: "sem_dados",
        resultado_operacional: null,
        margem_percentual: null,
        total_receitas: null,
        total_despesas: null,
        quantidade_receitas: 0,
        quantidade_despesas: 0,
        mensagem:
          "Não há movimentações financeiras registradas nesta conta. O CFO Ultra aguarda dados reais antes de emitir um diagnóstico.",
      },
    };
  }

  const receitas = finiteNumber(data.total_receitas);
  const despesas = finiteNumber(data.total_despesas);
  const resultado = finiteNumber(data.lucro);
  const quantidadeReceitas = finiteNumber(data.qtde_receitas);
  const quantidadeDespesas = finiteNumber(data.qtde_despesas);

  if (
    receitas === null ||
    despesas === null ||
    resultado === null ||
    quantidadeReceitas === null ||
    quantidadeDespesas === null
  ) {
    throw new Error("cfo_financial_source_incomplete");
  }

  const count = Math.max(0, quantidadeReceitas) + Math.max(0, quantidadeDespesas);
  if (count === 0) {
    return {
      status: "sem_dados",
      source,
      generated_at: generatedAt,
      analyzed_records: 0,
      avaliacao: {
        nivel: "sem_dados",
        resultado_operacional: null,
        margem_percentual: null,
        total_receitas: receitas,
        total_despesas: despesas,
        quantidade_receitas: 0,
        quantidade_despesas: 0,
        mensagem:
          "A fonte financeira não contém lançamentos classificados. Nenhum resultado foi presumido.",
      },
    };
  }

  const margin = receitas > 0 ? (resultado / receitas) * 100 : null;
  const critical = resultado < 0;

  return {
    status: "ok",
    source,
    generated_at: generatedAt,
    analyzed_records: count,
    avaliacao: {
      nivel: critical ? "critico" : "normal",
      resultado_operacional: resultado,
      margem_percentual: margin,
      total_receitas: receitas,
      total_despesas: despesas,
      quantidade_receitas: quantidadeReceitas,
      quantidade_despesas: quantidadeDespesas,
      mensagem: critical
        ? `Resultado financeiro negativo de ${currencyBRL(resultado)} na fonte oficial. Verifique receitas, despesas e classificação dos lançamentos.`
        : `Resultado financeiro positivo de ${currencyBRL(resultado)} na fonte oficial, calculado a partir de ${count} lançamentos classificados.`,
    },
  };
}
