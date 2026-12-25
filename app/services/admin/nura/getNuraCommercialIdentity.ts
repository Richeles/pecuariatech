import "server-only";
import { createClient } from "@supabase/supabase-js";
import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";

export async function getNuraCommercialIdentity() {
  const auth = await requireAdminMaster();
  if (!auth.authorized) return "Consulta comercial não autorizada.";
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return "Fonte comercial indisponível.";
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const [a, g] = await Promise.all([
    db.from("assinaturas").select("id,user_id,plano,status,valor_pago,data_inicio,data_fim", { count: "exact" }).order("id").limit(50),
    db.from("promocoes_concessoes").select("id,user_id,plano,tipo,ativo,desconto,data_inicio,data_fim", { count: "exact" }).order("id").limit(50),
  ]);
  const ids = [...new Set([...(a.data ?? []), ...(g.data ?? [])].map(r => String(r.user_id)).filter(id => /^[0-9a-f-]{36}$/i.test(id)))];
  const emails = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 10) {
    await Promise.all(ids.slice(i, i + 10).map(async id => {
      const { data, error } = await db.auth.admin.getUserById(id);
      if (!error && data.user?.id === id && data.user.email) emails.set(id, data.user.email);
    }));
  }
  const safe = (v: unknown) => String(v ?? "não informado").replace(/[\r\n|<>`\[\]\\]/g, " ");
  const date = (v: unknown) => {
    const d = new Date(String(v ?? ""));
    return Number.isFinite(d.getTime()) ? d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "não informado";
  };
  const lines = ["## Cadastro comercial — consulta direta ao Supabase", "Somente leitura. Valores registrados não comprovam liquidação."];
  if (a.error) lines.push("Assinaturas: fonte indisponível.");
  else {
    lines.push("Assinaturas: " + (a.data?.length ?? 0) + " de " + (a.count ?? "total desconhecido") + " registros.");
    for (const r of a.data ?? []) lines.push("- " + safe(emails.get(String(r.user_id))) + " | ID: " + safe(r.user_id) + " | Plano: " + safe(r.plano) + " | Status: " + safe(r.status) + " | Valor registrado (R$): " + safe(r.valor_pago) + " | Início: " + date(r.data_inicio) + " | Vencimento: " + date(r.data_fim));
  }
  if (g.error) lines.push("Concessões: fonte indisponível.");
  else {
    lines.push("Concessões: " + (g.data?.length ?? 0) + " de " + (g.count ?? "total desconhecido") + " registros.");
    for (const r of g.data ?? []) lines.push("- " + safe(emails.get(String(r.user_id))) + " | ID: " + safe(r.user_id) + " | Plano: " + safe(r.plano) + " | Tipo: " + safe(r.tipo) + " | Ativo cadastral: " + safe(r.ativo) + " | Desconto (%): " + safe(r.desconto) + " | Início: " + date(r.data_inicio) + " | Vencimento: " + date(r.data_fim));
  }
  return lines.join("\n");
}
