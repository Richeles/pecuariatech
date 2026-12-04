// app/api/financeiro/route.ts
// PecuariaTech — Financeiro
// Autorização SSR + isolamento obrigatório por usuário.

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createSSRClient } from "@/app/lib/supabase/server";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error("Supabase env vars missing");
  }

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

function respond(data: any, message?: string, status = 200) {
  return NextResponse.json(
    {
      ok: status < 400,
      message: message || (status < 400 ? "Operacao concluida" : "Erro na operacao"),
      data,
      timestamp: new Date().toISOString(),
    },
    {
      status,
      headers: { "Cache-Control": "no-store" },
    }
  );
}

async function authorize(request: Request) {
  const gate = await requireBenefitSSR("financeiro", request);

  if (!gate.allowed) {
    return {
      user: null,
      response: respond(null, gate.reason, gate.httpStatus),
    };
  }

  const supabase = await createSSRClient();
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    return {
      user: null,
      response: respond(null, "no_session", 401),
    };
  }

  return {
    user: data.user,
    response: null,
  };
}

export async function GET(req: NextRequest) {
  try {
    const auth = await authorize(req);
    if (auth.response) return auth.response;

    const requestedLimit = Number.parseInt(
      req.nextUrl.searchParams.get("limit") || "100",
      10
    );
    const limit = Number.isFinite(requestedLimit)
      ? Math.min(Math.max(requestedLimit, 1), 500)
      : 100;

    const supabase = getSupabase();
    const { data, error } = await supabase
      .from("vw_financeiro_resumo")
      .select("*")
      .eq("user_id", auth.user!.id)
      .limit(limit);

    if (error) {
      console.error("[Financeiro GET] Erro:", error);
      return respond(null, "Erro ao consultar dados financeiros", 500);
    }

    return respond(data || []);
  } catch (err: any) {
    console.error("[Financeiro GET] Excecao:", err);
    return respond(null, "Erro interno ao consultar financeiro", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorize(req);
    if (auth.response) return auth.response;

    const body = await req.json();
    const { descricao, tipo, valor, data_lancamento, categoria } = body ?? {};
    const valorNumerico = Number(valor);

    if (
      typeof descricao !== "string" ||
      !descricao.trim() ||
      typeof tipo !== "string" ||
      !tipo.trim() ||
      valor === undefined ||
      valor === null ||
      !Number.isFinite(valorNumerico)
    ) {
      return respond(null, "Campos obrigatorios: descricao, tipo e valor numerico", 400);
    }

    const supabase = getSupabase();
    const { data, error } = await supabase
      .from("financeiro")
      .insert({
        id: crypto.randomUUID(),
        user_id: auth.user!.id,
        descricao: descricao.trim(),
        tipo: tipo.trim(),
        valor: valorNumerico,
        data_lancamento: data_lancamento || new Date().toISOString().split("T")[0],
        categoria: categoria || null,
      })
      .select()
      .single();

    if (error) {
      console.error("[Financeiro POST] Erro:", error);
      return respond(null, "Erro ao registrar lancamento financeiro", 500);
    }

    return respond(data, "Lancamento registrado", 201);
  } catch (err: any) {
    console.error("[Financeiro POST] Excecao:", err);
    return respond(null, "Erro interno ao registrar lancamento", 500);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const auth = await authorize(req);
    if (auth.response) return auth.response;

    const body = await req.json();
    const { id, ...updates } = body ?? {};
    delete updates.user_id;

    if (!id || !Object.keys(updates).length) {
      return respond(null, "ID e campos para atualizacao sao obrigatorios", 400);
    }

    const supabase = getSupabase();
    const { data, error } = await supabase
      .from("financeiro")
      .update(updates)
      .eq("id", id)
      .eq("user_id", auth.user!.id)
      .select()
      .single();

    if (error) {
      console.error("[Financeiro PUT] Erro:", error);
      return respond(null, "Erro ao atualizar lancamento financeiro", 500);
    }

    if (!data) {
      return respond(null, "Lancamento nao encontrado", 404);
    }

    return respond(data, "Lancamento atualizado", 200);
  } catch (err: any) {
    console.error("[Financeiro PUT] Excecao:", err);
    return respond(null, "Erro interno ao atualizar lancamento", 500);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await authorize(req);
    if (auth.response) return auth.response;

    const id = req.nextUrl.searchParams.get("id");
    if (!id) return respond(null, "ID do lancamento e obrigatorio", 400);

    const supabase = getSupabase();
    const { data, error } = await supabase
      .from("financeiro")
      .delete()
      .eq("id", id)
      .eq("user_id", auth.user!.id)
      .select("id")
      .maybeSingle();

    if (error) {
      console.error("[Financeiro DELETE] Erro:", error);
      return respond(null, "Erro ao remover lancamento financeiro", 500);
    }

    if (!data) {
      return respond(null, "Lancamento nao encontrado", 404);
    }

    return respond({ id: data.id }, "Lancamento removido", 200);
  } catch (err: any) {
    console.error("[Financeiro DELETE] Excecao:", err);
    return respond(null, "Erro interno ao remover lancamento", 500);
  }
}
