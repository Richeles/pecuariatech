import { createSSRClient } from "@/app/lib/supabase/server";

export type RtvContext = {
  supabase: Awaited<ReturnType<typeof createSSRClient>>;
  user: { id: string; email?: string };
  rtv: { id: string; user_id: string; nome: string; email: string; ativo: boolean };
};

export type RtvContextResult =
  | { ok: true; context: RtvContext }
  | { ok: false; status: 401 | 403 | 500 | 503; error: string };

export async function getRtvContext(): Promise<RtvContextResult> {
  const supabase = await createSSRClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();

  if (authError || !authData.user) {
    return { ok: false, status: 401, error: "no_session" };
  }

  const { data: rtv, error } = await supabase
    .from("rtv_colaboradores")
    .select("id,user_id,nome,email,ativo")
    .eq("user_id", authData.user.id)
    .eq("ativo", true)
    .maybeSingle();

  if (error) {
    if (error.code === "42P01") {
      return { ok: false, status: 503, error: "rtv_schema_not_ready" };
    }
    console.error("[RTV][CONTEXT] Falha ao consultar colaborador:", error.code);
    return { ok: false, status: 500, error: "rtv_lookup_failed" };
  }

  if (!rtv) {
    return { ok: false, status: 403, error: "rtv_not_active" };
  }

  return {
    ok: true,
    context: {
      supabase,
      user: { id: authData.user.id, email: authData.user.email ?? undefined },
      rtv,
    },
  };
}
