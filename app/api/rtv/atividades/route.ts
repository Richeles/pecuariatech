import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getRtvContext } from "@/app/api/rtv/_lib/context";
import { produtorIndicado } from "@/app/api/rtv/_lib/indicacoes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TIPOS = ["ligacao", "whatsapp", "visita", "reuniao", "oportunidade", "observacao"] as const;
const STATUS = ["aberta", "concluida", "cancelada"] as const;

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function errorResponse(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  try {
    const result = await getRtvContext();
    if ("error" in result) return errorResponse(result.error, result.status);

    let body: Record<string, unknown>;
    try { body = await request.json(); } catch { return errorResponse("invalid_json", 400); }

    const produtorUserId = body.produtor_user_id;
    const tipo = body.tipo;
    const titulo = typeof body.titulo === "string" ? body.titulo.trim() : "";
    const descricao = typeof body.descricao === "string" ? body.descricao.trim() : "";
    const proximaAcao = typeof body.proxima_acao === "string" ? body.proxima_acao : null;

    if (!isUuid(produtorUserId)) return errorResponse("invalid_producer", 400);
    if (!TIPOS.includes(tipo as (typeof TIPOS)[number])) return errorResponse("invalid_activity_type", 400);
    if (titulo.length < 3 || titulo.length > 160) return errorResponse("invalid_title", 400);
    if (descricao.length > 3000) return errorResponse("description_too_long", 400);
    if (proximaAcao && !/^\d{4}-\d{2}-\d{2}$/.test(proximaAcao)) return errorResponse("invalid_next_action_date", 400);

    const { data: assigned, error: assignmentError } = await result.context.supabase
      .from("rtv_carteira")
      .select("id")
      .eq("rtv_id", result.context.rtv.id)
      .eq("produtor_user_id", produtorUserId)
      .eq("status", "ativa")
      .maybeSingle();

    if (assignmentError) {
      console.error("[RTV_ATIVIDADES][ASSIGNMENT]", assignmentError.code);
      return errorResponse("assignment_lookup_failed", 500);
    }
    if (!assigned) return errorResponse("producer_not_in_active_portfolio", 403);
    if (!await produtorIndicado(result.context, produtorUserId)) {
      return errorResponse("producer_not_referred_by_rtv", 403);
    }

    const { data, error } = await result.context.supabase
      .from("rtv_atividades")
      .insert({
        rtv_id: result.context.rtv.id,
        produtor_user_id: produtorUserId,
        tipo,
        titulo,
        descricao: descricao || null,
        proxima_acao: proximaAcao,
        status: "aberta",
      })
      .select("id,produtor_user_id,tipo,titulo,descricao,proxima_acao,status,criado_em")
      .single();

    if (error) {
      console.error("[RTV_ATIVIDADES][POST]", error.code);
      return errorResponse(error.code === "42P01" ? "rtv_schema_not_ready" : "activity_create_failed", error.code === "42P01" ? 503 : 500);
    }

    return NextResponse.json({ success: true, atividade: data }, {
      status: 201,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("[RTV_ATIVIDADES][POST]", error);
    return errorResponse("internal_error", 500);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const result = await getRtvContext();
    if ("error" in result) return errorResponse(result.error, result.status);

    let body: Record<string, unknown>;
    try { body = await request.json(); } catch { return errorResponse("invalid_json", 400); }

    const atividadeId = body.atividade_id;
    const status = body.status;
    if (!isUuid(atividadeId)) return errorResponse("invalid_activity_id", 400);
    if (!STATUS.includes(status as (typeof STATUS)[number])) return errorResponse("invalid_status", 400);

    const { data: atividade, error: atividadeError } = await result.context.supabase
      .from("rtv_atividades")
      .select("produtor_user_id")
      .eq("id", atividadeId)
      .eq("rtv_id", result.context.rtv.id)
      .maybeSingle();
    if (atividadeError) return errorResponse("activity_lookup_failed", 500);
    if (!atividade || !await produtorIndicado(result.context, atividade.produtor_user_id)) {
      return errorResponse("activity_not_found", 404);
    }

    const serviceUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!serviceUrl || !serviceKey) return errorResponse("supabase_server_config_missing", 500);

    // A sessão já foi validada em getRtvContext. A Service Role é usada
    // somente no servidor e a atualização fica limitada ao rtv_id autenticado.
    const service = createClient(serviceUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data, error } = await service
      .from("rtv_atividades")
      .update({ status, atualizado_em: new Date().toISOString() })
      .eq("id", atividadeId)
      .eq("rtv_id", result.context.rtv.id)
      .eq("produtor_user_id", atividade.produtor_user_id)
      .select("id,status")
      .maybeSingle();

    if (error) {
      console.error("[RTV_ATIVIDADES][PATCH]", error.code);
      return errorResponse("activity_update_failed", 500);
    }
    if (!data) return errorResponse("activity_not_found", 404);

    return NextResponse.json({ success: true, atividade: data }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("[RTV_ATIVIDADES][PATCH]", error);
    return errorResponse("internal_error", 500);
  }
}
