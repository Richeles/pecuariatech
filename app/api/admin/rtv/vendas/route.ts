import { NextRequest, NextResponse } from "next/server";
import { getAdminRtvContext, isUuid, rtvJsonError } from "@/app/api/admin/rtv/_lib/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type PageResult<T> = {
  data: T[] | null;
  error: { code?: string; message?: string } | null;
};

type SaleRow = {
  id: string;
  rtv_id: string;
  produtor_user_id: string;
  assinatura_id: string;
  atribuido_em: string;
  rtv_colaboradores?: { nome?: string; email?: string }[] | null;
};

type CommissionRow = {
  id: string;
  rtv_id: string;
  produtor_user_id: string;
  assinatura_id: string;
  payment_id: string;
  valor_base: number | string;
  percentual: number | string;
  valor_comissao: number | string;
  status: string;
  ocorrido_em: string;
  limite_comissao_em: string;
  situacao_repasse: string;
  pago_em: string | null;
  liberado_em: string | null;
  rtv_colaboradores?: { nome?: string; email?: string }[] | null;
};

type AdjustmentRow = {
  id: string;
  comissao_id: string;
  rtv_id: string;
  refund_id: string;
  valor_ajuste: number | string;
  status: string;
  ocorrido_em: string;
};

async function readAllPages<T>(
  loadPage: (from: number, to: number) => PromiseLike<PageResult<T>>
): Promise<T[]> {
  const pageSize = 1000;
  const rows: T[] = [];

  for (let page = 0; page < 1000; page += 1) {
    const { data, error } = await loadPage(
      page * pageSize,
      (page + 1) * pageSize - 1
    );

    if (error) {
      const failure = new Error(error.message ?? "query_failed") as Error & { code?: string };
      failure.code = error.code;
      throw failure;
    }

    const batch = data ?? [];
    rows.push(...batch);

    if (batch.length < pageSize) {
      return rows;
    }
  }

  throw new Error("rtv_commission_pagination_limit_exceeded");
}

function toCents(value: number | string | null | undefined): number {
  const numeric = Number(value ?? 0);
  return Number.isFinite(numeric) ? Math.round(numeric * 100) : 0;
}

function fromCents(value: number): number {
  return Number((value / 100).toFixed(2));
}

