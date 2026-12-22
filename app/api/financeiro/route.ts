import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createSSRClient } from "@/app/lib/supabase/server";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type LancamentoPayload = {
  descricao?: string;
  tipo?: "receita" | "despesa";
  valor?: number;
  data_lancamento?: string | null;
  categoria?: string | null;
};

type ResultadoPayload =
  | { ok: true; data: LancamentoPayload }
  | { ok: false; message: string };

function respond(data: any, message?: string, status = 200) {
  return NextResponse.json(
    {
      ok: status < 400,
      message: message || (status < 400 ? "Operação concluída" : "Erro na operação"),
      data,
      timestamp: new Date().toISOString(),
    },
    { status }
  );
}

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error("FINANCEIRO_SERVICE_CONFIG_MISSING");
  }

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

async function requireFinanceiroAccess(req: NextRequest, beneficio: "financeiro" | "financeiro_profissional" = "financeiro") {
  const authClient = await createSSRClient();

  const {
    data: { user },
    error: authError,
  } = await authClient.auth.getUser();

  if (authError || !user) {
    return {
      ok: false as const,
      response: respond(null, "no_session", 401),
    };
  }

  const acesso = await requireBenefitSSR(beneficio, req);

  if (!acesso.allowed) {
    return {
      ok: false as const,
      response: respond(null, acesso.reason, acesso.httpStatus),
    };
  }

  return {
    ok: true as const,
    userId: user.id,
    db: getSupabaseAdmin(),
  };
}

function normalizarTipo(value: unknown): "receita" | "despesa" | null {
  const tipo = String(value ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (tipo === "entrada" || tipo === "receita") return "receita";
  if (tipo === "saida" || tipo === "despesa") return "despesa";

  return null;
}

function validarData(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const data = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(data.getTime()) &&
    data.toISOString().slice(0, 10) === value
  );
}

function parseLancamento(
  body: unknown,
  partial = false
): ResultadoPayload {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, message: "Corpo da requisição inválido." };
  }

  const input = body as Record<string, unknown>;
  const data: LancamentoPayload = {};

  if (!partial || "descricao" in input) {
    const descricao = String(input.descricao ?? "").trim();

    if (!descricao || descricao.length > 500) {
      return { ok: false, message: "Descrição inválida." };
    }

    data.descricao = descricao;
  }

  if (!partial || "tipo" in input) {
    const tipo = normalizarTipo(input.tipo);

    if (!tipo) {
      return { ok: false, message: "Tipo deve ser entrada ou saída." };
    }

    data.tipo = tipo;
  }

  if (!partial || "valor" in input) {
    const valor =
      typeof input.valor === "number" || typeof input.valor === "string"
        ? Number(input.valor)
        : NaN;

    if (!Number.isFinite(valor) || valor <= 0) {
      return { ok: false, message: "Valor financeiro inválido." };
    }

    data.valor = valor;
  }

  if (!partial || "data_lancamento" in input) {
    const value = input.data_lancamento;

    if (value === null && partial) {
      data.data_lancamento = null;
    } else {
      const dataTexto =
        value === undefined || value === null
          ? new Date().toISOString().slice(0, 10)
          : String(value).trim();

      if (!validarData(dataTexto)) {
        return { ok: false, message: "Data do lançamento inválida." };
      }

      data.data_lancamento = dataTexto;
    }
  }

  if (!partial || "categoria" in input) {
    const categoria = String(input.categoria ?? "").trim();

    if (categoria.length > 150) {
      return { ok: false, message: "Categoria muito longa." };
    }

    data.categoria = categoria || null;
  }

  if (partial && Object.keys(data).length === 0) {
    return { ok: false, message: "Nenhum campo válido para atualizar." };
  }

  return { ok: true, data };
}

function tratarErro(label: string, error: any) {
  console.error(`[Financeiro ${label}]`, error);

  if (error?.message === "FINANCEIRO_SERVICE_CONFIG_MISSING") {
    return respond(null, "Serviço financeiro indisponível.", 503);
  }

  return respond(null, "Não foi possível concluir a operação financeira.", 500);
}

function validarId(id: unknown): id is string {
  return (
    typeof id === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
  );
}

