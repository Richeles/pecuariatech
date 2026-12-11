// app/api/pastagem/route.ts
// PecuariaTech – API Pastagem Premium Ultra Nutricional
// Inclui tipo de pastagem, nutrientes, manejo e silagem

import { NextRequest, NextResponse } from "next/server";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("❌ Supabase env vars missing");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}


async function authorizePastagem(request: NextRequest) {
  const authorization = await requireNonRtvOperationalAccess();

  if (authorization.allowed === false) {
    return {
      allowed: false as const,
      response: NextResponse.json(
        { ok: false, error: authorization.reason },
        {
          status: authorization.status,
          headers: { "Cache-Control": "private, no-store" },
        }
      ),
    };
  }

  const planGate = await requireBenefitSSR("pastagem", request);
  if (!planGate.allowed) {
    return {
      allowed: false as const,
      response: NextResponse.json(
        { ok: false, error: planGate.reason },
        {
          status: planGate.httpStatus,
          headers: { "Cache-Control": "private, no-store" },
        }
      ),
    };
  }

  return { allowed: true as const, authorization };
}

function respond(data: any, message?: string, status = 200) {
  return NextResponse.json({
    ok: status < 400,
    message: message || (status < 400 ? "Operacao concluida" : "Erro na operacao"),
    data,
    timestamp: new Date().toISOString(),
  }, { status });
}

const VALID_UFS = new Set([
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS",
  "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC",
  "SP", "SE", "TO",
]);

function nullableNumber(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : NaN;
}

function validatePastureLocation(location: {
  estado: string | null;
  municipio: string | null;
  latitude: number | null;
  longitude: number | null;
}): string | null {
  if (location.estado && !VALID_UFS.has(location.estado)) {
    return "Informe uma UF brasileira válida.";
  }
  if (
    location.municipio &&
    (location.municipio.length < 2 || location.municipio.length > 120)
  ) {
    return "O município deve ter entre 2 e 120 caracteres.";
  }
  if ((location.latitude === null) !== (location.longitude === null)) {
    return "Informe latitude e longitude juntas.";
  }
  if (
    location.latitude !== null &&
    (location.latitude < -90 ||
      location.latitude > 90 ||
      location.longitude === null ||
      location.longitude < -180 ||
      location.longitude > 180)
  ) {
    return "As coordenadas geográficas estão fora dos limites válidos.";
  }
  return null;
}

// GET – Listar piquetes com dados nutricionais
export async function GET(req: NextRequest) {
  try {
        const access = await authorizePastagem(req);
    if (access.allowed === false) return access.response;
    const authorization = access.authorization;
    const { searchParams } = new URL(req.url);
    const requestedUserId = searchParams.get("user_id");
    const supabase = getSupabase();
    let query = supabase.from("vw_pastagem").select("*");

    if (authorization.actor === "admin_master") {
      if (requestedUserId) {
        query = query.eq("user_id", requestedUserId);
      }
    } else {
      query = query.eq("user_id", authorization.userId);
    }
    const { data, error } = await query;
    if (error) {
      console.error("[Pastagem GET] Erro:", error);
      return respond(null, error.message, 500);
    }
    return respond(data || []);
  } catch (err: any) {
    console.error("[Pastagem GET] Excecao:", err);
    return respond(null, err?.message || "Erro interno", 500);
  }
}

