// ======================================================
// PecuariaTech
// Financeiro Snapshot Runtime — Fonte Y
// ======================================================

import { createSSRClient } from "@/app/lib/supabase/server";
import { normalizeApiResponse, type ApiResponse } from "@/app/lib/runtime-normalizer";

export type FinanceiroSnapshot = {
  receita: number;
  despesas: number;
  lucro: number;
  margem: number | null;
  periodo?: string | null;
  atualizado_em?: string | null;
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

export async function getFinanceiroSnapshot(): Promise<ApiResponse<FinanceiroSnapshot>> {
  try {
    const supabase = await createSSRClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return normalizeApiResponse(emptySnapshot(), "no_session");
    }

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
        `financeiro_snapshot_incomplete:${missing.join(",")}`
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
    console.error("[FINANCEIRO_SNAPSHOT] Falha de leitura:", error instanceof Error ? error.name : "unknown_error");
    return normalizeApiResponse(emptySnapshot(), "financeiro_snapshot_runtime_error");
  }
}
