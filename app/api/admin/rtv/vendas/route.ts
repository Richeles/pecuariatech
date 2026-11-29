import { NextRequest, NextResponse } from "next/server";
import { getAdminRtvContext, isUuid, rtvJsonError } from "@/app/api/admin/rtv/_lib/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const auth = await getAdminRtvContext();
    if ("response" in auth) return auth.response;

    const { data, error } = await auth.service
      .from("rtv_atribuicoes_vendas")
      .select("id,rtv_id,produtor_user_id,assinatura_id,atribuido_em,rtv_colaboradores(nome,email)")
      .order("atribuido_em", { ascending: false })
      .limit(200);

    if (error) {
      if (error.code === "42P01") return rtvJsonError("rtv_schema_not_ready", 503);
      console.error("[ADMIN_RTV_VENDAS][GET]", {
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint
      });
      return rtvJsonError("sales_query_failed", 500);
    }

    return NextResponse.json({ vendas: data ?? [] }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("[ADMIN_RTV_VENDAS][GET]", error);
    return rtvJsonError("internal_error", 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await getAdminRtvContext();
    if ("response" in auth) return auth.response;

    let body: Record<string, unknown>;
    try { body = await request.json(); } catch { return rtvJsonError("invalid_json", 400); }

    const rtvId = body.rtv_id;
    const assinaturaId = body.assinatura_id;
    if (!isUuid(rtvId) || !isUuid(assinaturaId)) return rtvJsonError("invalid_parameters", 400);

    const [{ data: rtv, error: rtvError }, { data: assinatura, error: assinaturaError }] = await Promise.all([
      auth.service.from("rtv_colaboradores").select("id,ativo").eq("id", rtvId).maybeSingle(),
      auth.service.from("assinaturas").select("id,user_id,status,plano").eq("id", assinaturaId).maybeSingle(),
    ]);

    if (rtvError || !rtv) return rtvJsonError("rtv_not_found", 404);
    if (!rtv.ativo) return rtvJsonError("rtv_inactive", 409);
    if (assinaturaError || !assinatura) return rtvJsonError("subscription_not_found", 404);
    if (assinatura.status !== "ativo") return rtvJsonError("subscription_not_active", 409);

    const { data: assignment, error: assignmentError } = await auth.service
      .from("rtv_carteira")
      .select("id")
      .eq("rtv_id", rtvId)
      .eq("produtor_user_id", assinatura.user_id)
      .eq("status", "ativa")
      .maybeSingle();

    if (assignmentError) return rtvJsonError("producer_assignment_lookup_failed", 500);
    if (!assignment) return rtvJsonError("producer_not_in_rtv_active_portfolio", 409);

    const { data, error } = await auth.service
      .from("rtv_atribuicoes_vendas")
      .insert({
        rtv_id: rtvId,
        produtor_user_id: assinatura.user_id,
        assinatura_id: assinatura.id,
        atribuido_por: auth.userId,
      })
      .select("id,rtv_id,produtor_user_id,assinatura_id,atribuido_em")
      .single();

    if (error) {
      if (error.code === "23505") return rtvJsonError("subscription_already_attributed", 409);
      console.error("[ADMIN_RTV_VENDAS][POST]", error.code);
      return rtvJsonError("sale_attribution_failed", 500);
    }

    return NextResponse.json({ success: true, atribuicao: data }, {
      status: 201,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("[ADMIN_RTV_VENDAS][POST]", error);
    return rtvJsonError("internal_error", 500);
  }
}
