import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

export function bancoCooperativa() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("supabase_configuration_missing");

  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}

export function convenioJson(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export const CAMPOS_PACOTE =
  "id,nome,vagas::text,meses,desconto,preco_base_centavos,preco_base_negociado,preco_vaga_centavos,total_centavos::text,meio_pagamento,pago_em,pagamento_direto_forma,expira_em,suspenso_em,checkout_url";

export async function listarConvites(
  db: ReturnType<typeof bancoCooperativa>,
  pacote: string,
  indice: number
) {
  const pagina = Number.isInteger(indice) && indice >= 0 && indice <= 2147483 ? indice : 0;
  const [lista, resgates] = await Promise.all([
    db.from("cooperativa_convites").select("id,email,resgatado_em,criado_em", { count: "exact" })
      .eq("pacote_id", pacote).is("revogado_em", null)
      .order("criado_em", { ascending: false }).order("id")
      .range(pagina * 1000, pagina * 1000 + 999),
    db.from("cooperativa_convites").select("id", { count: "exact", head: true })
      .eq("pacote_id", pacote).not("resgatado_em", "is", null),
  ]);
  if (lista.error || resgates.error) throw lista.error ?? resgates.error;
  return { convites: lista.data, total: lista.count, ativadas: resgates.count };
}

export function emailConvenio(value: unknown) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? email : null;
}
