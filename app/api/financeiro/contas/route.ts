import { origemFinanceira } from "../_lib/origem";
import { createClient } from "@supabase/supabase-js";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";

export const dynamic = "force-dynamic";
const json = (data: object, status = 200) => Response.json(data, {
  status, headers: { "Cache-Control": "private, no-store" },
});

async function acesso(req: Request) {
  const op = await requireNonRtvOperationalAccess();
  if (op.allowed === false) return { response: json({ ok: false, error: op.reason }, op.status) } as const;
  const gate = await requireBenefitSSR("financeiro", req);
  if (!gate.allowed) return { response: json({ ok: false, error: gate.reason }, gate.httpStatus) } as const;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { response: json({ ok: false, error: "source_unavailable" }, 503) } as const;
  // A tabela não concede SELECT/INSERT ao authenticated. Não relaxar RLS.
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  return { db, titular: op.userId } as const;
}

const fields = "id,descricao,valor,tipo,vencimento,fornecedor,cliente,status";

export async function GET(req: Request) {
  try {
    const a = await acesso(req);
    if ("response" in a) return a.response;
    const offset = Number(new URL(req.url).searchParams.get("offset") ?? 0);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1000000) return json({ ok: false, error: "invalid_offset" }, 400);
    const { data, error } = await a.db.from("contas").select(fields)
      .eq("user_id", a.titular).order("vencimento", { ascending: true }).order("id", { ascending: true })
      .range(offset, offset + 100);
    if (error) return json({ ok: false, error: "source_unavailable" }, 503);
    const rows = data ?? [];
    return json({ ok: true, contas: rows.slice(0, 100), next_offset: rows.length > 100 ? offset + 100 : null });
  } catch {
    return json({ ok: false, error: "source_unavailable" }, 503);
  }
}
export async function POST(req: Request) {
  try {
    if (!origemFinanceira(req)) return json({ ok: false, error: "origin_forbidden" }, 403);
    const a = await acesso(req);
    if ("response" in a) return a.response;
    if (!req.headers.get("content-type")?.startsWith("application/json")) return json({ ok: false, error: "invalid_format" }, 400);
    const raw = await req.text();
    if (raw.length > 4096) return json({ ok: false, error: "invalid_payload" }, 413);
    const body = JSON.parse(raw);
    const descricao = typeof body?.descricao === "string" ? body.descricao.trim() : "";
    const valor = typeof body?.valor === "string" || typeof body?.valor === "number" ? String(body.valor) : "";
    const tipo = body?.tipo, vencimento = body?.vencimento;
    const texto = (v: unknown) => typeof v === "string" ? v.trim() : "";
    const fornecedor = texto(body?.fornecedor), cliente = texto(body?.cliente);
    let dataValida = typeof vencimento === "string" && /^\d{4}-\d{2}-\d{2}$/.test(vencimento);
    if (dataValida) {
      const d = new Date(vencimento + "T00:00:00Z");
      dataValida = Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === vencimento;
    }
    if (!descricao || descricao.length > 500 || !/^\d{1,12}(\.\d{1,2})?$/.test(valor) ||
      Number(valor) <= 0 || (tipo !== "pagar" && tipo !== "receber") ||
      !dataValida || fornecedor.length > 200 || cliente.length > 200) return json({ ok: false, error: "invalid_account" }, 400);
    // O titular e o status são derivados no servidor; nunca aceitar owner/status do cliente.
    const { data, error } = await a.db.from("contas").insert({
      user_id: a.titular, descricao, valor, tipo, vencimento, status: "pendente",
      fornecedor: tipo === "pagar" ? fornecedor || null : null,
      cliente: tipo === "receber" ? cliente || null : null,
    }).select(fields).single();
    if (error || !data) return json({ ok: false, error: "save_unconfirmed" }, 503);
    return json({ ok: true, conta: data }, 201);
  } catch (error) {
    return error instanceof SyntaxError ? json({ ok: false, error: "invalid_payload" }, 400) : json({ ok: false, error: "save_unconfirmed" }, 503);
  }
}