export async function GET() {
  try {
    const auth = await getAdminRtvContext();
    if ("response" in auth) return auth.response;

    let vendasRows: SaleRow[];
    let commissionRows: CommissionRow[];
    let adjustmentRows: AdjustmentRow[];

    try {
      [vendasRows, commissionRows, adjustmentRows] = await Promise.all([
        readAllPages<SaleRow>((from, to) =>
          auth.service
            .from("rtv_atribuicoes_vendas")
            .select("id,rtv_id,produtor_user_id,assinatura_id,atribuido_em,rtv_colaboradores(nome,email)")
            .order("atribuido_em", { ascending: false })
            .range(from, to)
        ),
        readAllPages<CommissionRow>((from, to) =>
          auth.service
            .from("rtv_comissoes")
            .select("id,rtv_id,produtor_user_id,assinatura_id,payment_id,valor_base,percentual,valor_comissao,status,ocorrido_em,limite_comissao_em,situacao_repasse,pago_em,liberado_em,rtv_colaboradores(nome,email)")
            .order("ocorrido_em", { ascending: false })
            .range(from, to)
        ),
        readAllPages<AdjustmentRow>((from, to) =>
          auth.service
            .from("rtv_comissoes_ajustes")
            .select("id,comissao_id,rtv_id,refund_id,valor_ajuste,status,ocorrido_em")
            .order("ocorrido_em", { ascending: false })
            .range(from, to)
        ),
      ]);
    } catch (queryError) {
      const failure = queryError as Error & { code?: string };
      if (failure.code === "42P01") return rtvJsonError("rtv_schema_not_ready", 503);
      console.error("[ADMIN_RTV_VENDAS][COMMISSIONS]", {
        code: failure.code,
        message: failure.message,
      });
      return rtvJsonError("commission_query_failed", 500);
    }

    const subscriptionIds = Array.from(new Set(vendasRows.map((item) => item.assinatura_id)));
    const subscriptionById = new Map<string, { plano: string | null; status: string | null }>();
    for (let offset = 0; offset < subscriptionIds.length; offset += 100) {
      const chunk = subscriptionIds.slice(offset, offset + 100);
      const { data, error } = await auth.service
        .from("assinaturas")
        .select("id,plano,status")
        .in("id", chunk);
      if (error) {
        console.error("[ADMIN_RTV_VENDAS][SUBSCRIPTIONS]", error.code);
        break;
      }
      for (const row of data ?? []) subscriptionById.set(row.id, { plano: row.plano ?? null, status: row.status ?? null });
    }
    const vendas = vendasRows.map((item) => ({
      ...item,
      plano: subscriptionById.get(item.assinatura_id)?.plano ?? null,
      status_assinatura: subscriptionById.get(item.assinatura_id)?.status ?? null,
    }));

    const paymentIds = Array.from(new Set(commissionRows.map((item) => item.payment_id)));
    const paymentById = new Map<string, { user_id: string; plano: string; periodo: string }>();
    for (let offset = 0; offset < paymentIds.length; offset += 100) {
      const { data, error } = await auth.service
        .from("financeiro_logs")
        .select("payment_id,user_id,plano,periodo")
        .in("payment_id", paymentIds.slice(offset, offset + 100))
        .eq("origem", "mercadopago")
        .eq("evento", "approved")
        .eq("validado", true);
      if (error) {
        console.error("[ADMIN_RTV_VENDAS][PAYMENTS]", error.code);
        continue;
      }
      for (const { payment_id, ...payment } of data ?? []) {
        paymentById.set(payment_id, payment);
      }
    }

    const ajustesPorComissao = new Map<string, number>();
    for (const ajuste of adjustmentRows) {
      ajustesPorComissao.set(
        ajuste.comissao_id,
        (ajustesPorComissao.get(ajuste.comissao_id) ?? 0) + toCents(ajuste.valor_ajuste)
      );
    }

    const totais = {
      quantidade: 0,
      base: 0,
      bruta: 0,
      ajustes: 0,
      liquida: 0,
      pendente: 0,
      liberada: 0,
      paga: 0,
      suspensa: 0,
    };

    const porRtv = new Map<string, {
      rtv_id: string;
      rtv_nome: string;
      rtv_email: string;
      quantidade: number;
      base: number;
      bruta: number;
      ajustes: number;
      liquida: number;
      pendente: number;
      liberada: number;
      paga: number;
      suspensa: number;
    }>();

    const comissoes = commissionRows.map((item) => {
      const base = toCents(item.valor_base);
      const bruta = toCents(item.valor_comissao);
      const ajustes = ajustesPorComissao.get(item.id) ?? 0;
      const liquida = bruta + ajustes;
      const colaborador = item.rtv_colaboradores?.[0] ?? null;

      totais.quantidade += 1;
      totais.base += base;
      totais.bruta += bruta;
      totais.ajustes += ajustes;
      totais.liquida += liquida;

      const grupo = porRtv.get(item.rtv_id) ?? {
        rtv_id: item.rtv_id,
        rtv_nome: colaborador?.nome ?? item.rtv_id,
        rtv_email: colaborador?.email ?? "",
        quantidade: 0,
        base: 0,
        bruta: 0,
        ajustes: 0,
        liquida: 0,
        pendente: 0,
        liberada: 0,
        paga: 0,
        suspensa: 0,
      };

      grupo.quantidade += 1;
      grupo.base += base;
      grupo.bruta += bruta;
      grupo.ajustes += ajustes;
      grupo.liquida += liquida;

      switch (item.situacao_repasse) {
        case "pendente":
          totais.pendente += bruta;
          grupo.pendente += bruta;
          break;
        case "liberada":
          totais.liberada += bruta;
          grupo.liberada += bruta;
          break;
        case "paga":
          totais.paga += bruta;
          grupo.paga += bruta;
          break;
        case "suspensa":
          totais.suspensa += bruta;
          grupo.suspensa += bruta;
          break;
      }

      porRtv.set(item.rtv_id, grupo);

      const payment = paymentById.get(item.payment_id);
      const mesmoProdutor = payment?.user_id === item.produtor_user_id;
      return {
        ...item,
        plano_pago: mesmoProdutor ? payment.plano : null,
        periodo_pago: mesmoProdutor ? payment.periodo : null,
        ajustes_total: fromCents(ajustes),
        saldo_liquido: fromCents(liquida),
      };
    });

    const ajustesPendentes = adjustmentRows
      .filter((item) => item.status === "pendente")
      .reduce((sum, item) => sum + toCents(item.valor_ajuste), 0);
    const ajustesCompensados = adjustmentRows
      .filter((item) => item.status === "compensado")
      .reduce((sum, item) => sum + toCents(item.valor_ajuste), 0);

    const resumo_comissoes = {
      quantidade: totais.quantidade,
      valor_base_total: fromCents(totais.base),
      comissao_bruta_total: fromCents(totais.bruta),
      ajustes_estorno_total: fromCents(totais.ajustes),
      saldo_liquido_total: fromCents(totais.liquida),
      repasse_pendente: fromCents(totais.pendente),
      repasse_liberado: fromCents(totais.liberada),
      repasse_pago: fromCents(totais.paga),
      repasse_suspenso: fromCents(totais.suspensa),
      ajustes_pendentes: fromCents(ajustesPendentes),
      ajustes_compensados: fromCents(ajustesCompensados),
      por_rtv: Array.from(porRtv.values())
        .sort((a, b) => b.bruta - a.bruta)
        .map((item) => ({
          rtv_id: item.rtv_id,
          rtv_nome: item.rtv_nome,
          rtv_email: item.rtv_email,
          quantidade: item.quantidade,
          valor_base_total: fromCents(item.base),
          comissao_bruta_total: fromCents(item.bruta),
          ajustes_estorno_total: fromCents(item.ajustes),
          saldo_liquido_total: fromCents(item.liquida),
          repasse_pendente: fromCents(item.pendente),
          repasse_liberado: fromCents(item.liberada),
          repasse_pago: fromCents(item.paga),
          repasse_suspenso: fromCents(item.suspensa),
        })),
    };

    return NextResponse.json(
      { vendas, comissoes, resumo_comissoes },
      { headers: { "Cache-Control": "private, no-store" } }
    );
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
