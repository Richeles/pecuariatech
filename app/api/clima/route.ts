import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NOAA_URL =
  "https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso_advisory/ensodisc.shtml";
const MET_URL =
  "https://api.met.no/weatherapi/locationforecast/2.0/compact";
const WEATHER_TIMEOUT_MS = 8_000;
const VALID_UFS = new Set([
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS",
  "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC",
  "SP", "SE", "TO",
]);

const UF_IBGE_IDS: Record<string, number> = {
  AC: 12, AL: 27, AP: 16, AM: 13, BA: 29, CE: 23, DF: 53, ES: 32, GO: 52,
  MA: 21, MT: 51, MS: 50, MG: 31, PA: 15, PB: 25, PR: 41, PE: 26, PI: 22,
  RJ: 33, RN: 24, RS: 43, RO: 11, RR: 14, SC: 42, SP: 35, SE: 28, TO: 17,
};

type PastureLocation = {
  id: string;
  nome: string;
  estado: string | null;
  municipio: string | null;
  latitude: number | string | null;
  longitude: number | string | null;
  qualidade_solo: string | null;
  tipo_forragem: string | null;
};

type ForageRow = {
  nome: string;
  tipo: string;
  efeitos: string;
  clima_preferencial: string;
  efeito_el_nino: string | null;
  efeito_la_nina: string | null;
  indicacao_racas: string | null;
};

function json(data: Record<string, unknown>, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

function finiteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = WEATHER_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

async function getEnsoContext() {
  try {
    const response = await fetch(NOAA_URL, {
      headers: { Accept: "text/html" },
      next: { revalidate: 21_600 },
    });

    if (!response.ok) {
      return {
        status: "unavailable",
        clima: "indeterminado",
        issued_at: null,
        synopsis: null,
        error: "noaa_http_" + response.status,
        source_name: "NOAA Climate Prediction Center",
        source_url: NOAA_URL,
      };
    }

    const html = await response.text();
    const text = html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(?:p|div|h[1-6]|li)>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;|&#160;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&ntilde;/gi, "ñ")
      .replace(/&Ntilde;/g, "Ñ")
      .replace(/&deg;/gi, "°")
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&quot;/gi, '"')
      .replace(/&#(?:x([0-9a-f]+)|(\d+));/gi, (entity, hex, decimal) => {
        const codePoint = Number.parseInt(hex ?? decimal, hex ? 16 : 10);
        if (
          !Number.isInteger(codePoint) ||
          codePoint < 0 ||
          codePoint > 0x10ffff ||
          (codePoint >= 0xd800 && codePoint <= 0xdfff)
        ) {
          return entity;
        }
        return String.fromCodePoint(codePoint);
      })
      .replace(/[ \t]+/g, " ")
      .replace(/\n\s*/g, "\n")
      .trim();

    const statusLine =
      text.match(/ENSO Alert System Status\s*:\s*([^\n]{2,100})/i)?.[1]?.trim() ??
      "";
    const lowerStatus = normalizeText(statusLine);
    const clima = lowerStatus.includes("el nino")
      ? "el_nino"
      : lowerStatus.includes("la nina")
        ? "la_nina"
        : lowerStatus.includes("neutral")
          ? "normal"
          : "indeterminado";

    const synopsisIndex = text.toLowerCase().indexOf("synopsis:");
    let synopsis: string | null = null;
    if (synopsisIndex >= 0) {
      const after = text.slice(synopsisIndex + "synopsis:".length).trim();
      synopsis =
        after
          .split(/\n\s*During\s+[A-Z]/i)[0]
          .split(/\n{2,}/)[0]
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 900) || null;
    }

    const issuedIndex = text.toLowerCase().indexOf("issued by");
    const issuedAt =
      issuedIndex >= 0
        ? text
            .slice(issuedIndex, issuedIndex + 240)
            .match(/\b\d{1,2}\s+[A-Za-z]+\s+\d{4}\b/)?.[0] ?? null
        : null;

    return {
      status: statusLine || "not_reported",
      clima,
      issued_at: issuedAt,
      synopsis,
      error: null,
      source_name: "NOAA Climate Prediction Center",
      source_url: NOAA_URL,
    };
  } catch {
    return {
      status: "unavailable",
      clima: "indeterminado",
      issued_at: null,
      synopsis: null,
      error: "noaa_unreachable",
      source_name: "NOAA Climate Prediction Center",
      source_url: NOAA_URL,
    };
  }
}

