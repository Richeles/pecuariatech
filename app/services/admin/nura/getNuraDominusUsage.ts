import "server-only";
import { createClient } from "@supabase/supabase-js";
import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";

export async function getNuraDominusUsage(): Promise<string> {
  const auth = await requireAdminMaster();
  if (!auth.authorized) return "Consulta não autorizada.";
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return "Fonte operacional indisponível.";
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const now = new Date().toISOString();
  const grants = await db.from("promocoes_concessoes")
    .select("user_id,plano,data_fim", { count: "exact" })
    .eq("plano", "premium_dominus").eq("ativo", true).eq("desconto", 100)
    .lte("data_inicio", now).gte("data_fim", now).order("id").limit(50);
  if (grants.error || grants.count === null) return "Concessões: fonte indisponível.";
  const ids = [...new Set((grants.data ?? []).map(r => String(r.user_id)))];
  const sources = [
    ["Rebanho", "animais", "user_id"],
    ["Pastagem", "pastagem", "user_id"],
    ["Pastagens (fonte separada)", "pastagens", "user_id"],
    ["Piquetes", "piquetes", "user_id"],
    ["Engorda", "engorda", "user_id"],
    ["Engorda — vínculos", "engorda_animais", "user_id"],
    ["Engorda — fichas", "engorda_fichas_zootecnicas", "user_id"],
    ["Nutrição — análises", "nutricao_analises", "owner_id"],
    ["Nutrição — itens", "nutricao_itens", "owner_id"],
    ["Nutrição — aplicações", "nutricao_aplicacoes", "owner_id"],
    ["Financeiro — movimentos", "financeiro_movimentos_unificados_view", "user_id"],
  ] as const;
  const lines = ["## Dominus gratuito vigente — dados operacionais por titular",
    "Consulta direta ao Supabase, somente leitura. Contagens não representam receita nem liquidação.",
    "As fontes de pastagem podem se sobrepor. As contagens são independentes.",
    "Concessões consultadas: " + (grants.data?.length ?? 0) + " de " + grants.count + "."];
  if (grants.count > (grants.data?.length ?? 0)) lines.push("Cobertura parcial: não representa todos os titulares.");
  for (let i = 0; i < ids.length; i += 4) {
    const rows = await Promise.all(ids.slice(i, i + 4).map(async id => {
      const [identity, ...counts] = await Promise.all([
        db.auth.admin.getUserById(id),
        ...sources.map(([, table, owner]) => db.from(table).select("id", { count: "exact", head: true }).eq(owner, id)),
      ] as const);
      const email = !identity.error && identity.data.user?.id === id
        ? identity.data.user.email : null;
      const safe = (email ?? "E-mail indisponível").replace(/[\r\n|<>`\[\]\\]/g, " ");
      const values = counts.map(r => r.error ? null : r.count);
      const status = values.some(v => v !== null && v > 0) ? "Com dados cadastrados"
        : values.some(v => v === null) ? "Inconclusivo — fonte indisponível" : "Sem registros nas fontes consultadas";
      return ["### " + safe + " — " + status, "Plano: premium_dominus | ID: " + id,
        ...sources.map(([label], index) => "- " + label + ": " + (values[index] ?? "indisponível"))].join("\n");
    }));
    lines.push(...rows);
  }
  return lines.join("\n");
}
