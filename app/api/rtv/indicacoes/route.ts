import { NextRequest, NextResponse } from "next/server";
import { getRtvContext } from "@/app/api/rtv/_lib/context";
import { codigoProprio } from "@/app/api/rtv/_lib/indicacoes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ETAPAS_EDITAVEIS = ["novo_lead", "contato_iniciado", "negociacao", "perdido"] as const;

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function errorResponse(error: string, status: number) {
  return NextResponse.json({ error }, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

// O RTV pode atualizar apenas a etapa dos leads que pertencem à sua própria carteira.
// "convertido" é reservado ao evento de notificação do pagamento aprovado.
export async function PATCH(request: NextRequest) {
  try {
    const result = await getRtvContext();
    if ("error" in result) return errorResponse(result.error, result.status);

    let body: Record<string, unknown>;
    try { body = await request.json(); } catch { return errorResponse("invalid_json", 400); }

    const indicacaoId = body.indicacao_id;
    const etapa = body.etapa_funil;

    if (!isUuid(indicacaoId)) return errorResponse("invalid_indication_id", 400);
    if (!ETAPAS_EDITAVEIS.includes(etapa as (typeof ETAPAS_EDITAVEIS)[number])) {
      return errorResponse("invalid_funnel_stage", 400);
    }

    const codigo = await codigoProprio(result.context);
    if (!codigo) return errorResponse("indication_not_found", 404);

    const { data, error } = await result.context.supabase
      .from("rtv_indicacoes")
      .update({ etapa_funil: etapa })
      .eq("id", indicacaoId)
      .eq("rtv_id", result.context.rtv.id)
      .eq("codigo_indicacao", codigo)
      .eq("origem", "rtv_link")
      .eq("vinculo_status", "vinculado")
      .neq("etapa_funil", "convertido")
      .select("id,etapa_funil,atualizado_em")
      .maybeSingle();

    if (error) {
      console.error("[RTV_INDICACOES][PATCH]", error.code);
      return errorResponse(
        error.code === "42P01" ? "rtv_schema_not_ready" : "funnel_stage_update_failed",
        error.code === "42P01" ? 503 : 500
      );
    }
    if (!data) return errorResponse("indication_not_found_or_already_converted", 404);

    return NextResponse.json({ success: true, indicacao: data }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("[RTV_INDICACOES][PATCH]", error);
    return errorResponse("internal_error", 500);
  }
}
