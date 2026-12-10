import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getRtvContext } from "@/app/api/rtv/_lib/context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseSaleObservation(value: unknown): {
  plano_vendido?: string;
  periodo_vendido?: string;
  pagamento_confirmado_em?: string;
} | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : null;
  } catch {
    return null;
  }
}

function paymentIdFromEventKey(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return value.match(/^mp-payment:(.+):approved$/)?.[1] ?? null;
}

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
        .select("id,produtor_user_id,assinatura_id,atribuido_em,observacao")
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
    // The project Database type does not declare every legacy RTV table yet.
    // Keep this server-only privileged client untyped locally and constrain each SELECT explicitly.
    let service: any = null;

    if (serviceUrl && serviceKey && userIds.length > 0) {
      service = createClient(serviceUrl, serviceKey, {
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
    const salesRows = vendasResult.data ?? [];
    const signatureIds = Array.from(new Set(salesRows.map((item) => item.assinatura_id)));
    const assinaturaById = new Map<string, {
      plano: string;
      status: string;
      data_inicio: string | null;
      data_fim: string | null;
    }>();
    const notificationBySignature = new Map<string, {
      tipo: string;
      plano: string | null;
      ocorrido_em: string | null;
      chave_evento: string | null;
    }>();
    const periodByPayment = new Map<string, string>();

    if (service && signatureIds.length > 0) {
      const [assinaturasResult, notificationsResult] = await Promise.all([
        service
          .from("assinaturas")
          .select("id,plano,status,data_inicio,data_fim")
          .in("id", signatureIds),
        service
          .from("rtv_notificacoes")
          .select("assinatura_id,tipo,payload,ocorrido_em,chave_evento")
          .eq("rtv_id", rtv.id)
          .in("assinatura_id", signatureIds)
          .in("tipo", ["venda_confirmada", "pagamento_confirmado"])
          .order("ocorrido_em", { ascending: true }),
      ]);

      if (!assinaturasResult.error) {
        for (const item of assinaturasResult.data ?? []) assinaturaById.set(item.id, item);
      } else {
        console.warn("[RTV_DASHBOARD][ASSINATURAS]", assinaturasResult.error.code);
      }

      if (!notificationsResult.error) {
        for (const item of notificationsResult.data ?? []) {
          const current = notificationBySignature.get(item.assinatura_id);
          const plano = typeof item.payload?.plano === "string" ? item.payload.plano : null;
          if (!current || (item.tipo === "venda_confirmada" && current.tipo !== "venda_confirmada")) {
            notificationBySignature.set(item.assinatura_id, {
              tipo: item.tipo,
              plano,
              ocorrido_em: item.ocorrido_em,
              chave_evento: item.chave_evento,
            });
          }
        }

        const paymentIds = Array.from(new Set(
          (notificationsResult.data ?? [])
            .map((item) => paymentIdFromEventKey(item.chave_evento))
            .filter((item): item is string => Boolean(item))
        ));
        if (paymentIds.length > 0) {
          const paymentPeriods = await service
            .from("financeiro_logs")
            .select("payment_id,periodo")
            .in("payment_id", paymentIds);
          if (!paymentPeriods.error) {
            for (const item of paymentPeriods.data ?? []) {
              if (typeof item.periodo === "string") periodByPayment.set(item.payment_id, item.periodo);
            }
          }
        }
      } else {
        console.warn("[RTV_DASHBOARD][NOTIFICACOES]", notificationsResult.error.code);
      }
    }

    const vendas = salesRows.map((item) => {
      const snapshot = parseSaleObservation(item.observacao);
      const assinatura = assinaturaById.get(item.assinatura_id) ?? null;
      const notification = notificationBySignature.get(item.assinatura_id) ?? null;
      const planoHistorico = snapshot?.plano_vendido ?? notification?.plano ?? null;
      const paymentId = paymentIdFromEventKey(notification?.chave_evento);
      return {
        id: item.id,
        produtor_user_id: item.produtor_user_id,
        produtor_email: emailById.get(item.produtor_user_id) ?? "",
        assinatura_id: item.assinatura_id,
        atribuido_em: item.atribuido_em,
        plano_vendido: planoHistorico ?? assinatura?.plano ?? null,
        plano_historico_confirmado: Boolean(snapshot?.plano_vendido || notification?.tipo === "venda_confirmada"),
        periodo_vendido: snapshot?.periodo_vendido ?? (paymentId ? periodByPayment.get(paymentId) ?? null : null),
        data_pagamento_confirmado: snapshot?.pagamento_confirmado_em ?? notification?.ocorrido_em ?? null,
        assinatura: assinatura ? {
          plano_atual: assinatura.plano,
          status: assinatura.status,
          data_inicio: assinatura.data_inicio,
          data_fim: assinatura.data_fim,
        } : null,
      };
    });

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
