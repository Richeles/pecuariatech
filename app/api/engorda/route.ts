import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createSupabaseServer } from "../../lib/supabase-server";
import { requireBenefitSSR } from "../../lib/getStatusPlanoSSR";

class PayloadValidationError extends Error {}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function getAuthenticatedContext() {
  const authClient = await createSupabaseServer();

  const {
    data: { user },
    error,
  } = await authClient.auth.getUser();

  if (error || !user) {
    return { user: null, db: null };
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error("Configuração administrativa do Supabase ausente.");
  }

  const db = createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });

  return { user, db };
}

function errorResponse(message: string, status: number) {
  return NextResponse.json(
    { ok: false, error: message, message },
    { status }
  );
}

function buildPayload(body: Record<string, unknown>) {
  const payload: Record<string, unknown> = {};

  const stringFields = [
    "lote",
    "tipo_racao",
    "suplemento",
    "silagem",
    "nutriente_principal",
    "observacoes_nutricao",
  ];

  for (const field of stringFields) {
    if (body[field] !== undefined) {
      const value = body[field];
      payload[field] =
        value === null ? null : String(value).trim() || null;
    }
  }

  const numericFields = [
    "peso_inicial",
    "peso_final",
    "gmd",
    "duracao_dias",
    "consumo_diario",
    "eficiencia_conversao",
    "custo_alimentar_dia",
  ];

  for (const field of numericFields) {
    if (body[field] === undefined) continue;

    const value = body[field];

    if (value === null || value === "") {
      payload[field] = null;
      continue;
    }

    const number = Number(value);

    if (!Number.isFinite(number)) {
      throw new PayloadValidationError(`Valor numérico inválido: ${field}`);
    }

    if (field === "duracao_dias" && !Number.isInteger(number)) {
      throw new PayloadValidationError("A duração deve ser um número inteiro.");
    }

    payload[field] = number;
  }

  for (const field of ["data_inicio", "data_fim"]) {
    if (body[field] === undefined) continue;

    const value = body[field];

    if (value === null || value === "") {
      payload[field] = null;
      continue;
    }

    const date = String(value);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new PayloadValidationError(`Data inválida: ${field}`);
    }

    payload[field] = date;
  }

  return payload;
}

// GET — Listar somente lotes do usuário autenticado.
export async function GET(request: NextRequest) {
  try {

    // MPVEC_RTV_OPERATIONAL_GUARD: GET
    const operationalAccess = await requireNonRtvOperationalAccess();
    if ("reason" in operationalAccess) {
      return NextResponse.json(
        { ok: false, error: operationalAccess.reason },
        {
          status: operationalAccess.status,
          headers: { "Cache-Control": "private, no-store" },
        }
      );
    }
    const { user, db } = await getAuthenticatedContext();

    if (!user || !db) {
      return errorResponse("Usuário não autenticado.", 401);
    }

    const gate = await requireBenefitSSR("engorda_base", request);

    if (!gate.allowed) {
      return NextResponse.json(
        { ok: false, reason: gate.reason },
        { status: gate.httpStatus }
      );
    }
    const [lotesResult, resumoResult] = await Promise.all([
      db
        .from("engorda")
        .select("*")
        .eq("user_id", user.id)
        .order("data_inicio", { ascending: false }),
      db
        .from("vw_engorda")
        .select("gmd_medio,peso_inicial_medio,peso_final_medio,duracao_media,total_lotes,ultima_atualizacao")
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);

    if (lotesResult.error) {
      console.error("[ENGORDA][GET]", lotesResult.error.code, lotesResult.error.message);
      return errorResponse("Não foi possível consultar os lotes.", 500);
    }

    if (resumoResult.error) {
      console.error("[ENGORDA][RESUMO]", resumoResult.error.code);
    }

    return NextResponse.json(
      {
        ok: true,
        rows: lotesResult.data ?? [],
        summary: resumoResult.error ? null : resumoResult.data ?? null,
        summary_status: resumoResult.error
          ? "unavailable"
          : resumoResult.data
            ? "available"
            : "empty",
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    console.error("[ENGORDA][GET][INTERNAL]", error);
    return errorResponse("Erro interno ao consultar Engorda.", 500);
  }
}

// POST — Cadastrar lote atribuindo user_id exclusivamente pela sessão.
export async function POST(req: NextRequest) {
  try {

    // MPVEC_RTV_OPERATIONAL_GUARD: POST
    const operationalAccess = await requireNonRtvOperationalAccess();
    if ("reason" in operationalAccess) {
      return NextResponse.json(
        { ok: false, error: operationalAccess.reason },
        {
          status: operationalAccess.status,
          headers: { "Cache-Control": "private, no-store" },
        }
      );
    }
    const { user, db } = await getAuthenticatedContext();

    if (!user || !db) {
      return errorResponse("Usuário não autenticado.", 401);
    }

    const gate = await requireBenefitSSR("engorda_base", req);

    if (!gate.allowed) {
      return NextResponse.json(
        { ok: false, reason: gate.reason },
        { status: gate.httpStatus }
      );
    }
    const body = await req.json().catch(() => null);

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return errorResponse("Corpo da requisição inválido.", 400);
    }

    const payload = buildPayload(body as Record<string, unknown>);

    if (
      typeof payload.lote !== "string" ||
      !payload.lote.trim()
    ) {
      return errorResponse("Informe o nome do lote.", 400);
    }

    if (
      typeof payload.peso_inicial !== "number" ||
      payload.peso_inicial <= 0
    ) {
      return errorResponse("Informe um peso inicial válido.", 400);
    }

    // Nunca aceitar user_id enviado pelo navegador.
    payload.user_id = user.id;

    const { data, error } = await db
      .from("engorda")
      .insert(payload)
      .select("*")
      .single();

    if (error) {
      console.error("[ENGORDA][POST]", error.code, error.message);

      return errorResponse(
        error.code === "23505"
          ? "Já existe um lote com essa identificação."
          : "Não foi possível cadastrar o lote.",
        error.code === "23505" ? 409 : 500
      );
    }

    return NextResponse.json(
      { ok: true, data },
      { status: 201 }
    );
  } catch (error) {
    console.error("[ENGORDA][POST][INTERNAL]", error);

    if (error instanceof PayloadValidationError) {
      return errorResponse(error.message, 400);
    }

    return errorResponse("Erro interno ao cadastrar lote.", 500);
  }
}