export async function GET(req: NextRequest) {
  try {
        const rtvAuthorization = await requireNonRtvOperationalAccess();

    if (rtvAuthorization.allowed === false) {
      return Response.json(
        { ok: false, error: rtvAuthorization.reason },
        {
          status: rtvAuthorization.status,
          headers: { "Cache-Control": "private, no-store" },
        }
      );
    }

const { searchParams } = new URL(req.url);
    const dre = searchParams.get("visao") === "dre";
    const acesso = await requireFinanceiroAccess(req, dre ? "financeiro_profissional" : "financeiro");
    if (!acesso.ok) return acesso.response;

    // O DRE segue a mesma fonte mensal do CFO, limitado à conta autenticada.
    // Nenhum parâmetro de titular é aceito para esta consulta.
    if (dre) {
      const { data, error } = await acesso.db.from("financeiro_mensal_view")
        .select("periodo,receita_total,custo_total,resultado_operacional")
        .eq("user_id", acesso.userId).order("periodo", { ascending: false }).limit(120);
      if (error) return tratarErro("DRE", error);
      const rows = (data ?? []).map(row => ({
        mes_referencia: typeof row.periodo === "string" && /^\d{4}-\d{2}$/.test(row.periodo) ? row.periodo + "-01" : row.periodo,
        receita_bruta: row.receita_total,
        despesas_operacionais: row.custo_total,
        resultado_operacional: row.resultado_operacional,
      }));
      return NextResponse.json({ ok: true, data: rows }, { headers: { "Cache-Control": "private, no-store" } });
    }
    const solicitado = Number(searchParams.get("limit") ?? 100);
    const limit = Number.isFinite(solicitado)
      ? Math.min(300, Math.max(1, Math.trunc(solicitado)))
      : 100;

    const { data, error } = await acesso.db
      .from("vw_financeiro_resumo")
      .select("*")
      .eq("user_id", acesso.userId)
      .limit(limit);

    if (error) return tratarErro("GET", error);

    return respond(data ?? []);
  } catch (error) {
    return tratarErro("GET", error);
  }
}

export async function POST(req: NextRequest) {
  try {
        const rtvAuthorization = await requireNonRtvOperationalAccess();

    if (rtvAuthorization.allowed === false) {
      return Response.json(
        { ok: false, error: rtvAuthorization.reason },
        {
          status: rtvAuthorization.status,
          headers: { "Cache-Control": "private, no-store" },
        }
      );
    }

const conferir = new URL(req.url).searchParams.get("visao") === "conciliacao";
    const acesso = await requireFinanceiroAccess(req, conferir ? "financeiro_profissional" : "financeiro");
    if (!acesso.ok) return acesso.response;

    let body: unknown;

    try {
      if (conferir) {
        // Limite também para requisições sem Content-Length.
        const reader = req.body?.getReader();
        if (!reader) return respond(null, "JSON inválido.", 400);
        let total = 0;
        const decoder = new TextDecoder("utf-8", { fatal: true });
        let raw = "";
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          total += value.byteLength;
          if (total > 8192) {
            await reader.cancel();
            return respond(null, "Requisição muito grande.", 413);
          }
          raw += decoder.decode(value, { stream: true });
        }
        body = JSON.parse(raw + decoder.decode());
      } else {
        body = await req.json();
      }
    } catch {
      return respond(null, "JSON inválido.", 400);
    }

    // Consulta explícita e somente leitura das duas fontes já unificadas.
    // Nenhum CPF, chave fiscal, conta bancária ou identificador de outro titular é necessário.
    if (conferir) {
      const pares = body && typeof body === "object" && "pares" in body ? body.pares : null;
      if (!Array.isArray(pares) || pares.length < 1 || pares.length > 25) return respond(null, "Confira até 25 vínculos por vez.", 400);
      const dia = (v: string) => Date.parse(v + "T00:00:00Z") / 86400000;
      const iso = (v: number) => new Date(v * 86400000).toISOString().slice(0, 10);
      const registros: { inicio: number; fim: number; centavos: number; natureza: string }[] = [];
      for (const p of pares) {
        if (!p || typeof p !== "object" || !["receita", "despesa"].includes(p.natureza) ||
            !Number.isSafeInteger(p.centavos) || p.centavos <= 0 || p.centavos > 999999999999 ||
            typeof p.nota !== "string" || typeof p.extrato !== "string" || !validarData(p.nota) || !validarData(p.extrato) ||
            p.nota < "1900-01-01" || p.extrato < "1900-01-01" || p.nota > "9998-12-31" || p.extrato > "9998-12-31")
          return respond(null, "Vínculo financeiro inválido.", 400);
        registros.push({ inicio: Math.min(dia(p.nota), dia(p.extrato)) - 7,
          fim: Math.max(dia(p.nota), dia(p.extrato)) + 7, centavos: p.centavos, natureza: p.natureza });
      }
      const inicio = Math.min(...registros.map(p => p.inicio));
      const fim = Math.max(...registros.map(p => p.fim));
      if (fim - inicio > 76) return respond(null, "Confira períodos de até 62 dias por vez.", 400);
      const { data, error } = await acesso.db.from("financeiro_movimentos_unificados_view")
        .select("data,tipo,valor").eq("user_id", acesso.userId)
        .gte("data", iso(inicio)).lte("data", iso(fim))
        .in("valor", [...new Set(registros.map(p => p.centavos / 100))]).limit(201);
      if (error || !Array.isArray(data) || data.length > 200) return respond(null, "Consulta incompleta. Reduza o período ou tente novamente.", 503);
      const possiveis = registros.map(p => data.filter(row => {
        const d = typeof row.data === "string" ? dia(row.data) : NaN;
        return row.tipo === p.natureza && Math.round(Number(row.valor) * 100) === p.centavos && d >= p.inicio && d <= p.fim;
      }).length);
      return NextResponse.json({ ok: true, data: { possiveis, contabilizado: false } }, { headers: { "Cache-Control": "private, no-store" } });
    }

    const parsed = parseLancamento(body);

    if ("message" in parsed) {
      return respond(null, parsed.message, 400);
    }

    const payload = {
      ...parsed.data,
      user_id: acesso.userId,
    };

    const { data, error } = await acesso.db
      .from("movimentacoes")
      .insert(payload)
      .select("*")
      .single();

    if (error) return tratarErro("POST", error);

    return respond(data, "Lançamento registrado", 201);
  } catch (error) {
    return tratarErro("POST", error);
  }
}