type IbgeMunicipality = { id: number; nome: string; microrregiao?: { mesorregiao?: { UF?: { sigla?: string } } } };

function polygonCentroid(ring: number[][]): { latitude: number; longitude: number; area: number } | null {
  if (!Array.isArray(ring) || ring.length < 4) return null;
  let twiceArea = 0;
  let x = 0;
  let y = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x1, y1] = ring[i] ?? [];
    const [x2, y2] = ring[i + 1] ?? [];
    if (![x1, y1, x2, y2].every(Number.isFinite)) continue;
    const cross = x1 * y2 - x2 * y1;
    twiceArea += cross;
    x += (x1 + x2) * cross;
    y += (y1 + y2) * cross;
  }
  if (Math.abs(twiceArea) < 1e-12) return null;
  return {
    longitude: x / (3 * twiceArea),
    latitude: y / (3 * twiceArea),
    area: Math.abs(twiceArea / 2),
  };
}

function municipalGeometryCentroid(geometry: any): { latitude: number; longitude: number } | null {
  const polygons: number[][][][] =
    geometry?.type === "Polygon"
      ? [geometry.coordinates]
      : geometry?.type === "MultiPolygon"
        ? geometry.coordinates
        : [];
  let weightedLongitude = 0;
  let weightedLatitude = 0;
  let totalArea = 0;
  for (const polygon of polygons) {
    const outer = polygonCentroid(polygon?.[0]);
    if (!outer) continue;
    let netArea = outer.area;
    let netLongitude = outer.longitude * outer.area;
    let netLatitude = outer.latitude * outer.area;
    for (const hole of (polygon ?? []).slice(1)) {
      const inner = polygonCentroid(hole);
      if (!inner) continue;
      netArea -= inner.area;
      netLongitude -= inner.longitude * inner.area;
      netLatitude -= inner.latitude * inner.area;
    }
    if (netArea <= 0) continue;
    weightedLongitude += netLongitude;
    weightedLatitude += netLatitude;
    totalArea += netArea;
  }
  if (!totalArea) return null;
  const longitude = weightedLongitude / totalArea;
  const latitude = weightedLatitude / totalArea;
  return Number.isFinite(latitude) && Number.isFinite(longitude)
    ? { latitude, longitude }
    : null;
}

async function resolveMunicipalityCenter(municipio: string | null, estado: string | null) {
  const stateId = UF_IBGE_IDS[estado];
  if (!municipio || !stateId) return null;
  try {
    const stateResponse = await fetchWithTimeout(
      `https://servicodados.ibge.gov.br/api/v1/localidades/estados/${stateId}/municipios`,
      { method: "GET", headers: { Accept: "application/json" }, next: { revalidate: 86_400 } }
    );
    if (!stateResponse.ok) return null;
    const municipalities = (await stateResponse.json()) as IbgeMunicipality[];
    const target = normalizeText(municipio);
    const match = municipalities.find((item) => normalizeText(item.nome) === target);
    if (!match?.id) return null;

    const geometryResponse = await fetchWithTimeout(
      `https://servicodados.ibge.gov.br/api/v3/malhas/municipios/${match.id}?formato=application/vnd.geo%2Bjson&qualidade=minima`,
      { method: "GET", headers: { Accept: "application/geo+json, application/json" }, next: { revalidate: 2_592_000 } }
    );
    if (!geometryResponse.ok) return null;
    const feature = await geometryResponse.json();
    const geometry = feature?.geometry ?? feature?.features?.[0]?.geometry ?? feature?.features?.[0] ?? feature;
    const center = municipalGeometryCentroid(geometry);
    return center ? { ...center, municipalityCode: String(match.id), municipalityName: match.nome } : null;
  } catch {
    return null;
  }
}

