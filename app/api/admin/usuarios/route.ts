import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createSupabaseServer } from "@/app/lib/supabase-server";
import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PLANOS = [
  "basico",
  "profissional",
  "ultra",
  "empresarial",
  "premium_dominus",
] as const;

function resposta(
  error: string,
  status: number
) {
  return NextResponse.json(
    { error },
    {
      status,
      headers: { "Cache-Control": "private, no-store" },
    }
  );
}

function respostaAutorizacao(status: 401 | 403 | 500) {
  if (status === 401) return resposta("no_session", 401);
  if (status === 403) return resposta("not_admin_master", 403);
  return resposta("admin_authorization_failed", 500);
}

function criarClienteAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) return null;

  return createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

function obterNomeUsuario(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== "object") return null;

  const valores = metadata as Record<string, unknown>;
  const candidatos = [
    valores.pecuaria_nome,
    valores.nome,
    valores.full_name,
    valores.name,
    valores.display_name,
  ];

  const nome = candidatos.find(
    (valor): valor is string =>
      typeof valor === "string" && valor.trim().length > 0
  );

  return nome ? nome.trim().slice(0, 120) : null;
}

/*
 * GET
 * Lista usuários somente para o Admin Master.
 * Service Role é utilizada exclusivamente nesta leitura
 * administrativa, após a autorização central.
 */
export async function GET() {
  try {
    const authorization = await requireAdminMaster();

    if (authorization.authorized === false) {
      return respostaAutorizacao(authorization.status);
    }

    const service = criarClienteAdmin();

    if (!service) {
      return resposta("supabase_server_config_missing", 500);
    }

    const { data, error } = await service.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    });

    if (error) {
      console.error("[ADMIN_USUARIOS][GET]", error.code);
      return resposta("users_query_failed", 500);
    }

    const usuarios = data.users.map((usuario) => ({
      id: usuario.id,
      nome: obterNomeUsuario(usuario.user_metadata),
      email: usuario.email ?? null,
      created_at: usuario.created_at,
    }));

    return NextResponse.json(usuarios, {
      status: 200,
      headers: {
        "Cache-Control": "private, no-store, no-cache",
      },
    });
  } catch (error) {
    console.error("[ADMIN_USUARIOS][GET]", error);
    return resposta("internal_error", 500);
  }
}

/*
 * POST
 * A concessão usa o JWT da sessão autenticada.
 * Não utilizar Service Role nesta chamada.
 * A RPC também valida auth.uid() e is_admin_master().
 */
export async function POST(request: NextRequest) {
  try {
    const authorization = await requireAdminMaster();

    if (authorization.authorized === false) {
      return respostaAutorizacao(authorization.status);
    }

    let body: Record<string, unknown>;

    try {
      body = await request.json();
    } catch {
      return resposta("invalid_json", 400);
    }

    const userId =
      typeof body.user_id === "string"
        ? body.user_id.trim()
        : "";

    const plano =
      typeof body.plano === "string"
        ? body.plano.trim()
        : "";

    const dias = Number(body.dias);

    const uuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!uuid.test(userId)) {
      return resposta("invalid_user_id", 400);
    }

    if (!PLANOS.includes(plano as (typeof PLANOS)[number])) {
      return resposta("invalid_plan", 400);
    }

    if (!Number.isInteger(dias) || dias < 15 || dias > 365) {
      return resposta("invalid_duration", 400);
    }

    // Cliente vinculado à sessão atual do Admin Master.
    const supabase = await createSupabaseServer();

    const { data, error } = await supabase.rpc(
      "admin_conceder_concessao",
      {
        p_user_id: userId,
        p_plano: plano,
        p_dias: dias,
      }
    );

    if (error) {
      console.error("[ADMIN_USUARIOS][POST]", {
        code: error.code,
        message: error.message,
      });

      if (error.code === "28000") {
        return resposta("no_session", 401);
      }

      if (error.code === "42501") {
        return resposta("not_admin_master", 403);
      }

      if (error.code === "P0002") {
        return resposta("target_user_not_found", 404);
      }

      if (error.code === "23505") {
        return resposta("active_concession_exists", 409);
      }

      if (error.code === "22023") {
        return resposta("invalid_concession_parameters", 400);
      }

      return resposta("concession_failed", 500);
    }

    const concessao = Array.isArray(data) ? data[0] : data;

    if (!concessao) {
      return resposta("concession_failed", 500);
    }

    return NextResponse.json(
      {
        success: true,
        concessao,
      },
      {
        status: 201,
        headers: { "Cache-Control": "private, no-store" },
      }
    );
  } catch (error) {
    console.error("[ADMIN_USUARIOS][POST]", error);
    return resposta("internal_error", 500);
  }
}