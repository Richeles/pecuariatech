export type TelemetryKind = string;

export type TelemetryFieldMap = {
  records_path?: string;
  external_animal_id_path?: string;
  chip_rfid_path?: string;
  type_path?: string;
  value_path?: string;
  text_value_path?: string;
  numeric_value_path?: string;
  unit_path?: string;
  timestamp_path?: string;
  quality_path?: string;
  sensor_id_path?: string;
  event_id_path?: string;
  type_aliases?: Record<string, string>;
};

export type CanonicalTelemetryEvent = {
  index: number;
  type: TelemetryKind;
  external_animal_id: string | null;
  chip_rfid: string | null;
  value_text: string | null;
  value_number: number | null;
  unit: string | null;
  measured_at: string | null;
  quality: number | null;
  sensor_id: string | null;
  event_id: string | null;
};

export type TelemetryNormalizationResult = {
  events: CanonicalTelemetryEvent[];
  rejected: Array<{ index: number; reason: string }>;
};

const TYPE_ALIASES: Record<string, string> = {
  chip_rfid: "chip_rfid",
  rfid: "chip_rfid",
  chip: "chip_rfid",
  epc: "chip_rfid",
  tag: "chip_rfid",
  brinco: "chip_rfid",
  peso: "peso",
  weight: "peso",
  weighing: "peso",
  scale: "peso",
  balanca: "peso",
  balança: "peso",
  temperatura: "temperatura",
  temperature: "temperatura",
  temp: "temperatura",
  thermal: "temperatura",
  gps: "gps",
  location: "gps",
  geolocation: "gps",
  localizacao: "gps",
  localização: "gps",
  heartbeat: "heartbeat",
  ping: "heartbeat",
  status: "heartbeat",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function readPath(source: unknown, path?: string): unknown {
  if (!path) return undefined;
  const parts = path.replace(/\[(\d+)\]/g, ".$1").split(".").filter(Boolean);
  let current: unknown = source;

  for (const part of parts) {
    if (!isRecord(current) && !Array.isArray(current)) return undefined;
    current = (current as Record<string, unknown>)[part];
  }

  return current;
}

function firstValue(
  source: Record<string, unknown>,
  configuredPath: string | undefined,
  aliases: string[]
): unknown {
  const configured = readPath(source, configuredPath);
  if (configured !== undefined && configured !== null) return configured;

  for (const alias of aliases) {
    const value = source[alias];
    if (value !== undefined && value !== null) return value;
  }
  return undefined;
}

function textValue(value: unknown, maxLength = 180): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value).trim();
  return text ? text.slice(0, maxLength) : null;
}