async function getLocalForecast(latitude: number | null, longitude: number | null) {
  if (
    latitude === null ||
    longitude === null ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return {
      status: "pending_location",
      reason: "pasture_coordinates_missing",
      source_name: "MET Norway — Locationforecast 2.0",
      source_url: "https://api.met.no/weatherapi/locationforecast/2.0/documentation",
      license_url: "https://creativecommons.org/licenses/by/4.0/",
      source_date: null,
      forecast_model: "ECMWF",
      current_weather: null,
      daily_forecast: [],
    };
  }

  const userAgent =
    process.env.METNORWAY_USER_AGENT?.trim() ||
    "PecuariaTech/1.0 https://github.com/Richeles/pecuariatech/issues";

  try {
    const url = new URL(MET_URL);
    url.searchParams.set("lat", latitude.toFixed(4));
    url.searchParams.set("lon", longitude.toFixed(4));

    const response = await fetchWithTimeout(
      url.toString(),
      {
        method: "GET",
        headers: {
          Accept: "application/json",
          "User-Agent": userAgent,
        },
        next: { revalidate: 10_800 },
      }
    );

    if (!response.ok) {
      return {
        status: "unavailable",
        reason: "met_norway_http_" + response.status,
        source_name: "MET Norway — Locationforecast 2.0",
        source_url: "https://api.met.no/weatherapi/locationforecast/2.0/documentation",
        license_url: "https://creativecommons.org/licenses/by/4.0/",
        source_date: null,
        forecast_model: "ECMWF",
        current_weather: null,
        daily_forecast: [],
      };
    }

    const payload = await response.json();
    const series = Array.isArray(payload?.properties?.timeseries)
      ? payload.properties.timeseries
      : [];
    const first = series[0];
    const details = first?.data?.instant?.details ?? {};
    const temperature = finiteNumber(details.air_temperature);
    const humidity = finiteNumber(details.relative_humidity);
    const dewPoint = finiteNumber(details.dew_point_temperature);
    const validDewPoint =
      temperature !== null &&
      dewPoint !== null &&
      dewPoint >= -90 &&
      dewPoint <= temperature &&
      temperature <= 70;
    const thi =
      validDewPoint && temperature !== null && dewPoint !== null
        ? Number((temperature + 0.36 * dewPoint + 41.5).toFixed(1))
        : null;

    if (
      typeof first?.time !== "string" ||
      temperature === null ||
      humidity === null ||
      humidity < 0 ||
      humidity > 100
    ) {
      return {
        status: "partial",
        reason: "met_norway_payload_incomplete",
        source_name: "MET Norway — Locationforecast 2.0",
        source_url: "https://api.met.no/weatherapi/locationforecast/2.0/documentation",
        license_url: "https://creativecommons.org/licenses/by/4.0/",
        source_date: payload?.properties?.meta?.updated_at ?? null,
        forecast_model: "ECMWF",
        current_weather: null,
        daily_forecast: [],
      };
    }

    const byDate = new Map<
      string,
      {
        temperatures: number[];
        maxima: number[];
        minima: number[];
        precipitation: number[];
      }
    >();

    for (const point of series) {
      if (typeof point?.time !== "string") continue;
      const date = point.time.slice(0, 10);
      const pointDetails = point?.data?.instant?.details ?? {};
      const next6 = point?.data?.next_6_hours?.details ?? {};
      const next1 = point?.data?.next_1_hours?.details ?? {};
      const daily = byDate.get(date) ?? {
        temperatures: [],
        maxima: [],
        minima: [],
        precipitation: [],
      };
      const pointTemp = finiteNumber(pointDetails.air_temperature);
      const max = finiteNumber(next6.air_temperature_max);
      const min = finiteNumber(next6.air_temperature_min);
      const precipitation = finiteNumber(next1.precipitation_amount);
      if (pointTemp !== null) daily.temperatures.push(pointTemp);
      if (max !== null) daily.maxima.push(max);
      if (min !== null) daily.minima.push(min);
      if (precipitation !== null) daily.precipitation.push(precipitation);
      byDate.set(date, daily);
    }

    const dailyForecast = Array.from(byDate.entries())
      .slice(0, 3)
      .map(([date, value]) => {
        const maxValues = value.maxima.length ? value.maxima : value.temperatures;
        const minValues = value.minima.length ? value.minima : value.temperatures;
        return {
          date,
          temperature_max: maxValues.length ? Number(Math.max(...maxValues).toFixed(1)) : null,
          temperature_min: minValues.length ? Number(Math.min(...minValues).toFixed(1)) : null,
          precipitation_mm: value.precipitation.length
            ? Number(value.precipitation.reduce((sum, item) => sum + item, 0).toFixed(1))
            : null,
        };
      });

    return {
      status: "available",
      reason: thi === null ? "dew_point_missing_for_thi" : null,
      source_name: "MET Norway — Locationforecast 2.0",
      source_url: "https://api.met.no/weatherapi/locationforecast/2.0/documentation",
      license_url: "https://creativecommons.org/licenses/by/4.0/",
      attribution_text: "MET Norway — Locationforecast 2.0 (CC BY 4.0)",
      source_date: payload?.properties?.meta?.updated_at ?? null,
      forecast_model: "ECMWF",
      current_weather: {
        time: first.time,
        temperature_c: temperature,
        relative_humidity: humidity,
        dew_point_c: dewPoint,
        thi,
        apparent_temperature_c: finiteNumber(details.apparent_air_temperature),
        precipitation_mm: finiteNumber(first?.data?.next_1_hours?.details?.precipitation_amount),
        wind_speed_kmh:
          finiteNumber(details.wind_speed) === null
            ? null
            : Number((Number(details.wind_speed) * 3.6).toFixed(1)),
        reading_type: "forecast",
      },
      daily_forecast: dailyForecast,
    };
  } catch (error) {
    return {
      status: "unavailable",
      reason:
        error instanceof Error && error.name === "AbortError"
          ? "met_norway_timeout"
          : "met_norway_unreachable",
      source_name: "MET Norway — Locationforecast 2.0",
      source_url: "https://api.met.no/weatherapi/locationforecast/2.0/documentation",
      license_url: "https://creativecommons.org/licenses/by/4.0/",
      source_date: null,
      forecast_model: "ECMWF",
      current_weather: null,
      daily_forecast: [],
    };
  }
}