export async function PUT(req: NextRequest) {
  try {
        const rtvAuthorization = await requireNonRtvOperationalAccess();

    if (rtvAuthorization.allowed === false) {
      return Response.json(
        { ok: false, error: rtvAuthorization.reason },
        {
          status: rtvAuthorization.status,
          headers: { "Cache-Control": "private, no-store" },
        }
      );
    }

const acesso = await requireFinanceiroAccess(req);
    if (!acesso.ok) return acesso.response;

    let body: unknown;

    try {
      body = await req.json();
    } catch {
      return respond(null, "JSON inválido.", 400);
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return respond(null, "Corpo da requisição inválido.", 400);
    }

    const input = body as Record<string, unknown>;
    const id = input.id;

    if (!validarId(id)) {
      return respond(null, "ID do lançamento inválido.", 400);
    }

    const parsed = parseLancamento(input, true);

    if ("message" in parsed) {
      return respond(null, parsed.message, 400);
    }

    const { data, error } = await acesso.db
      .from("movimentacoes")
      .update(parsed.data)
      .eq("id", id)
      .eq("user_id", acesso.userId)
      .select("*")
      .maybeSingle();

    if (error) return tratarErro("PUT", error);
    if (!data) return respond(null, "Lançamento não encontrado.", 404);

    return respond(data, "Lançamento atualizado");
  } catch (error) {
    return tratarErro("PUT", error);
  }
}

export async function DELETE(req: NextRequest) {
  try {
        const rtvAuthorization = await requireNonRtvOperationalAccess();

    if (rtvAuthorization.allowed === false) {
      return Response.json(
        { ok: false, error: rtvAuthorization.reason },
        {
          status: rtvAuthorization.status,
          headers: { "Cache-Control": "private, no-store" },
        }
      );
    }

const acesso = await requireFinanceiroAccess(req);
    if (!acesso.ok) return acesso.response;

    const id = new URL(req.url).searchParams.get("id");

    if (!validarId(id)) {
      return respond(null, "ID do lançamento inválido.", 400);
    }

    const { data, error } = await acesso.db
      .from("movimentacoes")
      .delete()
      .eq("id", id)
      .eq("user_id", acesso.userId)
      .select("id")
      .maybeSingle();

    if (error) return tratarErro("DELETE", error);
    if (!data) return respond(null, "Lançamento não encontrado.", 404);

    return respond({ id: data.id }, "Lançamento removido");
  } catch (error) {
    return tratarErro("DELETE", error);
  }
}

