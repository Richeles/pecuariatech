import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createSupabaseServer } from "../../../lib/supabase-server";
import { requireBenefitSSR } from "../../../lib/getStatusPlanoSSR";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

class PayloadValidationError extends Error {}

type RouteContext = {
  params: Promise<{ id: string }>;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    throw new Error("Configuracao administrativa do Supabase ausente.");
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

function validarId(id: string) {
  return UUID_PATTERN.test(id);
}

function buildNutritionPatch(body: Record<string, unknown>) {
  const payload: Record<string, unknown> = {};

  const stringFields = [
    "tipo_racao",
    "suplemento",
    "silagem",
    "nutriente_principal",
    "observacoes_nutricao",
  ];

  for (const field of stringFields) {
    if (body[field] === undefined) continue;

    const value = body[field];

    if (value !== null && typeof value !== "string") {
      throw new PayloadValidationError(`Campo invalido: ${field}`);
    }

    payload[field] =
      value === null ? null : (value as string).trim() || null;
  }

  if (body.consumo_diario !== undefined) {
    const value = body.consumo_diario;

    if (value === null || value === "") {
      payload.consumo_diario = null;
    } else {
      const number = Number(value);

      if (!Number.isFinite(number) || number < 0) {
        throw new PayloadValidationError(
          "Consumo diario deve ser um numero valido e nao negativo."
        );
      }

      payload.consumo_diario = number;
    }
  }

  return payload;
}

export async function GET(
  request: NextRequest,
  context: RouteContext
) {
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
    const { id } = await context.params;

    if (!validarId(id)) {
      return errorResponse("Identificador de lote invalido.", 400);
    }

    const { user, db } = await getAuthenticatedContext();

    if (!user || !db) {
      return errorResponse("Usuario nao autenticado.", 401);
    }

    const gate = await requireBenefitSSR("engorda_base", request);

    if (!gate.allowed) {
      return NextResponse.json(
        { ok: false, reason: gate.reason },
        { status: gate.httpStatus }
      );
    }
    const { data, error } = await db
      .from("engorda")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) {
      console.error("[ENGORDA][ID][GET]", error.code);
      return errorResponse("Nao foi possivel consultar o lote.", 500);
    }

    if (!data) {
      return errorResponse("Lote nao encontrado.", 404);
    }

    return NextResponse.json({ ok: true, data });
  } catch (error) {
    console.error("[ENGORDA][ID][GET][INTERNAL]", error);
    return errorResponse("Erro interno ao consultar o lote.", 500);
  }
}

export async function PUT(
  request: NextRequest,
  context: RouteContext
) {
  try {

    // MPVEC_RTV_OPERATIONAL_GUARD: PUT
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
    const { id } = await context.params;

    if (!validarId(id)) {
      return errorResponse("Identificador de lote invalido.", 400);
    }

    const { user, db } = await getAuthenticatedContext();

    if (!user || !db) {
      return errorResponse("Usuario nao autenticado.", 401);
    }

    const gate = await requireBenefitSSR("engorda_base", request);

    if (!gate.allowed) {
      return NextResponse.json(
        { ok: false, reason: gate.reason },
        { status: gate.httpStatus }
      );
    }
    const body = await request.json().catch(() => null);

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return errorResponse("Corpo da requisicao invalido.", 400);
    }

    const payload = buildNutritionPatch(
      body as Record<string, unknown>
    );

    if (Object.keys(payload).length === 0) {
      return errorResponse("Nenhum campo nutricional informado.", 400);
    }

    const { data, error } = await db
      .from("engorda")
      .update(payload)
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .maybeSingle();

    if (error) {
      console.error("[ENGORDA][ID][PUT]", error.code);
      return errorResponse("Nao foi possivel atualizar a nutricao.", 500);
    }

    if (!data) {
      return errorResponse("Lote nao encontrado.", 404);
    }

    return NextResponse.json({ ok: true, data });
  } catch (error) {
    if (error instanceof PayloadValidationError) {
      return errorResponse(error.message, 400);
    }

    console.error("[ENGORDA][ID][PUT][INTERNAL]", error);
    return errorResponse("Erro interno ao atualizar a nutricao.", 500);
  }
}