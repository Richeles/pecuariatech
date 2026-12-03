import { cookies } from "next/headers";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type PiqueteContext =
  | {
      ok: true;
      userId: string;
      db: any;
    }
  | {
      ok: false;
      status: 400 | 401 | 403 | 500 | 503;
      error: string;
    };

export async function getPiqueteContext(
  request: Request,
  requestedUserId?: string | null
): Promise<PiqueteContext> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !anonKey || !serviceKey) {
    console.error("[Pastagem/Piquetes] Configuração Supabase incompleta.");

    return {
      ok: false,
      status: 500,
      error: "Serviço de piquetes não configurado.",
    };
  }

  try {
    const cookieStore = await cookies();

    const authClient = createServerClient(url, anonKey, {
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
        set(name: string, value: string, options: any) {
          try {
            cookieStore.set(name, value, options);
          } catch {
            // A leitura da sessão não depende da atualização do cookie.
          }
        },
        remove(name: string, options: any) {
          try {
            cookieStore.set(name, "", { ...options, maxAge: 0 });
          } catch {
            // A remoção do cookie não altera a validação da sessão.
          }
        },
      },
    });

    const {
      data: { user },
      error,
    } = await authClient.auth.getUser();

    if (error || !user) {
      return {
        ok: false,
        status: 401,
        error: "Usuário não autenticado.",
      };
    }

    const authorization = await requireNonRtvOperationalAccess();

    if (authorization.allowed === false) {
      return {
        ok: false,
        status: authorization.status,
        error: authorization.reason,
      };
    }

    // O benefício do módulo continua obrigatório para produtores.
    // Admin Master é autorizado pelo papel administrativo e não pelo plano do cliente.
    if (authorization.actor !== "admin_master") {
      const benefit = await requireBenefitSSR("pastagem", request);

      if (!benefit.allowed) {
        return {
          ok: false,
          status: benefit.httpStatus,
          error: benefit.reason,
        };
      }
    }

    // Admin Master precisa informar explicitamente o cliente selecionado.
    // Produtores permanecem limitados ao próprio usuário autenticado.
    const targetUserId =
      authorization.actor === "admin_master"
        ? String(requestedUserId ?? "").trim()
        : user.id;

    if (
      authorization.actor === "admin_master" &&
      (!targetUserId || !UUID_RE.test(targetUserId))
    ) {
      return {
        ok: false,
        status: 400,
        error: "Selecione um cliente válido para acessar as pastagens.",
      };
    }

    // Service Role somente no servidor.
    // Todas as consultas operacionais devem filtrar pelo userId validado.
    const db = createClient(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });

    return {
      ok: true,
      userId: targetUserId,
      db,
    };
  } catch (error) {
    console.error("[Pastagem/Piquetes] Falha de autenticação:", error);

    return {
      ok: false,
      status: 500,
      error: "Não foi possível validar a sessão.",
    };
  }
}