function buildForageShortlist(
  state: { pastagens_recomendadas: string } | null,
  plants: ForageRow[],
  climate: string
) {
  if (!state) {
    return {
      status: "pending_state",
      regional_reference: null,
      candidates: [],
      note: "Informe a UF da propriedade para consultar a referência regional cadastrada.",
    };
  }

  const regionalNames = state.pastagens_recomendadas
    .split(/[,+;]/)
    .map((item) => normalizeText(item))
    .filter((item) => item.length > 1);

  const candidates = plants
    .filter((plant) => {
      const name = normalizeText(plant.nome);
      return regionalNames.some((item) => name.includes(item) || item.includes(name));
    })
    .map((plant) => ({
      nome: plant.nome,
      tipo: plant.tipo,
      clima_preferencial: plant.clima_preferencial,
      caracteristicas: plant.efeitos,
      contexto_enso:
        climate === "el_nino"
          ? plant.efeito_el_nino
          : climate === "la_nina"
            ? plant.efeito_la_nina
            : null,
      indicacao_racas: plant.indicacao_racas,
      referencia: "Base interna de forrageiras da PecuariaTech",
    }));

  return {
    status: "internal_reference",
    regional_reference: state.pastagens_recomendadas,
    candidates,
    note:
      "Lista preliminar da base interna. A compatibilidade final depende de análise de solo, drenagem, fertilidade, cultivar, manejo e avaliação do responsável técnico.",
  };
}

