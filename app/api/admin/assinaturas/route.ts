import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

const RESPONSE_HEADERS = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate",
};

function responseError(error: string, status: number) {
  return NextResponse.json(
    { error },
    { status, headers: RESPONSE_HEADERS }
  );
}

function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) return null;

  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

type AssinaturaRow = {
  id: string;
  user_id: string;
  plano: string;
  status: string;
  valor_pago: number | string;
  data_inicio: string;
  data_fim: string;
  criado_em: string | null;
  atualizado_em: string | null;
};

type PlanoRow = {
  codigo: string;
  nivel_ordem: number;
};

type PagamentoConfirmado = {
  plano: string;
  periodo: string;
  valor: number | string;
  criado_em: string;
};

export async function GET() {
  try {
    // Z: autorização central antes de qualquer leitura privilegiada.
    const authorization = await requireAdminMaster();

    if (!authorization.authorized) {
      const status = authorization.status;
      const error =
        status === 401
          ? "no_session"
          : status === 403
            ? "not_admin_master"
            : "admin_authorization_failed";

      return responseError(error, status);
    }

    const service = createAdminClient();

    if (!service) {
      return responseError("supabase_server_config_missing", 500);
    }

    // Y: usa somente colunas existentes em public.assinaturas.
    // A Service Role permanece no servidor e a rota é exclusiva do Admin Master.
    const pageSize = 500;
    const rows: AssinaturaRow[] = [];
    let totalRecords = 0;
    let offset = 0;

    while (true) {
      const { data, error, count } = await service
        .from("assinaturas")
        .select(
          "id,user_id,plano,status,valor_pago,data_inicio,data_fim,criado_em,atualizado_em",
          { count: offset === 0 ? "exact" : undefined }
        )
        .order("criado_em", { ascending: false })
        .range(offset, offset + pageSize - 1);

      if (error) {
        console.error("[ADMIN_ASSINATURAS][QUERY]", {
          code: error.code,
        });
        return responseError("subscriptions_query_failed", 500);
      }

      const batch = Array.isArray(data)
        ? (data as unknown as AssinaturaRow[])
        : [];

      if (offset === 0) {
        totalRecords = typeof count === "number" ? count : batch.length;
      }

      rows.push(...batch);

      if (batch.length < pageSize) break;
      offset += pageSize;
    }

    // O nível comercial é derivado do catálogo oficial, não de uma coluna
    // inexistente na tabela de assinaturas.
    const planCodes = Array.from(
      new Set(rows.map((row) => row.plano).filter(Boolean))
    );
    const levels = new Map<string, number>();

    if (planCodes.length > 0) {
      const { data: plans, error: plansError } = await service
        .from("planos")
        .select("codigo,nivel_ordem")
        .in("codigo", planCodes);

      if (plansError) {
        console.error("[ADMIN_ASSINATURAS][PLAN_CATALOG]", {
          code: plansError.code,
        });
        return responseError("plan_catalog_query_failed", 500);
      }

      for (const plan of (plans ?? []) as PlanoRow[]) {
        levels.set(plan.codigo, Number(plan.nivel_ordem));
      }
    }

    const pagamentoPorUsuario = new Map<string, PagamentoConfirmado>();
    if (rows.length > 0) {
      for (let inicio = 0; ; inicio += pageSize) {
        const { data: pagamentos, error } = await service
          .from("financeiro_logs")
          .select("user_id,plano,periodo,valor,criado_em")
          .eq("origem", "mercadopago")
          .eq("evento", "approved")
          .eq("validado", true)
          .order("criado_em", { ascending: false })
          .order("id", { ascending: false })
          .range(inicio, inicio + pageSize - 1);

        if (error) {
          console.error("[ADMIN_ASSINATURAS][PAYMENTS]", error.code);
          return responseError("validated_payments_query_failed", 500);
        }
        for (const { user_id, ...pagamento } of pagamentos ?? []) {
          if (!pagamentoPorUsuario.has(user_id)) {
            pagamentoPorUsuario.set(user_id, pagamento);
          }
        }
        if (!pagamentos || pagamentos.length < pageSize) break;
      }
    }

    const result = rows.map((row) => ({
      id: row.id,
      user_id: row.user_id,
      status: row.status,
      plano: row.plano,
      nivel: levels.get(row.plano) ?? null,
      valor_pago: Number(row.valor_pago),
      data_inicio: row.data_inicio,
      data_fim: row.data_fim,
      created_at: row.criado_em ?? row.atualizado_em ?? null,
      ultimo_pagamento_confirmado: pagamentoPorUsuario.get(row.user_id) ?? null,
    }));

    return NextResponse.json(result, {
      status: 200,
      headers: RESPONSE_HEADERS,
    });
  } catch (error) {
    console.error("[ADMIN_ASSINATURAS][UNHANDLED]", error);
    return responseError("internal_error", 500);
  }
}
