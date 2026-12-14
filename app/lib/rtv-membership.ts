import type { SupabaseClient } from "@supabase/supabase-js";

export function readRtvMembership(supabase: SupabaseClient, userId: string) {
  return supabase
    .from("rtv_colaboradores")
    .select("id,ativo")
    .eq("user_id", userId)
    .maybeSingle();
}

export async function isRtvRestricted(supabase: SupabaseClient, userId: string) {
  const { data: membership, error } = await readRtvMembership(supabase, userId);
  if (!membership && !error) return false;

  const master = await supabase.rpc("is_admin_master");
  if (!master.error && master.data === true) return false;
  if (error || master.error) throw new Error("rtv_classification_unavailable");

  return true;
}