function numericValue(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (String(value).trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeTimestamp(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;

  let date: Date;
  if (typeof value === "number") {
    const milliseconds = value < 10_000_000_000 ? value * 1000 : value;
    date = new Date(milliseconds);
  } else {
    date = new Date(value);
  }

  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function normalizeKind(
  value: unknown,
  fieldMap: TelemetryFieldMap
): TelemetryKind | null {
  const raw = textValue(value, 60)?.toLowerCase();
  if (!raw) return null;

  const configured = Object.entries(fieldMap.type_aliases ?? {}).find(
    ([alias]) => alias.toLowerCase() === raw
  )?.[1];
  if (configured && /^[a-z][a-z0-9_]{0,59}$/.test(configured)) {
    return configured;
  }

  const known = TYPE_ALIASES[raw];
  if (known) return known;

  // Tipos proprietários são preservados como métricas customizadas seguras.
  // O nome é armazenado em animal_dados.tipo, sem gerar coluna ou tabela por fabricante.
  return /^[a-z][a-z0-9_]{0,59}$/.test(raw) ? raw : null;
}

function findRecords(
  payload: unknown,
  fieldMap: TelemetryFieldMap
): unknown[] {
  const configured = readPath(payload, fieldMap.records_path);
  if (Array.isArray(configured)) return configured;
  if (Array.isArray(payload)) return payload;
  if (!isRecord(payload)) return [];

  for (const key of ["events", "readings", "measurements", "records", "data"]) {
    const candidate = payload[key];
    if (Array.isArray(candidate)) return candidate;
  }

  return [payload];
}

/**
 * Converts vendor-specific webhook JSON into PecuariaTech's canonical
 * telemetry envelope. Custom JSON paths allow providers with nested payloads
 * to be integrated without changing the ingestion endpoint.
 */
export function normalizeTelemetryPayload(
  payload: unknown,
  fieldMap: TelemetryFieldMap = {}
): TelemetryNormalizationResult {
  const records = findRecords(payload, fieldMap);
  const events: CanonicalTelemetryEvent[] = [];
  const rejected: Array<{ index: number; reason: string }> = [];

  records.slice(0, 100).forEach((record, index) => {
    if (!isRecord(record)) {
      rejected.push({ index, reason: "record_not_object" });
      return;
    }

    const kind = normalizeKind(
      firstValue(record, fieldMap.type_path, [
        "type",
        "kind",
        "metric",
        "measurement",
        "sensor_type",
        "event_type",
        "tipo",
      ]),
      fieldMap
    );

    if (!kind) {
      rejected.push({ index, reason: "unsupported_measurement_type" });
      return;
    }

    const rawValue = firstValue(record, fieldMap.value_path, [
      "value",
      "reading",
      "measurement_value",
      "value_num",
      "numeric_value",
      "valor",
    ]);

    const rawText = firstValue(record, fieldMap.text_value_path, [
      "value_text",
      "valor_texto",
      "epc",
      "tag",
    ]);

    const rawNumber = firstValue(record, fieldMap.numeric_value_path, [
      "value_number",
      "valor_numero",
      "numeric_value",
    ]);

    const gpsObject = isRecord(rawValue) ? rawValue : null;
    const gpsText =
      kind === "gps" && gpsObject
        ? (() => {
            const latitude = numericValue(gpsObject.latitude ?? gpsObject.lat);
            const longitude = numericValue(
              gpsObject.longitude ?? gpsObject.lon ?? gpsObject.lng
            );
            return latitude !== null && longitude !== null
              ? `${latitude},${longitude}`
              : null;
          })()
        : null;
    const valueText = textValue(
      rawText !== undefined
        ? rawText
        : typeof rawValue === "string" || typeof rawValue === "number"
          ? rawValue
          : gpsText,
      500
    );
    const valueNumber = numericValue(
      rawNumber !== undefined ? rawNumber : rawValue
    );

    if (
      (kind === "peso" || kind === "temperatura") &&
      valueNumber === null
    ) {
      rejected.push({ index, reason: "numeric_value_required" });
      return;
    }

    if (
      (kind === "chip_rfid" || kind === "gps") &&
      !valueText
    ) {
      rejected.push({ index, reason: "text_value_required" });
      return;
    }

    if (
      kind !== "chip_rfid" &&
      kind !== "gps" &&
      kind !== "peso" &&
      kind !== "temperatura" &&
      kind !== "heartbeat" &&
      valueText === null &&
      valueNumber === null
    ) {
      rejected.push({ index, reason: "custom_metric_value_required" });
      return;
    }

    const externalAnimalId = textValue(
      firstValue(record, fieldMap.external_animal_id_path, [
        "external_animal_id",
        "animal_external_id",
        "animal_ref",
        "animal_uid",
        "animal_code",
        "tag_id",
        "eid",
      ])
    );

    const chipRfid = textValue(
      firstValue(record, fieldMap.chip_rfid_path, [
        "chip_rfid",
        "rfid",
        "epc",
        "brinco_eletronico",
      ])
    ) ?? (kind === "chip_rfid" ? valueText : null);

    const quality = numericValue(
      firstValue(record, fieldMap.quality_path, [
        "quality",
        "quality_score",
        "qualidade_dado",
      ])
    );

    events.push({
      index,
      type: kind,
      external_animal_id: externalAnimalId ?? chipRfid,
      chip_rfid: chipRfid,
      value_text: valueText,
      value_number: valueNumber,
      unit: textValue(
        firstValue(record, fieldMap.unit_path, [
          "unit",
          "units",
          "unidade",
          "uom",
        ]),
        32
      ),
      measured_at: normalizeTimestamp(
        firstValue(record, fieldMap.timestamp_path, [
          "measured_at",
          "reading_at",
          "timestamp",
          "ts",
          "created_at",
          "data_hora",
          "leitura_em",
        ])
      ),
      quality: quality !== null && quality >= 0 && quality <= 100 ? quality : null,
      sensor_id: textValue(
        firstValue(record, fieldMap.sensor_id_path, [
          "sensor_id",
          "device_id",
          "device",
          "serial",
          "reader_id",
        ])
      ),
      event_id: textValue(
        firstValue(record, fieldMap.event_id_path, [
          "event_id",
          "reading_id",
          "message_id",
          "uuid",
        ])
      ),
    });
  });

  if (records.length > 100) {
    rejected.push({ index: 100, reason: "batch_limit_exceeded_max_100" });
  }

  return { events, rejected };
}

export function isTelemetryFieldMap(
  value: unknown
): value is TelemetryFieldMap {
  if (!isRecord(value)) return false;
  const allowed = new Set([
    "records_path",
    "external_animal_id_path",
    "chip_rfid_path",
    "type_path",
    "value_path",
    "text_value_path",
    "numeric_value_path",
    "unit_path",
    "timestamp_path",
    "quality_path",
    "sensor_id_path",
    "event_id_path",
    "type_aliases",
  ]);

  return Object.entries(value).every(([key, path]) => {
    if (!allowed.has(key)) return false;
    if (key === "type_aliases") {
      if (!isRecord(path) || Object.keys(path).length > 50) return false;
      return Object.entries(path).every(
        ([alias, target]) =>
          alias.length > 0 &&
          alias.length <= 60 &&
          /^[a-z][a-z0-9_]{0,59}$/.test(String(target))
      );
    }
    return (
      typeof path === "string" &&
      path.length > 0 &&
      path.length <= 160 &&
      !path
        .replace(/\\[(\\d+)\\]/g, ".$1")
        .split(".")
        .some((part) =>
          ["__proto__", "prototype", "constructor"].includes(part)
        )
    );
  });
}