// POST – Adicionar piquete com informações nutricionais
export async function POST(req: NextRequest) {
  try {
        const access = await authorizePastagem(req);
    if (access.allowed === false) return access.response;
    const authorization = access.authorization;
const body = await req.json();
    const {
      user_id,
      nome,
      tipo_forragem,
      area,
      data_plantio,
      observacoes,
      // NOVOS CAMPOS NUTRICIONAIS
      nutriente_indicado,    // Ex: Nitrogênio, Fósforo, Potássio
      tipo_manejo,           // Ex: Rotacionado, Contínuo, Intensivo
      irrigacao,             // Ex: Sim, Não, Aspersão
      qualidade_solo,        // Ex: Alta, Média, Baixa
      observacoes_nutricao,  // Observações sobre nutrição do solo
      produtividade_estimada,// kg MS/ha/ano
      especie_animal,        // Ex: Bovino, Ovino
      capacidade_suporte,    // UA/ha
      estado,
      municipio,
      latitude,
      longitude,
    } = body;

    if (!nome || area === undefined || area === null || area === "") {
      return respond(null, "Campos obrigatórios: nome e área", 400);
    }

    const location = {
      estado: typeof estado === "string" && estado.trim()
        ? estado.trim().toUpperCase()
        : null,
      municipio: typeof municipio === "string" && municipio.trim()
        ? municipio.trim()
        : null,
      latitude: nullableNumber(latitude),
      longitude: nullableNumber(longitude),
    };
    const locationError = validatePastureLocation(location);
    if (
      Number.isNaN(location.latitude) ||
      Number.isNaN(location.longitude) ||
      locationError
    ) {
      return respond(null, locationError || "Coordenadas geográficas inválidas.", 400);
    }

    // Sem user_id explícito, inclusive para o Admin Master, a gravação
    // pertence à identidade autenticada. Isso evita titularidade fixa no front-end.
    const targetUserId =
      authorization.actor === "admin_master" &&
      typeof user_id === "string" &&
      user_id.trim()
        ? user_id.trim()
        : authorization.userId;

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(targetUserId)) {
      return respond(null, "Titular da pastagem inválido", 400);
    }

    const supabase = getSupabase();

    const { data, error } = await supabase
      .from("pastagem")
      .insert({
        id: crypto.randomUUID(),
        user_id: targetUserId,
        nome,
        tipo_forragem: tipo_forragem || null,
        area: parseFloat(area),
        data_plantio: data_plantio || new Date().toISOString().split("T")[0],
        observacoes: observacoes || null,
        // Campos nutricionais
        nutriente_indicado: nutriente_indicado || null,
        tipo_manejo: tipo_manejo || null,
        irrigacao: irrigacao || null,
        qualidade_solo: qualidade_solo || null,
        observacoes_nutricao: observacoes_nutricao || null,
        produtividade_estimada: produtividade_estimada ? parseFloat(produtividade_estimada) : null,
        especie_animal: especie_animal || null,
        capacidade_suporte: capacidade_suporte ? parseFloat(capacidade_suporte) : null,
        estado: location.estado,
        municipio: location.municipio,
        latitude: location.latitude,
        longitude: location.longitude,
      })
      .select()
      .single();

    if (error) {
      console.error("[Pastagem POST] Erro:", error);
      if (error.code === "PGRST204") {
        return respond(
          null,
          "Colunas nutricionais nao encontradas. Execute: ALTER TABLE pastagem ADD COLUMN nutriente_indicado TEXT; ADD COLUMN tipo_manejo TEXT; ADD COLUMN irrigacao TEXT; ADD COLUMN qualidade_solo TEXT; ADD COLUMN observacoes_nutricao TEXT; ADD COLUMN produtividade_estimada NUMERIC; ADD COLUMN especie_animal TEXT; ADD COLUMN capacidade_suporte NUMERIC;",
          500
        );
      }
      return respond(null, error.message, 500);
    }

    return respond(data, "Pastagem cadastrada com sucesso", 201);
  } catch (err: any) {
    console.error("[Pastagem POST] Excecao:", err);
    return respond(null, err?.message || "Erro ao adicionar piquete", 500);
  }
}

