import { NextRequest, NextResponse } from "next/server";
import { getAdminRtvContext, isUuid, listAuthUsers, rtvJsonError } from "@/app/api/admin/rtv/_lib/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function readAllRtvRows(
  loadPage: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: { code?: string; message?: string } | null }>
): Promise<any[]> {
  const pageSize = 1000;
  const rows: any[] = [];

  for (let page = 0; page < 1000; page += 1) {
    const { data, error } = await loadPage(page * pageSize, (page + 1) * pageSize - 1);
    if (error) {
      const failure = new Error(error.message ?? "rtv_history_query_failed") as Error & { code?: string };
      failure.code = error.code;
      throw failure;
    }

    const batch = data ?? [];
    rows.push(...batch);
    if (batch.length < pageSize) return rows;
  }

  throw new Error("rtv_history_pagination_limit_exceeded");
}

export async function GET() {
  try {
    const auth = await getAdminRtvContext();
    if ("response" in auth) return auth.response;

    const [rtvResult, adminResult, activeAssignments, users, subscriptionsResult, salesResult, codesResult, historyResult] = await Promise.all([
      auth.service
        .from("rtv_colaboradores")
        .select("id,user_id,nome,email,ativo,criado_em,atualizado_em")
        .order("criado_em", { ascending: false }),
      auth.service.from("admin_users").select("user_id"),
      auth.service.from("rtv_carteira").select("produtor_user_id,rtv_id").eq("status", "ativa"),
      listAuthUsers(auth.service),
      auth.service
        .from("assinaturas")
        .select("id,user_id,plano,status,data_inicio,data_fim")
        .eq("status", "ativo")
        .order("criado_em", { ascending: false })
        .limit(1000),
      auth.service.from("rtv_atribuicoes_vendas").select("assinatura_id"),
      auth.service.from("rtv_colaboradores").select("id,codigo_indicacao"),
      Promise.all([
        readAllRtvRows((from, to) => auth.service
          .from("rtv_indicacoes")
          .select("id,rtv_id,produtor_user_id,codigo_indicacao,origem,vinculo_status,etapa_funil,utm_source,utm_medium,utm_campaign,criado_em")
          .order("criado_em", { ascending: false })
          .range(from, to)),
        readAllRtvRows((from, to) => auth.service
          .from("rtv_atividades")
          .select("id,rtv_id,produtor_user_id,tipo,titulo,descricao,proxima_acao,status,criado_em")
          .order("criado_em", { ascending: false })
          .range(from, to)),
      ]).then(([indicacoes, atividades]) => ({
        indicacoes: { data: indicacoes, error: null },
        atividades: { data: atividades, error: null },
      })).catch((error) => ({
        indicacoes: { data: [], error },
        atividades: { data: [], error },
      })),
    ]);

    if (rtvResult.error || adminResult.error || activeAssignments.error || subscriptionsResult.error || salesResult.error) {
      const error = rtvResult.error ?? adminResult.error ?? activeAssignments.error ?? subscriptionsResult.error ?? salesResult.error;
      if (error?.code === "42P01") return rtvJsonError("rtv_schema_not_ready", 503);
      console.error("[ADMIN_RTV][GET]", error?.code);
      return rtvJsonError("rtv_query_failed", 500);
    }

    const codeByRtvId = new Map<string, string>();
    if (!codesResult.error) {
      for (const row of codesResult.data ?? []) codeByRtvId.set(row.id, row.codigo_indicacao);
    } else if (codesResult.error.code !== "42703") {
      console.error("[ADMIN_RTV][CODES]", codesResult.error.code);
    }

    const rtvNameById = new Map((rtvResult.data ?? []).map((item) => [item.id, item.nome]));
    const rtvUsers = new Set((rtvResult.data ?? []).map((item) => item.user_id));
    const adminUsers = new Set((adminResult.data ?? []).map((item) => item.user_id));
    const assignedProducers = new Set((activeAssignments.data ?? []).map((item) => item.produtor_user_id));
    const activeRtvByProducer = new Map((activeAssignments.data ?? []).map((item) => [item.produtor_user_id, item.rtv_id]));
    const attributedSubscriptionIds = new Set((salesResult.data ?? []).map((item) => item.assinatura_id));
    const emailByUserId = new Map(users.map((user) => [user.id, user.email ?? ""]));
    const eligibleUsers = users
      .filter((user) => !rtvUsers.has(user.id) && !adminUsers.has(user.id))
      .map((user) => ({ id: user.id, email: user.email ?? "", created_at: user.created_at }));
    const producersAvailable = eligibleUsers.filter((user) => !assignedProducers.has(user.id));
    const subscriptionsAvailable = (subscriptionsResult.data ?? [])
      .filter((subscription) => !attributedSubscriptionIds.has(subscription.id) && activeRtvByProducer.has(subscription.user_id))
      .map((subscription) => ({
        id: subscription.id,
        user_id: subscription.user_id,
        rtv_id: activeRtvByProducer.get(subscription.user_id),
        plano: subscription.plano,
        produtor_email: emailByUserId.get(subscription.user_id) ?? "",
        data_inicio: subscription.data_inicio,
      }));

    const colaboradores = (rtvResult.data ?? []).map((item) => ({
      ...item,
      codigo_indicacao: codeByRtvId.get(item.id) ?? null,
    }));

    const historyError = historyResult.indicacoes.error ?? historyResult.atividades.error;
    const indicacoes = historyResult.indicacoes.error
      ? []
      : (historyResult.indicacoes.data ?? []).map((item) => ({
          ...item,
          rtv_nome: item.rtv_id ? (rtvNameById.get(item.rtv_id) ?? "RTV não localizado") : null,
          produtor_email: emailByUserId.get(item.produtor_user_id) ?? "",
        }));
    const atividades = historyResult.atividades.error
      ? []
      : (historyResult.atividades.data ?? []).map((item) => ({
          ...item,
          rtv_nome: rtvNameById.get(item.rtv_id) ?? "RTV não localizado",
          produtor_email: emailByUserId.get(item.produtor_user_id) ?? "",
        }));
    if (historyError && historyError.code !== "42P01" && historyError.code !== "42703") {
      console.error("[ADMIN_RTV][HISTORY]", historyError.code ?? historyError.message ?? "history_query_failed");
    }

    return NextResponse.json(
      {
        colaboradores,
        usuarios_disponiveis: eligibleUsers,
        produtores_disponiveis: producersAvailable,
        assinaturas_disponiveis: subscriptionsAvailable,
        indicacoes,
        atividades,
        historico_completo: !historyError,
        historico_erro: historyError?.code === "42P01" || historyError?.code === "42703" ? "rtv_referral_migration_not_applied" : historyError ? "rtv_history_query_failed" : null,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    console.error("[ADMIN_RTV][GET]", error);
    return rtvJsonError("internal_error", 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await getAdminRtvContext();
    if ("response" in auth) return auth.response;

    let body: Record<string, unknown>;
    try { body = await request.json(); } catch { return rtvJsonError("invalid_json", 400); }

    const { error: schemaError } = await auth.service
      .from("rtv_colaboradores")
      .select("id")
      .limit(1);
    if (schemaError) {
      if (schemaError.code === "42P01") return rtvJsonError("rtv_schema_not_ready", 503);
      console.error("[ADMIN_RTV][POST][SCHEMA]", schemaError.code);
      return rtvJsonError("rtv_schema_check_failed", 500);
    }

    const nome = typeof body.nome === "string" ? body.nome.trim() : "";
    const existingUserId = isUuid(body.user_id) ? body.user_id : undefined;
    const emailInput = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";

    if (nome.length < 2 || nome.length > 120) return rtvJsonError("invalid_name", 400);
    if (body.user_id !== undefined && !existingUserId) return rtvJsonError("invalid_user_id", 400);
    if (!existingUserId && (!/^\S+@\S+\.\S+$/.test(emailInput) || emailInput.length > 254)) {
      return rtvJsonError("invalid_email", 400);
    }

    let userIdResolved: string;
    let emailResolved: string;
    let inviteSent = false;

    if (existingUserId) {
      const { data, error } = await auth.service.auth.admin.getUserById(existingUserId);
      if (error || !data.user) return rtvJsonError("user_not_found", 404);
      userIdResolved = data.user.id;
      emailResolved = (data.user.email ?? "").toLowerCase();
      if (!emailResolved) return rtvJsonError("user_without_email", 400);
    } else {
      const users = await listAuthUsers(auth.service);
      const existing = users.find((user) => (user.email ?? "").toLowerCase() === emailInput);
      if (existing) return rtvJsonError("email_already_registered_use_existing_user", 409);

      const { data, error } = await auth.service.auth.admin.inviteUserByEmail(emailInput, {
        data: { full_name: nome, app_source: "pecuariatech_rtv" },
      });
      if (error || !data.user) {
        console.error("[ADMIN_RTV][INVITE]", error?.code ?? "missing_user");
        return rtvJsonError("rtv_invitation_failed", 500);
      }
      userIdResolved = data.user.id;
      emailResolved = (data.user.email ?? emailInput).toLowerCase();
      inviteSent = true;
    }

    const [adminLookup, rtvLookup] = await Promise.all([
      auth.service.from("admin_users").select("user_id").eq("user_id", userIdResolved).maybeSingle(),
      auth.service.from("rtv_colaboradores").select("id").eq("user_id", userIdResolved).maybeSingle(),
    ]);

    if (adminLookup.error || rtvLookup.error) {
      console.error("[ADMIN_RTV][POST][LOOKUP]", adminLookup.error?.code ?? rtvLookup.error?.code);
      return rtvJsonError("rtv_identity_lookup_failed", 500);
    }
    if (adminLookup.data) return rtvJsonError("admin_cannot_be_rtv", 409);
    if (rtvLookup.data) return rtvJsonError("rtv_already_registered", 409);

    const { data: colaborador, error } = await auth.service
      .from("rtv_colaboradores")
      .insert({
        user_id: userIdResolved,
        nome,
        email: emailResolved,
        ativo: true,
        criado_por: auth.userId,
      })
      .select("id,user_id,nome,email,ativo,criado_em")
      .single();

    if (error || !colaborador) {
      console.error("[ADMIN_RTV][POST]", error?.code);
      return NextResponse.json(
        { error: inviteSent ? "invite_sent_but_rtv_link_failed" : "rtv_record_creation_failed", invite_sent: inviteSent },
        { status: 500, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    return NextResponse.json(
      { success: true, invite_sent: inviteSent, colaborador },
      { status: 201, headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    console.error("[ADMIN_RTV][POST]", error);
    return rtvJsonError("internal_error", 500);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await getAdminRtvContext();
    if ("response" in auth) return auth.response;

    let body: Record<string, unknown>;
    try { body = await request.json(); } catch { return rtvJsonError("invalid_json", 400); }

    const rtvId = body.rtv_id;
    const ativo = body.ativo;
    if (!isUuid(rtvId) || typeof ativo !== "boolean") return rtvJsonError("invalid_parameters", 400);

    const { data, error } = await auth.service
      .from("rtv_colaboradores")
      .update({ ativo, atualizado_em: new Date().toISOString() })
      .eq("id", rtvId)
      .select("id,user_id,nome,email,ativo,criado_em,atualizado_em")
      .maybeSingle();

    if (error) {
      console.error("[ADMIN_RTV][PATCH]", error.code);
      return rtvJsonError("rtv_update_failed", 500);
    }
    if (!data) return rtvJsonError("rtv_not_found", 404);

    return NextResponse.json({ success: true, colaborador: data }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("[ADMIN_RTV][PATCH]", error);
    return rtvJsonError("internal_error", 500);
  }
}
