import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import {
  isTelemetryFieldMap,
  normalizeTelemetryPayload,
} from "@/app/lib/rebanho/telemetria-adapter";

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
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

function readDeviceToken(request: NextRequest): string | null {
  const authorization = request.headers.get("authorization") ?? "";
  const bearer = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  const token = bearer ?? request.headers.get("x-pecuariatech-device-token");
  if (!token || token.length < 30 || token.length > 300) return null;
  return token.trim();
}

function stableEventId(integrationId: string, event: {
  type: string;
  external_animal_id: string | null;
  chip_rfid: string | null;
  value_text: string | null;
  value_number: number | null;
  unit: string | null;
  measured_at: string | null;
  sensor_id: string | null;
}): string {
  const material = JSON.stringify({
    type: event.type,
    external_animal_id: event.external_animal_id,
    chip_rfid: event.chip_rfid,
    value_text: event.value_text,
    value_number: event.value_number,
    unit: event.unit,
    measured_at: event.measured_at,
    sensor_id: event.sensor_id,
  });
  return createHash("sha256")
    .update(integrationId)
    .update(":")
    .update(material)
    .digest("hex");
}

export async function POST(request: NextRequest) {
  try {
    const token = readDeviceToken(request);
    if (!token) return responseError("device_authentication_required", 401);

    const declaredLength = Number(request.headers.get("content-length") ?? 0);
    if (declaredLength > 256 * 1024) {
      return responseError("payload_too_large_max_256kb", 413);
    }

    const payload: unknown = await request.json().catch(() => null);
    if (!payload || typeof payload !== "object") {
      return responseError("invalid_json_payload", 400);
    }
    if (new TextEncoder().encode(JSON.stringify(payload)).byteLength > 256 * 1024) {
      return responseError("payload_too_large_max_256kb", 413);
    }

    const tokenHash = createHash("sha256").update(token).digest("hex");
    const admin = createAdminClient();
    const { data: integration, error: integrationError } = await admin
      .from("rebanho_integracoes")
      .select("id,user_id,status,field_map")
      .eq("token_hash", tokenHash)
      .eq("status", "active")
      .maybeSingle();

    if (integrationError) {
      console.error("[REBANHO][TELEMETRIA][AUTH]", integrationError.code);
      return responseError("device_authentication_unavailable", 503);
    }
    if (!integration) return responseError("invalid_or_inactive_device_token", 401);

    const fieldMap = isTelemetryFieldMap(integration.field_map)
      ? integration.field_map
      : {};
    const normalized = normalizeTelemetryPayload(payload, fieldMap);

    if (normalized.events.length === 0) {
      return NextResponse.json(
        {
          ok: normalized.rejected.length === 0,
          received: 0,
          inserted: 0,
          duplicates: 0,
          unmapped: 0,
          rejected: normalized.rejected,
        },
        { status: normalized.rejected.length ? 422 : 202, headers: { "Cache-Control": "no-store" } }
      );
    }

    const { data: mappings, error: mappingError } = await admin
      .from("rebanho_integracao_animais")
      .select("external_animal_id,chip_rfid,animal_id")
      .eq("integration_id", integration.id)
      .eq("user_id", integration.user_id);

    if (mappingError) {
      console.error("[REBANHO][TELEMETRIA][MAPPINGS]", mappingError.code);
      return responseError("animal_mapping_unavailable", 503);
    }

    const animalByExternalId = new Map<string, string>();
    const animalByChip = new Map<string, string>();
    for (const mapping of mappings ?? []) {
      animalByExternalId.set(mapping.external_animal_id, mapping.animal_id);
      if (mapping.chip_rfid) animalByChip.set(mapping.chip_rfid, mapping.animal_id);
    }

    const receivedAt = new Date().toISOString();
    let inserted = 0;
    let duplicates = 0;
    let unmapped = 0;
    const rejected = [...normalized.rejected];
    const unmappedEvents: Array<{ index: number; external_animal_id: string | null }> = [];
    const heartbeatEvents = normalized.events.filter((event) => event.type === "heartbeat").length;

    for (const event of normalized.events) {
      if (event.type === "heartbeat") continue;

      const animalId =
        (event.external_animal_id
          ? animalByExternalId.get(event.external_animal_id)
          : undefined) ??
        (event.chip_rfid ? animalByChip.get(event.chip_rfid) : undefined);

      if (!animalId) {
        unmapped += 1;
        unmappedEvents.push({
          index: event.index,
          external_animal_id: event.external_animal_id,
        });
        continue;
      }

      const eventId = event.event_id ?? stableEventId(integration.id, event);
      const row = {
        animal_id: animalId,
        tipo: event.type,
        valor_texto: event.value_text,
        valor_numero: event.value_number,
        unidade: event.unit,
        sensor_id: event.sensor_id,
        leitura_em: event.measured_at ?? receivedAt,
        qualidade_dado: event.quality,
        integration_id: integration.id,
        external_event_id: eventId,
      };

      const { error: insertError } = await admin.from("animal_dados").insert(row);
      if (!insertError) {
        inserted += 1;
      } else if (insertError.code === "23505") {
        duplicates += 1;
      } else {
        rejected.push({ index: event.index, reason: "persistence_failed" });
        console.error("[REBANHO][TELEMETRIA][INSERT]", insertError.code);
      }
    }

    const { error: touchError } = await admin
      .from("rebanho_integracoes")
      .update({ last_seen_at: receivedAt, updated_at: receivedAt })
      .eq("id", integration.id)
      .eq("user_id", integration.user_id);

    if (touchError) {
      console.error("[REBANHO][TELEMETRIA][HEARTBEAT]", touchError.code);
    }

    return NextResponse.json(
      {
        ok: rejected.length === 0 && unmapped === 0,
        received: normalized.events.length,
        inserted,
        duplicates,
        unmapped,
        heartbeats: heartbeatEvents,
        rejected,
        unmapped_events: unmappedEvents,
        received_at: receivedAt,
      },
      {
        status: rejected.length || unmapped ? 207 : 202,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (error) {
    console.error("[REBANHO][TELEMETRIA][INTERNAL]", error);
    return responseError("telemetry_ingestion_failed", 500);
  }
}