// PUT – Atualizar piquete (inclui dados nutricionais)
export async function PUT(req: NextRequest) {
  try {
        const access = await authorizePastagem(req);
    if (access.allowed === false) return access.response;
    const authorization = access.authorization;
const body = await req.json();
    const { id, ...updates } = body;
    if (!id) return respond(null, "ID da pastagem é obrigatório", 400);

    if (authorization.actor !== "admin_master") {
      delete updates.user_id;
    }

    const supabase = getSupabase();
    const updatePayload: Record<string, unknown> = {
      ...updates,
      nutriente_indicado: updates.nutriente_indicado || null,
      tipo_manejo: updates.tipo_manejo || null,
      irrigacao: updates.irrigacao || null,
      qualidade_solo: updates.qualidade_solo || null,
      observacoes_nutricao: updates.observacoes_nutricao || null,
      produtividade_estimada: updates.produtividade_estimada ? parseFloat(updates.produtividade_estimada) : null,
      capacidade_suporte: updates.capacidade_suporte ? parseFloat(updates.capacidade_suporte) : null,
    };

    const locationKeys = ["estado", "municipio", "latitude", "longitude"];
    const hasLocationUpdate = locationKeys.some((key) =>
      Object.prototype.hasOwnProperty.call(updates, key)
    );

    if (hasLocationUpdate) {
      let existingQuery = supabase
        .from("pastagem")
        .select("estado,municipio,latitude,longitude")
        .eq("id", id);

      if (authorization.actor !== "admin_master") {
        existingQuery = existingQuery.eq("user_id", authorization.userId);
      }

      const { data: existing, error: existingError } = await existingQuery.maybeSingle();
      if (existingError || !existing) {
        return respond(null, "Pastagem não encontrada para esta conta.", 404);
      }

      const nextLocation = {
        estado: Object.prototype.hasOwnProperty.call(updates, "estado")
          ? (typeof updates.estado === "string" && updates.estado.trim()
              ? updates.estado.trim().toUpperCase()
              : null)
          : existing.estado,
        municipio: Object.prototype.hasOwnProperty.call(updates, "municipio")
          ? (typeof updates.municipio === "string" && updates.municipio.trim()
              ? updates.municipio.trim()
              : null)
          : existing.municipio,
        latitude: Object.prototype.hasOwnProperty.call(updates, "latitude")
          ? nullableNumber(updates.latitude)
          : nullableNumber(existing.latitude),
        longitude: Object.prototype.hasOwnProperty.call(updates, "longitude")
          ? nullableNumber(updates.longitude)
          : nullableNumber(existing.longitude),
      };

      const locationError = validatePastureLocation(nextLocation);
      if (
        Number.isNaN(nextLocation.latitude) ||
        Number.isNaN(nextLocation.longitude) ||
        locationError
      ) {
        return respond(null, locationError || "Coordenadas geográficas inválidas.", 400);
      }

      updatePayload.estado = nextLocation.estado;
      updatePayload.municipio = nextLocation.municipio;
      updatePayload.latitude = nextLocation.latitude;
      updatePayload.longitude = nextLocation.longitude;
    }

    let updateQuery = supabase
      .from("pastagem")
      .update(updatePayload)
      .eq("id", id);

    if (authorization.actor !== "admin_master") {
      updateQuery = updateQuery.eq("user_id", authorization.userId);
    }

    const { data, error } = await updateQuery.select().single();
    if (error) {
      console.error("[Pastagem PUT] Erro:", error);
      return respond(null, error.message, 500);
    }
    return respond(data, "Piquete atualizado", 200);
  } catch (err: any) {
    console.error("[Pastagem PUT] Excecao:", err);
    return respond(null, err?.message || "Erro ao atualizar", 500);
  }
}

// DELETE
export async function DELETE(req: NextRequest) {
  try {
        const access = await authorizePastagem(req);
    if (access.allowed === false) return access.response;
    const authorization = access.authorization;
const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) return respond(null, "ID do piquete e obrigatorio", 400);
    const supabase = getSupabase();
    let deleteQuery = supabase
      .from("pastagem")
      .delete()
      .eq("id", id);

    if (authorization.actor !== "admin_master") {
      deleteQuery = deleteQuery.eq("user_id", authorization.userId);
    }

    const { error } = await deleteQuery;
    if (error) {
      console.error("[Pastagem DELETE] Erro:", error);
      return respond(null, error.message, 500);
    }
    return respond({ id }, "Piquete removido", 200);
  } catch (err: any) {
    console.error("[Pastagem DELETE] Excecao:", err);
    return respond(null, err?.message || "Erro ao remover", 500);
  }
}

