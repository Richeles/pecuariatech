// Next.js 16 — Monitoramento agendado do CFO Ultra
// Preserva o Vercel Cron existente e a autorização CRON_SECRET.
// Sem registros financeiros, não gera decisão, histórico ou alerta artificial.

import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isCronRequestAuthorized } from "@/app/api/_lib/isCronRequestAuthorized";
import { getCfoUltraEvaluation } from "@/app/services/financeiro/getCfoUltraEvaluation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function serverSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!url || !serviceRoleKey) {
    throw new Error("supabase_server_config_missing");
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export async function GET(request: Request) {
  if (!isCronRequestAuthorized(request)) {
    return NextResponse.json({ erro: "Não autorizado." }, { status: 401 });
  }

  try {
    const supabase = serverSupabase();

    // A rotina agendada opera somente sobre a conta institucional Admin Master.
    const { data: masters, error: masterError } = await supabase
      .from("admin_users")
      .select("user_id")
      .eq("role", "master")
      .eq("ativo", true)
      .limit(2);

    if (masterError) {
      throw new Error("admin_master_source_unavailable");
    }

    if (!masters?.length) {
      return NextResponse.json(
        { ok: false, status: "admin_master_not_configured" },
        { status: 503 }
      );
    }

    if (masters.length !== 1) {
      return NextResponse.json(
        { ok: false, status: "admin_master_scope_ambiguous" },
        { status: 503 }
      );
    }

    const userId = String(masters[0].user_id ?? "");
    if (!userId) {
      throw new Error("admin_master_identity_invalid");
    }

    const evaluation = await getCfoUltraEvaluation(supabase, userId);

    // Conta recém-limpa ou ainda sem lançamentos reais: não registra zeros,
    // não cria histórico e não dispara alerta crítico artificial.
    if (evaluation.status === "sem_dados") {
      return NextResponse.json({
        ok: true,
        status: "sem_dados",
        avaliacao: evaluation.avaliacao,
        source: evaluation.source,
        generated_at: evaluation.generated_at,
        history_written: false,
        alert_sent: false,
      });
    }

    const { error: historyError } = await supabase
      .from("cfo_decisoes")
      .insert({
        origem: "CFO Ultra",
        nivel: evaluation.avaliacao.nivel,
        resultado_operacional: evaluation.avaliacao.resultado_operacional,
        margem_percentual: evaluation.avaliacao.margem_percentual,
        mensagem: evaluation.avaliacao.mensagem,
      });

    if (historyError) {
      console.error("[CFO_ULTRA][HISTORY]", historyError.code ?? "insert_failed");
      throw new Error("cfo_history_persistence_failed");
    }

    // A fonte cfo_alertas não existe no schema Production atual. Não chamar
    // /api/cfo/alertas/enviar, pois essa rota consulta uma DRE global não
    // segmentada pelo titular. Retornar explicitamente alerta pendente.
    const alertPending = evaluation.avaliacao.nivel === "critico";

    return NextResponse.json({
      ok: true,
      status: alertPending ? "alerta_pendente_de_destino" : "sem_alerta",
      avaliacao: evaluation.avaliacao,
      source: evaluation.source,
      generated_at: evaluation.generated_at,
      analyzed_records: evaluation.analyzed_records,
      history_written: true,
      alert_sent: false,
      alert_reason: alertPending
        ? "destino_de_alertas_nao_homologado_por_titular"
        : null,
    });
  } catch (error) {
    const reason =
      error instanceof Error ? error.message : "cfo_monitor_runtime_unavailable";
    console.error("[CFO_ULTRA][MONITOR]", reason);

    return NextResponse.json(
      {
        ok: false,
        erro: "Erro no monitoramento CFO Ultra",
        reason,
      },
      { status: 503 }
    );
  }
}
