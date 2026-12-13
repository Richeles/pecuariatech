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
    const [carteiraResult, atividadesResult, vendasResult, codigoResult, indicacoesResult] = await Promise.all([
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
      supabase
        .from("rtv_colaboradores")
        .select("codigo_indicacao")
        .eq("id", rtv.id)
        .maybeSingle(),
      supabase
        .from("rtv_indicacoes")
        .select("id,produtor_user_id,origem,vinculo_status,etapa_funil,utm_source,utm_medium,utm_campaign,criado_em")
        .eq("rtv_id", rtv.id)
        .eq("vinculo_status", "vinculado")
        .order("criado_em", { ascending: false })
        .limit(200),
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
      ...(!indicacoesResult.error ? (indicacoesResult.data ?? []).map((item) => item.produtor_user_id) : []),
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
    // A tabela/campo só aparece após a migration aprovada. Ausência no Preview
    // não interfere no painel RTV legado.
    const indicacoes = indicacoesResult.error
      ? []
      : (indicacoesResult.data ?? []).map((item) => ({
          ...item,
          produtor_email: emailById.get(item.produtor_user_id) ?? "",
        }));
    if (indicacoesResult.error && indicacoesResult.error.code !== "42P01" && indicacoesResult.error.code !== "42703") {
      console.error("[RTV_DASHBOARD][INDICACOES]", indicacoesResult.error.code);
    }
    if (codigoResult.error && codigoResult.error.code !== "42703") {
      console.error("[RTV_DASHBOARD][CODIGO]", codigoResult.error.code);
    }

    return NextResponse.json({
      rtv: { id: rtv.id, nome: rtv.nome, email: rtv.email },
      codigo_indicacao: codigoResult.error ? null : (codigoResult.data?.codigo_indicacao ?? null),
      resumo: {
        produtores_ativos: carteira.length,
        atividades: atividades.length,
        vendas_atribuidas: vendas.length,
        leads_indicados: indicacoes.length,
        conversoes: indicacoes.filter((item) => item.etapa_funil === "convertido").length,
      },
      carteira,
      atividades,
      vendas,
      indicacoes,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[RTV_DASHBOARD]", error);
    return NextResponse.json({ error: "internal_error" }, { status: 500 });
  }
}
