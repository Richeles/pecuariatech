import { randomBytes, createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServer } from "@/app/lib/supabase-server";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { isTelemetryFieldMap } from "@/app/lib/rebanho/telemetria-adapter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) throw new Error("Supabase server credentials are unavailable.");

  return createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

function responseError(message: string, status: number) {
  return NextResponse.json(
    { ok: false, error: message },
    { status, headers: { "Cache-Control": "private, no-store" } }
  );
}

async function authorize(request: NextRequest) {
  const operational = await requireNonRtvOperationalAccess();
  if (operational.allowed === false) {
    return { ok: false as const, response: responseError(operational.reason, operational.status) };
  }

  const gate = await requireBenefitSSR("rebanho", request);
  if (!gate.allowed) {
    return { ok: false as const, response: responseError(gate.reason, gate.httpStatus) };
  }

  const supabase = await createSupabaseServer();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user || data.user.id !== operational.userId) {
    return { ok: false as const, response: responseError("authentication_required", 401) };
  }

  return { ok: true as const, userId: data.user.id };
}

function cleanText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.trim();
  return cleaned ? cleaned.slice(0, maxLength) : null;
}

function jsonObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export async function GET(request: NextRequest) {
  try {
    const auth = await authorize(request);
    if (!auth.ok) return auth.response;

    const admin = createAdminClient();
    const { data: integrations, error } = await admin
      .from("rebanho_integracoes")
      .select("id,nome,provedor,status,field_map,created_at,updated_at,last_seen_at")
      .eq("user_id", auth.userId)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("[REBANHO][INTEGRACOES][GET]", error.code);
      return responseError("Não foi possível consultar as integrações.", 500);
    }

    const ids = (integrations ?? []).map((item) => item.id);
    let mappings: Array<Record<string, unknown>> = [];

    if (ids.length > 0) {
      const { data, error: mappingError } = await admin
        .from("rebanho_integracao_animais")
        .select("id,integration_id,animal_id,external_animal_id,chip_rfid,created_at")
        .eq("user_id", auth.userId)
        .in("integration_id", ids)
        .order("created_at", { ascending: false });

      if (mappingError) {
        console.error("[REBANHO][INTEGRACOES][MAPPINGS]", mappingError.code);
        return responseError("Não foi possível consultar os pareamentos.", 500);
      }
      mappings = data ?? [];
    }

    return NextResponse.json(
      { ok: true, integrations: integrations ?? [], mappings },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    console.error("[REBANHO][INTEGRACOES][GET][INTERNAL]", error);
    return responseError("Erro interno ao consultar integrações.", 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await authorize(request);
    if (!auth.ok) return auth.response;

    const body: unknown = await request.json().catch(() => null);
    if (!jsonObject(body)) return responseError("JSON inválido.", 400);

    const nome = cleanText(body.nome, 100);
    const provedor = cleanText(body.provedor, 80) ?? "generic";
    const fieldMap = body.field_map ?? {};

    if (!nome || nome.length < 2) {
      return responseError("Informe um nome de integração com pelo menos 2 caracteres.", 400);
    }
    if (!isTelemetryFieldMap(fieldMap)) {
      return responseError("Configuração field_map inválida.", 400);
    }

    // O segredo é gerado uma única vez. Apenas o SHA-256 fica armazenado.
    const deviceToken = `ptk_${randomBytes(32).toString("base64url")}`;
    const tokenHash = createHash("sha256").update(deviceToken).digest("hex");
    const admin = createAdminClient();

    const { data, error } = await admin
      .from("rebanho_integracoes")
      .insert({
        user_id: auth.userId,
        nome,
        provedor,
        status: "active",
        token_hash: tokenHash,
        field_map: fieldMap,
      })
      .select("id,nome,provedor,status,field_map,created_at")
      .single();

    if (error || !data) {
      console.error("[REBANHO][INTEGRACOES][POST]", error?.code);
      return responseError("Não foi possível criar a integração.", 500);
    }

    return NextResponse.json(
      {
        ok: true,
        integration: data,
        device_token: deviceToken,
        token_notice: "Copie este token agora. Ele não será exibido novamente.",
      },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("[REBANHO][INTEGRACOES][POST][INTERNAL]", error);
    return responseError("Erro interno ao criar integração.", 500);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await authorize(request);
    if (!auth.ok) return auth.response;

    const body: unknown = await request.json().catch(() => null);
    if (!jsonObject(body)) return responseError("JSON inválido.", 400);

    const integrationId = cleanText(body.integration_id, 64);
    if (!integrationId) return responseError("integration_id é obrigatório.", 400);

    const admin = createAdminClient();
    const { data: integration, error: integrationError } = await admin
      .from("rebanho_integracoes")
      .select("id,user_id,status")
      .eq("id", integrationId)
      .eq("user_id", auth.userId)
      .maybeSingle();

    if (integrationError) {
      console.error("[REBANHO][INTEGRACOES][PATCH][LOOKUP]", integrationError.code);
      return responseError("Não foi possível validar a integração.", 500);
    }
    if (!integration) return responseError("Integração não encontrada nesta fazenda.", 404);

    const updates: Record<string, unknown> = {};
    if (body.status !== undefined) {
      if (!["active", "paused", "revoked"].includes(String(body.status))) {
        return responseError("Status inválido.", 400);
      }
      updates.status = body.status;
    }
    if (body.field_map !== undefined) {
      if (!isTelemetryFieldMap(body.field_map)) {
        return responseError("Configuração field_map inválida.", 400);
      }
      updates.field_map = body.field_map;
    }
    if (body.rotate_token === true) {
      const newToken = `ptk_${randomBytes(32).toString("base64url")}`;
      updates.token_hash = createHash("sha256").update(newToken).digest("hex");
      const { data, error } = await admin
        .from("rebanho_integracoes")
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq("id", integrationId)
        .eq("user_id", auth.userId)
        .select("id,nome,provedor,status,field_map,updated_at")
        .single();

      if (error) {
        console.error("[REBANHO][INTEGRACOES][PATCH][ROTATE]", error.code);
        return responseError("Não foi possível rotacionar a credencial.", 500);
      }

      return NextResponse.json(
        { ok: true, integration: data, device_token: newToken, token_notice: "Guarde o novo token; o anterior foi invalidado." },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    if (Object.keys(updates).length > 0) {
      const { error } = await admin
        .from("rebanho_integracoes")
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq("id", integrationId)
        .eq("user_id", auth.userId);

      if (error) {
        console.error("[REBANHO][INTEGRACOES][PATCH][UPDATE]", error.code);
        return responseError("Não foi possível atualizar a integração.", 500);
      }
    }

    if (body.mappings !== undefined) {
      if (!Array.isArray(body.mappings) || body.mappings.length > 500) {
        return responseError("mappings deve conter até 500 pareamentos.", 400);
      }

      const mappings = body.mappings.map((raw) => {
        if (!jsonObject(raw)) return null;
        const animalId = cleanText(raw.animal_id, 64);
        const externalAnimalId = cleanText(raw.external_animal_id, 180);
        const chipRfid = cleanText(raw.chip_rfid, 180);
        if (!animalId || !externalAnimalId) return null;

        return {
          integration_id: integrationId,
          user_id: auth.userId,
          animal_id: animalId,
          external_animal_id: externalAnimalId,
          chip_rfid: chipRfid,
          updated_at: new Date().toISOString(),
        };
      });

      if (mappings.some((item) => item === null)) {
        return responseError("Cada pareamento exige animal_id e external_animal_id.", 400);
      }

      const validMappings = mappings.filter(
        (item): item is NonNullable<typeof item> => item !== null
      );
      const animalIds = [...new Set(validMappings.map((item) => item.animal_id))];
      if (animalIds.length > 0) {
        const { data: ownedAnimals, error: animalError } = await admin
          .from("animais")
          .select("id")
          .eq("user_id", auth.userId)
          .in("id", animalIds);

        if (animalError) {
          console.error("[REBANHO][INTEGRACOES][PATCH][ANIMALS]", animalError.code);
          return responseError("Não foi possível validar os animais.", 500);
        }

        const owned = new Set((ownedAnimals ?? []).map((item) => item.id));
        if (animalIds.some((id) => !owned.has(id))) {
          return responseError("Um ou mais animais não pertencem a esta fazenda.", 403);
        }
      }

      const { error: mappingError } = await admin
        .from("rebanho_integracao_animais")
        .upsert(validMappings, { onConflict: "integration_id,external_animal_id" });

      if (mappingError) {
        console.error("[REBANHO][INTEGRACOES][PATCH][MAPPINGS]", mappingError.code);
        return responseError("Não foi possível salvar os pareamentos.", 500);
      }
    }

    return NextResponse.json(
      { ok: true, message: "Integração atualizada." },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    console.error("[REBANHO][INTEGRACOES][PATCH][INTERNAL]", error);
    return responseError("Erro interno ao atualizar integração.", 500);
  }
}
