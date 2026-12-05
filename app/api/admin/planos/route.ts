import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = {
  "Cache-Control": "private, no-store, no-cache",
};

export async function GET() {
  try {
    const authorization = await requireAdminMaster();

    if (!authorization.authorized) {
      return NextResponse.json(
        {
          error:
            authorization.status === 401
              ? "no_session"
              : authorization.status === 403
                ? "not_admin_master"
                : "admin_authorization_failed",
        },
        { status: authorization.status, headers: HEADERS }
      );
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!url || !serviceRoleKey) {
      return NextResponse.json(
        { error: "supabase_server_config_missing" },
        { status: 500, headers: HEADERS }
      );
    }

    const service = createClient(url, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });

    // Contrato real do catálogo:
    // planos: codigo, nome_exibicao, nivel_ordem
    // planos_precos: preço mensal, trimestral e anual por plano_codigo.
    const { data, error } = await service
      .from("planos")
      .select(
        "id,codigo,nome_exibicao,nivel_ordem,ativo,planos_precos(preco_base,preco_atual,preco_mensal,preco_trimestral,preco_anual,ano_base,ativo)"
      )
      .order("nivel_ordem", { ascending: true });

    if (error) {
      console.error("[ADMIN_PLANOS][GET]", error.code);
      return NextResponse.json(
        { error: "plans_query_failed" },
        { status: 500, headers: HEADERS }
      );
    }

    const planos = (data ?? []).map((item: any) => {
      const precos = Array.isArray(item.planos_precos)
        ? item.planos_precos.find((preco: any) => preco.ativo === true) ?? null
        : item.planos_precos;

      return {
        id: item.id,
        codigo: item.codigo,
        nome: item.nome_exibicao,
        nivel: item.nivel_ordem,
        ativo: item.ativo === true,
        preco: precos?.preco_atual ?? precos?.preco_base ?? null,
        precos: precos
          ? {
              mensal: precos.preco_mensal ?? precos.preco_atual ?? precos.preco_base ?? null,
              trimestral: precos.preco_trimestral ?? null,
              anual: precos.preco_anual ?? null,
              ano_base: precos.ano_base ?? null,
            }
          : null,
      };
    });

    return NextResponse.json(planos, { status: 200, headers: HEADERS });
  } catch (error) {
    console.error("[ADMIN_PLANOS][GET]", error);
    return NextResponse.json(
      { error: "internal_error" },
      { status: 500, headers: HEADERS }
    );
  }
}