export async function GET(request: NextRequest) {
  try {
    const access = await requireNonRtvOperationalAccess();
    if (access.allowed === false) {
      return json({ ok: false, error: access.reason }, access.status);
    }

    const planGate = await requireBenefitSSR("pastagem", request);
    if (!planGate.allowed) {
      return json({ ok: false, error: planGate.reason }, planGate.httpStatus);
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    if (!supabaseUrl || !serviceRoleKey) {
      return json({ ok: false, error: "climate_data_source_unavailable" }, 503);
    }

    const db = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    });

    const params = request.nextUrl.searchParams;
    const requestedPastureId = params.get("pastagem_id");
    const requestedUserId = params.get("user_id");
    const targetUserId =
      access.actor === "admin_master" && requestedUserId
        ? requestedUserId
        : access.userId;

    let pastureQuery = db
      .from("pastagem")
      .select("id,nome,estado,municipio,latitude,longitude,qualidade_solo,tipo_forragem")
      .eq("user_id", targetUserId);

    if (requestedPastureId) {
      pastureQuery = pastureQuery.eq("id", requestedPastureId);
    } else {
      pastureQuery = pastureQuery.order("criado_em", { ascending: true }).limit(1);
    }

    const [pastureResult, enso] = await Promise.all([
      pastureQuery.maybeSingle(),
      getEnsoContext(),
    ]);

    if (pastureResult.error) {
      console.error("[CLIMA][PASTAGEM]", pastureResult.error.code);
      return json({ ok: false, error: "pasture_source_unavailable" }, 500);
    }

    const pasture = (pastureResult.data ?? null) as PastureLocation | null;
    if (requestedPastureId && !pasture) {
      return json({ ok: false, error: "pasture_not_found" }, 404);
    }

    const state = pasture?.estado?.trim().toUpperCase() ?? null;
    const validState = state && VALID_UFS.has(state) ? state : null;
    const storedLatitude = finiteNumber(pasture?.latitude);
    const storedLongitude = finiteNumber(pasture?.longitude);
    const municipalityCenter =
      storedLatitude === null || storedLongitude === null
        ? await resolveMunicipalityCenter(pasture?.municipio ?? null, validState)
        : null;
    const latitude = storedLatitude ?? municipalityCenter?.latitude ?? null;
    const longitude = storedLongitude ?? municipalityCenter?.longitude ?? null;
    const locationPrecision =
      storedLatitude !== null && storedLongitude !== null ? "property" :
      municipalityCenter ? "municipality" : "regional";

    const [weatherResult, regionResult, plantsResult] = await Promise.all([
      getLocalForecast(latitude, longitude),
      validState
        ? db
            .from("regioes_pastagem")
            .select("pastagens_recomendadas")
            .eq("estado", validState)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      db
        .from("plantas_forrageiras")
        .select("nome,tipo,efeitos,clima_preferencial,efeito_el_nino,efeito_la_nina,indicacao_racas")
        .order("nome", { ascending: true }),
    ]);

    if (regionResult.error || plantsResult.error) {
      console.error(
        "[CLIMA][FORRAGEIRAS]",
        regionResult.error?.code ?? plantsResult.error?.code
      );
    }

    const regional = buildForageShortlist(
      regionResult.data ?? null,
      (plantsResult.data ?? []) as ForageRow[],
      enso.clima
    );
    const weather = {
      ...weatherResult,
      location_precision: locationPrecision,
      location_label:
        locationPrecision === "property"
          ? "Coordenada informada para a propriedade"
          : locationPrecision === "municipality"
            ? `Centroide territorial do município de ${municipalityCenter?.municipalityName}`
            : "Referência regional sem coordenada meteorológica",
      geocoding_source: municipalityCenter ? "IBGE — Malhas territoriais municipais" : null,
    };

    return json({
      ok: true,
      clima: enso.clima,
      enso,
      location: pasture
        ? {
            id: pasture.id,
            nome: pasture.nome,
            municipio: pasture.municipio,
            estado: validState,
            latitude,
            longitude,
            precision: locationPrecision,
            geocoding_source: municipalityCenter ? "IBGE" : null,
            qualidade_solo: pasture.qualidade_solo,
            tipo_forragem: pasture.tipo_forragem,
          }
        : null,
      weather,
      regional,
      generated_at: new Date().toISOString(),
      disclaimer:
        "ENSO é um indicador climático global, não uma previsão local de chuva. A previsão MET Norway cobre o curto prazo; a shortlist regional é uma referência interna e não substitui análise de solo ou avaliação agronômica.",
    });
  } catch (error) {
    console.error("[CLIMA][GET]", error);
    return json({ ok: false, error: "climate_request_failed" }, 500);
  }
}
