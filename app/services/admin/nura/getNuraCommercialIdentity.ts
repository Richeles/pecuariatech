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
  const [a, g, rtv, carteira, indicacoes, comissoes, coop, convites] = await Promise.all([
    db.from("assinaturas").select("id,user_id,plano,status,valor_pago,data_inicio,data_fim", { count: "exact" }).order("id").limit(50),
    db.from("promocoes_concessoes").select("id,user_id,plano,tipo,ativo,desconto,data_inicio,data_fim", { count: "exact" }).order("id").limit(50),
    db.from("rtv_colaboradores").select("id,user_id,nome,email,ativo", { count: "exact" }).order("id").limit(50),
    db.from("rtv_carteira").select("id,rtv_id,produtor_user_id,status", { count: "exact" }).order("id").limit(50),
    db.from("rtv_indicacoes").select("id,rtv_id,produtor_user_id,vinculo_status,etapa_funil", { count: "exact" }).order("id").limit(50),
    db.from("rtv_comissoes").select("id,rtv_id,produtor_user_id,percentual,valor_comissao,status,pago_em", { count: "exact" }).order("id").limit(50),
    db.from("cooperativa_pacotes").select("id,nome,operador_id,vagas,desconto,total_centavos,pago_em,gratuidade_liberada_em,expira_em,suspenso_em", { count: "exact" }).order("id").limit(50),
    db.from("cooperativa_convites").select("id,pacote_id,email,resgatado_por,resgatado_em,revogado_em,acompanhamento_autorizado_em", { count: "exact" }).order("id").limit(50),
  ]);
  const ids = [...new Set([...(a.data ?? []), ...(g.data ?? []), ...(rtv.data ?? [])].map(r => String(r.user_id)).concat((carteira.data ?? []).map(r => String(r.produtor_user_id)), (indicacoes.data ?? []).map(r => String(r.produtor_user_id)), (comissoes.data ?? []).map(r => String(r.produtor_user_id)), (coop.data ?? []).map(r => String(r.operador_id)), (convites.data ?? []).map(r => String(r.resgatado_por))).filter(id => /^[0-9a-f-]{36}$/i.test(id)))];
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
  const identity = (id: unknown) => safe(emails.get(String(id))) + " | ID: " + safe(id);
  const planos = (id: unknown) => {
    const rows = (a.data ?? []).filter(r => r.user_id === id).map(r => safe(r.plano) + " (" + safe(r.status) + ")");
    const grants = (g.data ?? []).filter(r => r.user_id === id).map(r => safe(r.plano) + " (concessão, ativo cadastral: " + safe(r.ativo) + ")");
    return [...rows, ...grants].join(", ") || "não localizado na amostra";
  };
  function section<T>(name: string, source: { data: T[] | null; error: unknown; count: number | null }, format: (row: T) => string) {
    if (source.error) { lines.push(name + ": fonte indisponível."); return; }
    lines.push("### " + name + " — " + (source.data?.length ?? 0) + " de " + (source.count ?? "total desconhecido"));
    for (const row of source.data ?? []) lines.push("- " + format(row));
  }
  section("RTV", rtv, r => safe(r.nome) + " | " + identity(r.user_id) + " | ID RTV: " + safe(r.id) + " | Ativo: " + safe(r.ativo));
  section("Carteira RTV", carteira, r => "RTV: " + safe(r.rtv_id) + " | Produtor: " + identity(r.produtor_user_id) + " | Planos: " + planos(r.produtor_user_id) + " | Status: " + safe(r.status));
  section("Indicações RTV", indicacoes, r => "RTV: " + safe(r.rtv_id) + " | Produtor: " + identity(r.produtor_user_id) + " | Vínculo: " + safe(r.vinculo_status) + " | Funil: " + safe(r.etapa_funil));
  section("Comissões RTV", comissoes, r => "RTV: " + safe(r.rtv_id) + " | Produtor: " + identity(r.produtor_user_id) + " | Percentual registrado: " + safe(r.percentual) + " | Comissão (R$): " + safe(r.valor_comissao) + " | Status: " + safe(r.status) + " | Pago em: " + date(r.pago_em));
  const used = await Promise.all((coop.data ?? []).map(async r => {
    const result = await db.from("cooperativa_convites").select("id", { count: "exact", head: true }).eq("pacote_id", r.id).not("resgatado_em", "is", null).not("resgatado_por", "is", null).is("revogado_em", null);
    return [String(r.id), result.error ? null : result.count] as const;
  }));
  const usedByPackage = new Map(used);
  section("Cooperativas", coop, r => safe(r.nome) + " | Pacote: " + safe(r.id) + " | Operador: " + identity(r.operador_id) + " | Vagas contratadas: " + safe(r.vagas) + " | Convites resgatados não revogados: " + safe(usedByPackage.get(String(r.id))) + " | Desconto (%): " + safe(r.desconto) + " | Total (centavos): " + safe(r.total_centavos) + " | Pago em: " + date(r.pago_em) + " | Gratuidade: " + date(r.gratuidade_liberada_em) + " | Vencimento: " + date(r.expira_em) + " | Suspensão: " + date(r.suspenso_em));
  section("Convites cooperativos", convites, r => "Pacote: " + safe(r.pacote_id) + " | E-mail convidado: " + safe(r.email) + " | Resgatado por: " + identity(r.resgatado_por) + " | Planos: " + planos(r.resgatado_por) + " | Resgate: " + date(r.resgatado_em) + " | Revogação: " + date(r.revogado_em) + " | Acompanhamento autorizado em: " + date(r.acompanhamento_autorizado_em));
  return lines.join("\n");
}
