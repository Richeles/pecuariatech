import { createSSRClient } from "@/app/lib/supabase/server";

// Mantém o formato legado, mas nunca consulta indicadores globais.
export async function getIndicadoresFinanceiros() {
  try {
    const db = await createSSRClient();
    const { data: auth, error: authError } = await db.auth.getUser();
    if (authError || !auth.user) return null;
    const { data, error } = await db.from("financeiro_resumo_view")
      .select("*").eq("user_id", auth.user.id).maybeSingle();
    return error ? null : data;
  } catch {
    return null;
  }
}
