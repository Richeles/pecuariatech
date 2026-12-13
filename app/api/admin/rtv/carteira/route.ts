import { NextRequest, NextResponse } from "next/server";
import { getAdminRtvContext, isUuid, listAuthUsers, rtvJsonError } from "@/app/api/admin/rtv/_lib/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const auth = await getAdminRtvContext();
    if ("response" in auth) return auth.response;

    const [assignments, users] = await Promise.all([
      auth.service
        .from("rtv_carteira")
        .select("id,rtv_id,produtor_user_id,status,data_atribuicao,data_encerramento,motivo_encerramento,rtv_colaboradores(nome,email)")
        .order("data_atribuicao", { ascending: false }),
      listAuthUsers(auth.service),
    ]);

    if (assignments.error) {
      if (assignments.error.code === "42P01") return rtvJsonError("rtv_schema_not_ready", 503);
      console.error("[ADMIN_RTV_CARTEIRA][GET]", {
        code: assignments.error.code,
        message: assignments.error.message,
        details: assignments.error.details,
        hint: assignments.error.hint
      });
      return rtvJsonError("carteira_query_failed", 500);
    }

    const emailById = new Map(users.map((user) => [user.id, user.email ?? ""]));
    const carteira = (assignments.data ?? []).map((item) => ({
      ...item,
      produtor_email: emailById.get(item.produtor_user_id) ?? "",
    }));

    return NextResponse.json({ carteira }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[ADMIN_RTV_CARTEIRA][GET]", error);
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
    const produtorUserId = body.produtor_user_id;
    if (!isUuid(rtvId) || !isUuid(produtorUserId)) return rtvJsonError("invalid_parameters", 400);

    const [rtvLookup, producerLookup, adminLookup] = await Promise.all([
      auth.service.from("rtv_colaboradores").select("id,ativo").eq("id", rtvId).maybeSingle(),
      auth.service.auth.admin.getUserById(produtorUserId),
      auth.service.from("admin_users").select("user_id").eq("user_id", produtorUserId).maybeSingle(),
    ]);
    const rtv = rtvLookup.data;
    const producer = producerLookup.data;
    const admin = adminLookup.data;

    if (rtvLookup.error || !rtv) return rtvJsonError("rtv_not_found", 404);
    if (producerLookup.error || !producer.user) return rtvJsonError("producer_not_found", 404);
    if (adminLookup.error) return rtvJsonError("producer_role_lookup_failed", 500);
    if (!rtv.ativo) return rtvJsonError("rtv_inactive", 409);
    if (admin) return rtvJsonError("admin_cannot_be_producer", 409);

    const { data: alreadyRtv, error: alreadyRtvError } = await auth.service
      .from("rtv_colaboradores")
      .select("id")
      .eq("user_id", produtorUserId)
      .maybeSingle();
    if (alreadyRtvError) return rtvJsonError("producer_role_lookup_failed", 500);
    if (alreadyRtv) return rtvJsonError("rtv_account_cannot_be_producer", 409);

    const { data: activeAssignment, error: activeAssignmentError } = await auth.service
      .from("rtv_carteira")
      .select("id,rtv_id")
      .eq("produtor_user_id", produtorUserId)
      .eq("status", "ativa")
      .maybeSingle();
    if (activeAssignmentError) return rtvJsonError("producer_assignment_lookup_failed", 500);
    if (activeAssignment) return rtvJsonError("producer_already_assigned_close_current_first", 409);

    const { data, error } = await auth.service
      .from("rtv_carteira")
      .insert({
        rtv_id: rtvId,
        produtor_user_id: produtorUserId,
        status: "ativa",
        atribuido_por: auth.userId,
      })
      .select("id,rtv_id,produtor_user_id,status,data_atribuicao")
      .single();

    if (error || !data) {
      console.error("[ADMIN_RTV_CARTEIRA][POST]", error?.code);
      if (error?.code === "23505") return rtvJsonError("producer_already_assigned", 409);
      return rtvJsonError("assignment_failed", 500);
    }

    // Compatibilidade: quando o produtor recebe uma carteira manual, registra
    // a etapa no livro de indicações sem substituir origem/UTMs já capturados.
    try {
      const { data: existingIndication, error: lookupError } = await auth.service
        .from("rtv_indicacoes")
        .select("id")
        .eq("produtor_user_id", produtorUserId)
        .maybeSingle();

      if (!lookupError && existingIndication) {
        await auth.service
          .from("rtv_indicacoes")
          .update({ rtv_id: rtvId, vinculo_status: "vinculado" })
          .eq("id", existingIndication.id);
      } else if (!lookupError) {
        await auth.service
          .from("rtv_indicacoes")
          .insert({
            produtor_user_id: produtorUserId,
            rtv_id: rtvId,
            origem: "admin_manual",
            vinculo_status: "vinculado",
            etapa_funil: "novo_lead",
          });
      } else if (lookupError.code !== "42P01") {
        console.warn("[ADMIN_RTV_CARTEIRA][INDICACAO]", lookupError.code);
      }
    } catch (indicationError) {
      console.warn("[ADMIN_RTV_CARTEIRA][INDICACAO]", indicationError instanceof Error ? indicationError.name : "unknown_error");
    }

    return NextResponse.json({ success: true, assignment: data }, {
      status: 201,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("[ADMIN_RTV_CARTEIRA][POST]", error);
    return rtvJsonError("internal_error", 500);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await getAdminRtvContext();
    if ("response" in auth) return auth.response;

    let body: Record<string, unknown>;
    try { body = await request.json(); } catch { return rtvJsonError("invalid_json", 400); }

    const assignmentId = body.assignment_id;
    const motivo = typeof body.motivo_encerramento === "string" ? body.motivo_encerramento.trim().slice(0, 500) : null;
    if (!isUuid(assignmentId)) return rtvJsonError("invalid_assignment_id", 400);

    const { data, error } = await auth.service
      .from("rtv_carteira")
      .update({ status: "encerrada", data_encerramento: new Date().toISOString(), motivo_encerramento: motivo })
      .eq("id", assignmentId)
      .eq("status", "ativa")
      .select("id,rtv_id,produtor_user_id,status,data_atribuicao,data_encerramento,motivo_encerramento")
      .maybeSingle();

    if (error) {
      console.error("[ADMIN_RTV_CARTEIRA][PATCH]", error.code);
      return rtvJsonError("assignment_close_failed", 500);
    }
    if (!data) return rtvJsonError("active_assignment_not_found", 404);

    return NextResponse.json({ success: true, assignment: data }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("[ADMIN_RTV_CARTEIRA][PATCH]", error);
    return rtvJsonError("internal_error", 500);
  }
}
