// ======================================================
// PecuariaTech
// Financeiro Snapshot Runtime — Fonte Y
// ======================================================

import { createSSRClient } from "@/app/lib/supabase/server";
import { normalizeApiResponse, type ApiResponse } from "@/app/lib/runtime-normalizer";

export type FinanceiroSerieMensal = {
  periodo: string;
  receita: number;
  despesas: number;
  resultado: number;
};

export type FinanceiroSnapshot = {
  receita: number;
  despesas: number;
  lucro: number;
  margem: number | null;
  quantidadeReceitas?: number | null;
  quantidadeDespesas?: number | null;
  periodo?: string | null;
  atualizado_em?: string | null;
  serieMensal?: FinanceiroSerieMensal[];
  historicoStatus?: "available" | "empty" | "partial" | "unavailable";
};

export type FinanceiroSnapshotOptions = {
  fonte?: "basica" | "consolidada";
};

function readFiniteNumber(row: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const value = row[key];
    if (value === null || value === undefined || value === "") continue;
    const parsed = typeof value === "number" ? value : Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function readText(row: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

function emptySnapshot(): FinanceiroSnapshot {
  return { receita: 0, despesas: 0, lucro: 0, margem: null };
}

async function getConsolidatedSnapshot(
  supabase: Awaited<ReturnType<typeof createSSRClient>>,
  userId: string
): Promise<ApiResponse<FinanceiroSnapshot>> {
  const [
    { data: summary, error: summaryError },
    { data: monthlyRows, error: monthlyError },
  ] = await Promise.all([
    supabase
      .from("vw_financeiro_resumo")
      .select("total_receitas, total_despesas, lucro, qtde_receitas, qtde_despesas")
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("financeiro_mensal_view")
      .select("periodo, receita_total, custo_total, resultado_operacional")
      .eq("user_id", userId)
      .order("periodo", { ascending: false })
      .limit(6),
  ]);

  if (summaryError) {
    console.error("[FINANCEIRO_SNAPSHOT][RESUMO]", summaryError.code ?? "query_failed");
    return normalizeApiResponse(emptySnapshot(), "financeiro_snapshot_query_failed");
  }

  if (!summary) {
    return normalizeApiResponse(emptySnapshot(), "financeiro_snapshot_empty");
  }

  const row = summary as Record<string, unknown>;
  const receita = readFiniteNumber(row, ["total_receitas"]);
  const despesas = readFiniteNumber(row, ["total_despesas"]);
  const lucro = readFiniteNumber(row, ["lucro"]);
  const quantidadeReceitas = readFiniteNumber(row, ["qtde_receitas"]);
  const quantidadeDespesas = readFiniteNumber(row, ["qtde_despesas"]);

  const missing = [
    receita === null ? "receita" : null,
    despesas === null ? "despesas" : null,
    lucro === null ? "resultado" : null,
  ].filter((value): value is string => value !== null);

  if (missing.length > 0) {
    return normalizeApiResponse(
      {
        ...emptySnapshot(),
        receita: receita ?? 0,
        despesas: despesas ?? 0,
        lucro: lucro ?? 0,
        historicoStatus: "partial",
      },
      "financeiro_snapshot_incomplete:" + missing.join(",")
    );
  }

  let serieMensal: FinanceiroSerieMensal[] = [];
  let historicoStatus: FinanceiroSnapshot["historicoStatus"] = "empty";

  if (monthlyError) {
    console.error("[FINANCEIRO_SNAPSHOT][MENSAL]", monthlyError.code ?? "query_failed");
    historicoStatus = "unavailable";
  } else {
    const mapped = (monthlyRows ?? []).map((item) => {
      const monthly = item as Record<string, unknown>;
      const periodo = readText(monthly, ["periodo"]);
      const receitaMes = readFiniteNumber(monthly, ["receita_total"]);
      const despesasMes = readFiniteNumber(monthly, ["custo_total"]);
      const resultadoMes = readFiniteNumber(monthly, ["resultado_operacional"]);

      if (
        !periodo ||
        receitaMes === null ||
        despesasMes === null ||
        resultadoMes === null
      ) {
        return null;
      }

      return {
        periodo,
        receita: receitaMes,
        despesas: despesasMes,
        resultado: resultadoMes,
      };
    });

    if (mapped.some((item) => item === null)) {
      historicoStatus = "partial";
    } else {
      serieMensal = (mapped as FinanceiroSerieMensal[]).reverse();
      historicoStatus = serieMensal.length > 0 ? "available" : "empty";
    }
  }

  return normalizeApiResponse(
    {
      receita,
      despesas,
      lucro,
      margem: receita > 0 ? Number(((lucro / receita) * 100).toFixed(2)) : null,
      quantidadeReceitas,
      quantidadeDespesas,
      periodo: "Consolidado do histórico financeiro disponível",
      atualizado_em: null,
      serieMensal,
      historicoStatus,
    },
    null
  );
}

export async function getFinanceiroSnapshot(
  options: FinanceiroSnapshotOptions = {}
): Promise<ApiResponse<FinanceiroSnapshot>> {
  try {
    const supabase = await createSSRClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return normalizeApiResponse(emptySnapshot(), "no_session");
    }

    // CFO: views existentes, leitura limitada à identidade autenticada.
    if (options.fonte === "consolidada") {
      return getConsolidatedSnapshot(supabase, user.id);
    }

    // Mantém o contrato atual do Financeiro Básico sem alteração.
    const { data, error } = await supabase
      .from("financeiro_basico_view")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) {
      return normalizeApiResponse(emptySnapshot(), "financeiro_snapshot_query_failed");
    }

    if (!data) {
      return normalizeApiResponse(emptySnapshot(), "financeiro_snapshot_empty");
    }

    const row = data as Record<string, unknown>;
    const receita = readFiniteNumber(row, [
      "receita", "kpi_receita", "total_receita", "receita_total", "receita_bruta",
    ]);
    const despesas = readFiniteNumber(row, [
      "despesas", "kpi_despesas", "total_despesas", "custos_totais", "despesas_operacionais",
    ]);
    const lucro = readFiniteNumber(row, [
      "lucro", "resultado", "resultado_operacional",
    ]);

    const missing = [
      receita === null ? "receita" : null,
      despesas === null ? "despesas" : null,
      lucro === null ? "resultado" : null,
    ].filter((value): value is string => value !== null);

    if (missing.length > 0) {
      return normalizeApiResponse(
        {
          receita: receita ?? 0,
          despesas: despesas ?? 0,
          lucro: lucro ?? 0,
          margem: null,
        },
        "financeiro_snapshot_incomplete:" + missing.join(",")
      );
    }

    const margemInformada = readFiniteNumber(row, [
      "margem", "margem_percentual", "margem_operacional_pct",
    ]);
    const margem = margemInformada ?? (receita > 0 ? (lucro / receita) * 100 : null);

    return normalizeApiResponse(
      {
        receita,
        despesas,
        lucro,
        margem,
        periodo: readText(row, ["periodo", "mes_referencia", "competencia"]),
        atualizado_em: readText(row, ["atualizado_em", "updated_at", "data_atualizacao"]),
      },
      null
    );
  } catch (error) {
    console.error(
      "[FINANCEIRO_SNAPSHOT] Falha de leitura:",
      error instanceof Error ? error.name : "unknown_error"
    );
    return normalizeApiResponse(emptySnapshot(), "financeiro_snapshot_runtime_error");
  }
}
