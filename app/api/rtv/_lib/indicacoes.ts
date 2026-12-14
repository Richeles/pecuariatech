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

export function indicacoesVinculadas<Columns extends string>(
  context: RtvContext,
  codigo: string,
  columns: Columns,
) {
  return context.supabase
    .from("rtv_indicacoes")
    .select(columns)
    .eq("rtv_id", context.rtv.id)
    .eq("codigo_indicacao", codigo)
    .eq("origem", "rtv_link")
    .eq("vinculo_status", "vinculado");
}

export async function produtorIndicado(context: RtvContext, produtorUserId: string) {
  const codigo = await codigoProprio(context);
  if (!codigo) return false;

  const { data, error } = await indicacoesVinculadas(context, codigo, "id")
    .eq("produtor_user_id", produtorUserId)
    .maybeSingle();

  if (error) throw new Error("rtv_indication_lookup_failed");
  return Boolean(data);
}
