import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getRtvContext } from "@/app/api/rtv/_lib/context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const result = await getRtvContext();
    if ("error" in result) {
      return NextResponse.json({ error: result.error }, {
        status: result.status,
        headers: { "Cache-Control": "private, no-store" },
      });
    }

    const { supabase, rtv } = result.context;
    const [carteiraResult, atividadesResult, vendasResult] = await Promise.all([
      supabase
        .from("rtv_carteira")
        .select("id,produtor_user_id,status,data_atribuicao,data_encerramento,motivo_encerramento")
        .eq("rtv_id", rtv.id)
        .eq("status", "ativa")
        .order("data_atribuicao", { ascending: false }),
      supabase
        .from("rtv_atividades")
        .select("id,produtor_user_id,tipo,titulo,descricao,proxima_acao,status,criado_em")
        .eq("rtv_id", rtv.id)
        .order("criado_em", { ascending: false })
        .limit(100),
      supabase
        .from("rtv_atribuicoes_vendas")
        .select("id,produtor_user_id,assinatura_id,atribuido_em")
        .eq("rtv_id", rtv.id)
        .order("atribuido_em", { ascending: false })
        .limit(100),
    ]);

    const queryError = carteiraResult.error ?? atividadesResult.error ?? vendasResult.error;
    if (queryError) {
      if (queryError.code === "42P01") {
        return NextResponse.json({ error: "rtv_schema_not_ready" }, { status: 503 });
      }
      console.error("[RTV_DASHBOARD]", queryError.code);
      return NextResponse.json({ error: "rtv_dashboard_query_failed" }, { status: 500 });
    }

    const userIds = Array.from(new Set([
      ...(carteiraResult.data ?? []).map((item) => item.produtor_user_id),
      ...(atividadesResult.data ?? []).map((item) => item.produtor_user_id),
      ...(vendasResult.data ?? []).map((item) => item.produtor_user_id),
    ]));

    const serviceUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const emailById = new Map<string, string>();

    if (serviceUrl && serviceKey && userIds.length > 0) {
      const service = createClient(serviceUrl, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      const pendingIds = new Set(userIds);
      const perPage = 1000;
      for (let page = 1; page <= 1000 && pendingIds.size > 0; page += 1) {
        const { data: usersData, error: usersError } = await service.auth.admin.listUsers({ page, perPage });
        if (usersError) {
          console.error("[RTV_DASHBOARD][AUTH_USERS]", usersError.code);
          break;
        }
        for (const user of usersData.users) {
          if (pendingIds.has(user.id)) {
            emailById.set(user.id, user.email ?? "");
            pendingIds.delete(user.id);
          }
        }
        if (usersData.users.length < perPage) break;
      }
    }

    const carteira = (carteiraResult.data ?? []).map((item) => ({
      ...item,
      produtor_email: emailById.get(item.produtor_user_id) ?? "",
    }));
    const atividades = (atividadesResult.data ?? []).map((item) => ({
      ...item,
      produtor_email: emailById.get(item.produtor_user_id) ?? "",
    }));
    const vendas = (vendasResult.data ?? []).map((item) => ({
      ...item,
      produtor_email: emailById.get(item.produtor_user_id) ?? "",
    }));

    return NextResponse.json({
      rtv: { id: rtv.id, nome: rtv.nome, email: rtv.email },
      resumo: {
        produtores_ativos: carteira.length,
        atividades: atividades.length,
        vendas_atribuidas: vendas.length,
      },
      carteira,
      atividades,
      vendas,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[RTV_DASHBOARD]", error);
    return NextResponse.json({ error: "internal_error" }, { status: 500 });
  }
}
