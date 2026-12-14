import type { RtvContext } from "./context";

export async function codigoProprio(context: RtvContext) {
  const { data, error } = await context.supabase
    .from("rtv_colaboradores")
    .select("codigo_indicacao")
    .eq("id", context.rtv.id)
    .maybeSingle();

  if (error) throw new Error("rtv_code_lookup_failed");
  return data?.codigo_indicacao ?? null;
}

export function indicacoesVinculadas(context: RtvContext, codigo: string) {
  return context.supabase
    .from("rtv_indicacoes")
    .select("id,produtor_user_id,origem,vinculo_status,etapa_funil,utm_source,utm_medium,utm_campaign,criado_em")
    .eq("rtv_id", context.rtv.id)
    .eq("codigo_indicacao", codigo)
    .eq("origem", "rtv_link")
    .eq("vinculo_status", "vinculado");
}

export async function produtorIndicado(context: RtvContext, produtorUserId: string) {
  const codigo = await codigoProprio(context);
  if (!codigo) return false;

  const { data, error } = await indicacoesVinculadas(context, codigo)
    .eq("produtor_user_id", produtorUserId)
    .maybeSingle();

  if (error) throw new Error("rtv_indication_lookup_failed");
  return Boolean(data);
}
