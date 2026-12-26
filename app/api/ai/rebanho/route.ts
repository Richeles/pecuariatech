import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import * as Sentry from "@sentry/nextjs";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";
import { createSSRClient } from "@/app/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RUNTIME_TIMEOUT_MS = 8_000;
const REGIONAL_RADAR_TIMEOUT_MS = 5_000;
const ANIMAL_QUERY_LIMIT = 5_000;
const RELATED_RECORD_LIMIT = 1_000;

// Ponto regional aproximado da sede PecuariaTech no Residencial Ramez Tebet.
// Usado somente como fallback meteorológico para Costa Rica/MS quando a
// propriedade ainda não possui coordenadas próprias. Não representa GPS rural.
const PECUARIATECH_CLIMATE_REFERENCE = {
  latitude: -18.5296194,
  longitude: -53.1372974,
  municipality: "COSTA RICA",
  state: "MS",
  name: "Residencial Ramez Tebet — região de referência da sede PecuariaTech (Costa Rica–MS)",
} as const;

type AnimalMetricRow = {
  id: string;
  brinco: string | null;
  lote: string | null;
  piquete_atual: string | null;
  sexo: string | null;
  data_nascimento: string | null;
  peso_atual: number | string | null;
  gmd: number | string | null;
  data_vacina: string | null;
};

type SanidadeViewRow = {
  score: number | string | null;
  vacinas_total: number | null;
  ocorrencias_total: number | null;
  ultima_atualizacao: string | null;
};

type TreatmentRow = {
  animal_id: string | null;
  tipo: string | null;
  descricao: string | null;
  data_aplicacao: string | null;
  imunogeno: string | null;
  lote_imunogeno: string | null;
  responsavel_tecnico: string | null;
  proxima_dose: string | null;
};

type SanitaryEventRow = {
  animal_id: string | null;
  tipo: string | null;
  descricao: string | null;
  data_evento: string | null;
};

type SensorRow = {
  tipo: string | null;
  valor_numero: number | string | null;
  valor_data: string | null;
  unidade: string | null;
  leitura_em: string | null;
  qualidade_dado: number | string | null;
};

type PastureRow = {
  id: string;
  nome: string;
  latitude: number | string | null;
  longitude: number | string | null;
  area: number | string | null;
  capacidade_suporte: number | string | null;
  estado: string | null;
  municipio: string | null;
};

type PaddockRow = {
  id: string;
  nome: string;
  area_ha: number | string | null;
  capacidade_ua: number | string | null;
  status: string | null;
  pastagem_id: string | null;
};

type WeatherCurrent = {
  time: string | null;
  temperature_2m: number | null;
  relative_humidity_2m: number | null;
  dew_point_temperature: number | null;
  dew_point_source: "provider" | "estimated_from_temperature_humidity" | "unavailable";
  temperature_humidity_index: number | null;
  apparent_temperature: number | null;
  precipitation: number | null;
  wind_speed_10m: number | null;
};

type WeatherDay = {
  date: string;
  temperature_max: number | null;
  temperature_min: number | null;
  precipitation_mm: number | null;
};

type RegionalHealthRadarItem = {
  title: string;
  summary: string;
  url: string;
  domain: string;
  published_at: string | null;
};

type RegionalHealthRadar = {
  status: "available" | "partial" | "unavailable";
  data_status:
    | "official_publications_found"
    | "no_publications_found_in_search"
    | "unavailable";
  source_name: string;
  source_url: string;
  information_system_url: string;
  retrieved_at: string;
  property_ufs: string[];
  property_municipalities: string[];
  items: RegionalHealthRadarItem[];
  reason: string | null;
  methodology: string;
  confirmation_note: string;
};

function finiteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function estimateDewPointC(
  temperatureC: number,
  relativeHumidity: number
): number | null {
  // Aproximação psicrométrica de Magnus. Só calcula com temperatura e
  // umidade válidas; o resultado permanece identificado como estimativa.
  if (
    !Number.isFinite(temperatureC) ||
    !Number.isFinite(relativeHumidity) ||
    temperatureC < -45 ||
    temperatureC > 60 ||
    relativeHumidity <= 0 ||
    relativeHumidity > 100
  ) {
    return null;
  }

  const a = 17.625;
  const b = 243.04;
  const denominator = b + temperatureC;
  if (denominator === 0) return null;

  const gamma =
    Math.log(relativeHumidity / 100) +
    (a * temperatureC) / denominator;
  const dewPointDenominator = a - gamma;
  if (!Number.isFinite(gamma) || dewPointDenominator === 0) return null;

  const dewPoint = (b * gamma) / dewPointDenominator;
  if (
    !Number.isFinite(dewPoint) ||
    dewPoint < -90 ||
    dewPoint > temperatureC
  ) {
    return null;
  }

  return Number(dewPoint.toFixed(1));
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return Number(
    (values.reduce((total, value) => total + value, 0) / values.length).toFixed(2)
  );
}

function isFemale(sexo: string | null): boolean {
  const value = (sexo ?? "").trim().toLowerCase();
  return value === "f" || value === "femea" || value === "fêmea" ||
    value.includes("female");
}

function includesVaccineLabel(row: TreatmentRow): boolean {
  const text = `${row.tipo ?? ""} ${row.descricao ?? ""}`.toLowerCase();
  return /vacina|vacinac|imuniza/.test(text);
}

async function fetchWithTimeout(url: URL, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), RUNTIME_TIMEOUT_MS);

  try {
    return await fetch(url, {
      ...init,
      cache: "no-store",
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }
}



const MAPA_HEALTH_DASHBOARD_URL =
  "https://mapa-indicadores.agricultura.gov.br/publico/extensions/Saude_animal/Saude_animal.html";
const MAPA_ANIMAL_HEALTH_SYSTEM_URL =
  "https://www.gov.br/agricultura/pt-br/assuntos/defesa-agropecuaria/animal/planejamento-saude-animal/sistema-de-informacao-em-saude-animal/sistema-informacao-saude-animal";

async function fetchRegionalHealthRadar(
  propertyUfs: string[],
  municipalities: string[],
  propertyRegions: Array<{ uf: string; municipality: string | null }>
): Promise<RegionalHealthRadar> {
  const retrievedAt = new Date().toISOString();
  const sourceName = "MAPA — Saúde Animal; busca de publicações em domínios oficiais";
  const base = {
    source_name: sourceName,
    source_url: MAPA_HEALTH_DASHBOARD_URL,
    information_system_url: MAPA_ANIMAL_HEALTH_SYSTEM_URL,
    retrieved_at: retrievedAt,
    property_ufs: propertyUfs,
    property_municipalities: municipalities,
    items: [] as RegionalHealthRadarItem[],
    methodology:
      "Pesquisa de publicações oficiais em domínios .gov.br, limitada às UFs e municípios cadastrados na Pastagem. O painel histórico do MAPA permanece como fonte para consulta de focos e casos.",
    confirmation_note:
      "Publicação oficial não equivale a foco confirmado na região ou na propriedade. A confirmação epidemiológica depende do Serviço Veterinário Oficial; ausência de resultados nesta busca não comprova ausência de doença.",
  };

  const apiKey = process.env.SERPER_API_KEY?.trim();
  if (!apiKey) {
    return {
      ...base,
      status: "unavailable",
      data_status: "unavailable",
      reason: "serper_api_key_missing",
    };
  }

  const ufs = Array.from(new Set(propertyUfs
    .map((uf) => uf.trim().toUpperCase())
    .filter((uf) => /^[A-Z]{2}$/.test(uf)))).sort();

  if (ufs.length === 0) {
    return {
      ...base,
      status: "unavailable",
      data_status: "unavailable",
      reason: "property_uf_missing",
    };
  }

  const normalizedRegions = Array.from(new Map(
    propertyRegions
      .map((region) => ({
        uf: String(region.uf || "").trim().toUpperCase(),
        municipality: String(region.municipality || "").trim(),
      }))
      .filter((region) => /^[A-Z]{2}$/.test(region.uf))
      .map((region) => [
        `${region.uf}|${region.municipality.toLocaleLowerCase("pt-BR")}`,
        region,
      ])
  ).values());
  const selectedRegions = normalizedRegions.slice(0, 5);
  if (selectedRegions.length === 0) {
    return {
      ...base,
      status: "unavailable",
      data_status: "unavailable",
      reason: "property_region_missing",
    };
  }

  const searches = await Promise.all(selectedRegions.map(async (region) => {
    const query = [
      "site:gov.br",
      '("saúde animal" OR "sanidade animal" OR "defesa agropecuária")',
      '(foco OR ocorrência OR vigilância OR notificação OR investigação)',
      region.uf,
      region.municipality,
      "(bovinos OR bovinocultura OR rebanho)",
    ].filter(Boolean).join(" ");

    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      REGIONAL_RADAR_TIMEOUT_MS
    );

    try {
      const response = await fetch("https://google.serper.dev/search", {
        method: "POST",
        headers: {
          "X-API-KEY": apiKey,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          q: query,
          num: 8,
          gl: "br",
          hl: "pt-br",
          tbs: "qdr:y",
        }),
        cache: "no-store",
        signal: controller.signal,
      });

      if (!response.ok) {
        return { region, ok: false, items: [] as RegionalHealthRadarItem[] };
      }

      const payload = await response.json().catch(() => null);
      const organic = Array.isArray(payload?.organic) ? payload.organic : [];
      const items: RegionalHealthRadarItem[] = [];

      for (const result of organic) {
        if (typeof result?.link !== "string" || typeof result?.title !== "string") {
          continue;
        }

        let parsedUrl: URL;
        try {
          parsedUrl = new URL(result.link);
        } catch {
          continue;
        }

        const hostname = parsedUrl.hostname.toLowerCase();
        if (
          parsedUrl.protocol !== "https:" ||
          !(hostname === "gov.br" || hostname.endsWith(".gov.br"))
        ) {
          continue;
        }

        items.push({
          title: result.title.trim().slice(0, 240),
          summary: typeof result.snippet === "string"
            ? result.snippet.trim().slice(0, 520)
            : "",
          url: parsedUrl.toString(),
          domain: hostname,
          published_at: typeof result.date === "string"
            ? result.date.slice(0, 80)
            : null,
        });
      }

      return { region, ok: true, items };
    } catch {
      return { region, ok: false, items: [] as RegionalHealthRadarItem[] };
    } finally {
      clearTimeout(timeout);
    }
  }));

  const successfulSearches = searches.filter((search) => search.ok);
  const seen = new Set<string>();
  const items = searches
    .flatMap((search) => search.items)
    .filter((item) => {
      if (seen.has(item.url)) return false;
      seen.add(item.url);
      return true;
    })
    .slice(0, 20);

  if (successfulSearches.length === 0) {
    Sentry.captureMessage(
      "NURA regional health radar could not query the official-publication search provider",
      {
        level: "warning",
        tags: { area: "nura_regional_health_radar", integration: "serper" },
        extra: { property_ufs: ufs, reason: "search_provider_unavailable" },
      }
    );

    return {
      ...base,
      status: "unavailable",
      data_status: "unavailable",
      reason: "search_provider_unavailable",
    };
  }

  const partial =
    successfulSearches.length !== searches.length ||
    normalizedRegions.length > selectedRegions.length ||
    ufs.length > 3;

  return {
    ...base,
    status: partial ? "partial" : "available",
    data_status: items.length
      ? "official_publications_found"
      : "no_publications_found_in_search",
    items,
    reason: partial ? "some_property_ufs_not_queried_or_unavailable" : null,
  };
}

async function fetchMetNorwayWeather(url: URL, userAgent: string): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), RUNTIME_TIMEOUT_MS);
  try {
    return await fetch(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": userAgent,
      },
      signal: controller.signal,
      next: { revalidate: 10_800 },
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

function runtimeUnavailable(reason: string) {
  return NextResponse.json(
    {
      ok: false,
      runtime: "REBANHO_COGNITIVE_ENGINE",
      runtime_online: false,
      runtime_status: "OFFLINE",
      analysis_status: "UNAVAILABLE",
      diagnostico: null,
      nura_preventiva: {
        status: "UNAVAILABLE",
        generated_at: new Date().toISOString(),
        alerts: [{
          id: "rebanho-runtime-unavailable",
          level: "info",
          title: "NURA Preventiva temporariamente indisponível",
          message: "O cadastro e a consulta do rebanho continuam disponíveis. A camada de análise preventiva será retomada quando o motor estiver acessível.",
          action: "Tente atualizar o painel mais tarde.",
          confidence: "partial",
          source_name: "PecuariaTech — Runtime Rebanho",
          source_url: null,
          source_date: null,
        }],
      },
      advisory: [
        "O cadastro e a consulta do rebanho continuam disponíveis.",
        "O motor cognitivo está indisponível no momento.",
      ],
      executivo: "Runtime cognitivo indisponível.",
      operacional: "Os dados operacionais do rebanho permanecem preservados.",
      tatico: "Aguardando a recuperação da comunicação com o motor Python.",
      reason,
    },
    {
      status: 200,
      headers: { "Cache-Control": "private, no-store" },
    }
  );
}

function analysisUnavailable(reason: string) {
  return NextResponse.json(
    {
      ok: true,
      runtime: "REBANHO_COGNITIVE_ENGINE",
      runtime_online: true,
      runtime_status: "ONLINE",
      analysis_status: "UNAVAILABLE",
      diagnostico: null,
      nura_preventiva: {
        status: "PARTIAL",
        generated_at: new Date().toISOString(),
        alerts: [{
          id: "rebanho-analysis-unavailable",
          level: "info",
          title: "Análise preventiva não concluída",
          message: "O serviço Python está online, mas não concluiu a análise. Nenhum diagnóstico foi inventado.",
          action: "Os dados de cadastro permanecem acessíveis pela API operacional do Rebanho.",
          confidence: "partial",
          source_name: "PecuariaTech — Runtime Rebanho",
          source_url: null,
          source_date: null,
        }],
      },
      advisory: [
        "O serviço Python está online, mas a análise do Rebanho não foi concluída.",
        "Os dados de cadastro continuam disponíveis pela integração operacional existente.",
      ],
      executivo: "Motor conectado; análise cognitiva temporariamente indisponível.",
      operacional: "Cadastro e listagem seguem na API oficial do Rebanho.",
      tatico: "Não há diagnóstico calculado nesta atualização.",
      reason,
    },
    {
      status: 200,
      headers: { "Cache-Control": "private, no-store" },
    }
  );
}

export async function GET(request: NextRequest) {
  try {
    // Mantém a política de identidade e o bloqueio RTV já usados pelo módulo.
    const authorization = await requireNonRtvOperationalAccess();

    if ("reason" in authorization) {
      return NextResponse.json(
        { ok: false, error: authorization.reason },
        {
          status: authorization.status,
          headers: { "Cache-Control": "private, no-store" },
        }
      );
    }

    const planGate = await requireBenefitSSR("rebanho", request);
    if (!planGate.allowed) {
      return NextResponse.json(
        { ok: false, error: planGate.reason },
        {
          status: planGate.httpStatus,
          headers: { "Cache-Control": "private, no-store" },
        }
      );
    }

    const authClient = await createSSRClient();
    const {
      data: { user },
      error: authError,
    } = await authClient.auth.getUser();

    if (authError || !user || user.id !== authorization.userId) {
      return NextResponse.json(
        { ok: false, error: "Sessão não corresponde à autorização operacional." },
        {
          status: 401,
          headers: { "Cache-Control": "private, no-store" },
        }
      );
    }

    // A sessão é verificada pelo eixo Z antes de qualquer leitura administrativa.
    // O Service Role permanece no servidor e cada consulta é limitada ao titular
    // ou aos IDs de animais que acabaram de ser validados para este usuário.
    // Isso permite ler tabelas com RLS ativo sem política SELECT, sem abrir policies
    // para clientes e sem expor a credencial ao navegador.
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    if (!supabaseUrl || !serviceRoleKey) {
      console.error("[AI_REBANHO][DATA] service_role_config_missing");
      return analysisUnavailable("supabase_read_credentials_missing");
    }
    const dataClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    });

    // Fonte operacional primária: mesma tabela/titular usados pela API /api/rebanho.
    const [animalsResult, sanidadeResult, pasturesResult, paddocksResult] =
      await Promise.all([
        dataClient
          .from("animais")
          .select("id,brinco,lote,piquete_atual,sexo,peso_atual,gmd,data_vacina,data_nascimento")
          .eq("user_id", user.id)
          .limit(ANIMAL_QUERY_LIMIT),
        dataClient
          .from("vw_sanidade")
          .select("score,vacinas_total,ocorrencias_total,ultima_atualizacao")
          .eq("user_id", user.id)
          .maybeSingle(),
        dataClient
          .from("pastagem")
          .select("id,nome,latitude,longitude,area,capacidade_suporte,estado,municipio")
          .eq("user_id", user.id)
          .limit(100),
        dataClient
          .from("piquetes")
          .select("id,nome,area_ha,capacidade_ua,status,pastagem_id")
          .eq("user_id", user.id)
          .limit(500),
      ]);

    if (animalsResult.error) {
      console.error("[AI_REBANHO][ANIMAIS]", animalsResult.error.code);
      return analysisUnavailable("animal_source_unavailable");
    }

    const animals = (animalsResult.data ?? []) as AnimalMetricRow[];
    const animalIds = animals
      .map((animal) => animal.id)
      .filter((id): id is string => typeof id === "string" && id.length > 0);

    // Tabelas sem user_id direto são consultadas somente pelos IDs dos animais
    // já validados na consulta autenticada acima.
    const hasAnimals = animalIds.length > 0;
    const [
      treatmentsResult,
      eventsResult,
      telemetryResult,
    ] = await Promise.all([
      hasAnimals
        ? dataClient
            .from("animal_tratamentos")
            .select("animal_id,tipo,descricao,data_aplicacao,imunogeno,lote_imunogeno,responsavel_tecnico,proxima_dose")
            .in("animal_id", animalIds)
            .order("data_aplicacao", { ascending: false })
            .limit(RELATED_RECORD_LIMIT)
        : Promise.resolve({ data: [], error: null }),
      hasAnimals
        ? dataClient
            .from("eventos_sanitarios")
            .select("animal_id,tipo,descricao,data_evento")
            .in("animal_id", animalIds)
            .order("data_evento", { ascending: false })
            .limit(RELATED_RECORD_LIMIT)
        : Promise.resolve({ data: [], error: null }),
      hasAnimals
        ? dataClient
            .from("animal_dados")
            .select("tipo,valor_numero,valor_data,unidade,leitura_em,qualidade_dado")
            .in("animal_id", animalIds)
            .in("tipo", ["temperatura", "gps"])
            .order("leitura_em", { ascending: false })
            .limit(RELATED_RECORD_LIMIT)
        : Promise.resolve({ data: [], error: null }),
    ]);

    // Consultas limitadas à amostra autenticada; falhas não equivalem a zero.
    const [movementEvidence, finishingEvidence] = await Promise.all([
      hasAnimals
        ? dataClient.from("animal_movimentacoes").select("animal_id")
            .in("animal_id", animalIds).limit(RELATED_RECORD_LIMIT)
        : Promise.resolve({ data: [], error: null }),
      hasAnimals
        ? dataClient.from("engorda_animais").select("animal_id")
            .eq("user_id", user.id).in("animal_id", animalIds).limit(RELATED_RECORD_LIMIT)
        : Promise.resolve({ data: [], error: null }),
    ]);
    const summarizeEvidence = (result: {
      data: { animal_id: string | null }[] | null;
      error: unknown;
    }) => ({
      status: result.error ? "source_unavailable" : "sampled",
      registros_na_amostra: result.error ? null : (result.data ?? []).length,
      animais_com_evidencia: result.error ? null : new Set(
        (result.data ?? []).map(row => row.animal_id).filter(Boolean)
      ).size,
      limite: RELATED_RECORD_LIMIT,
    });

    // Evidências internas: não equivalem a registro ou certificação oficial.
    const tags = new Map<string, number>();
    for (const animal of animals) {
      const tag = animal.brinco?.trim();
      if (tag) tags.set(tag, (tags.get(tag) ?? 0) + 1);
    }
    const rastreabilidade = {
      por_animal: animals.map(a => ({
        animal_id:a.id,
        identificacao: !a.brinco?.trim() ? "pendente" : (tags.get(a.brinco.trim()) ?? 0) > 1 ? "inconsistente" : "registrado",
        nascimento: !a.data_nascimento ? "pendente" : !(Date.parse(a.data_nascimento) <= Date.now()) ? "inconsistente" : "registrado",
        movimentacao_na_amostra: movementEvidence.error ? null : (movementEvidence.data ?? []).some(m => m.animal_id === a.id),
        engorda_na_amostra: finishingEvidence.error ? null : (finishingEvidence.data ?? []).some(m => m.animal_id === a.id),
        validacao_oficial:"nao_verificada"
      })),
      scope: "authenticated_owner_sample",
      coverage: "partial_or_sampled",
      animais_consultados: animals.length,
      identificacao_registrada: animals.filter(a => Boolean(a.brinco?.trim())).length,
      identificacao_pendente: animals.filter(a => !a.brinco?.trim()).length,
      identificacao_duplicada_na_amostra: animals.filter(a => (tags.get(a.brinco?.trim() ?? "") ?? 0) > 1).length,
      nascimento_registrado: animals.filter(a => Boolean(a.data_nascimento)).length,
      nascimento_pendente: animals.filter(a => !a.data_nascimento).length,
      movimentacoes: summarizeEvidence(movementEvidence),
      engorda: summarizeEvidence(finishingEvidence),
      tratamentos: summarizeEvidence(treatmentsResult),
      eventos_sanitarios: summarizeEvidence(eventsResult),
      validacao_oficial: "nao_verificada",
      embrapa_trace: { status: "not_connected", official_validation: false },
      sisbov: { status: "not_verified" },
      pnib: { status: "not_verified" },
      notice: "Cadastro interno não comprova certificação oficial. A ausência de registros não comprova irregularidade.",
    };

    const currentWeights = animals
      .map((animal) => finiteNumber(animal.peso_atual))
      .filter((value): value is number => value !== null && value > 0);

    // O campo GMD existe, mas a origem/unidade/intervalo atuais ainda não foram
    // validados. Não converter esses valores em kg/dia por suposição.
    const gmdRecords = animals.filter(
      (animal) => finiteNumber(animal.gmd) !== null
    ).length;

    const females = animals.filter((animal) => isFemale(animal.sexo));
    const femalesWithGenericVaccineDate = females.filter(
      (animal) => Boolean(animal.data_vacina)
    ).length;
    const femalesWithBirthDate = females.filter(
      (animal) => Boolean(animal.data_nascimento)
    ).length;
    const animalsWithGenericVaccineDate = animals.filter(
      (animal) => Boolean(animal.data_vacina)
    ).length;

    const treatments = (treatmentsResult.data ?? []) as TreatmentRow[];
    const sanitaryEvents = (eventsResult.data ?? []) as SanitaryEventRow[];
    const telemetry = (telemetryResult.data ?? []) as SensorRow[];
    const pastures = (pasturesResult.data ?? []) as PastureRow[];
    const paddocks = (paddocksResult.data ?? []) as PaddockRow[];
    const propertyUfs = Array.from(new Set(
      pastures
        .map((pasture) => (pasture.estado ?? "").trim().toUpperCase())
        .filter((uf) => /^[A-Z]{2}$/.test(uf))
    )).sort();
    const propertyMunicipalities = Array.from(new Set(
      pastures
        .map((pasture) => (pasture.municipio ?? "").trim())
        .filter((municipio) => municipio.length > 0)
    )).sort((left, right) => left.localeCompare(right, "pt-BR"));
    const propertyLocationStatus = pasturesResult.error
      ? "source_unavailable"
      : propertyUfs.length === 1
        ? "single_uf"
        : propertyUfs.length > 1
          ? "multiple_ufs"
          : "uf_missing";

    const vaccineTreatmentRecords = treatments.filter(includesVaccineLabel);
    const vaccineRecordsWithImmunogen = vaccineTreatmentRecords.filter(
      (record) => Boolean(record.imunogeno?.trim())
    );
    const femaleAnimalIds = new Set(females.map((animal) => animal.id));
    const brucellosisVaccineRecords = vaccineTreatmentRecords
      .filter((record) =>
        femaleAnimalIds.has(record.animal_id ?? "") &&
        /\b(?:b19|rb51)\b|brucelose/i.test(record.imunogeno ?? "")
      )
      .map((record) => ({
        animal_id: record.animal_id,
        imunogeno: record.imunogeno,
        data_aplicacao: record.data_aplicacao,
        lote_imunogeno: record.lote_imunogeno,
        responsavel_tecnico: record.responsavel_tecnico,
      }));
    const animalsById = new Map(animals.map((animal) => [animal.id, animal]));
    const paddocksByName = new Map(
      paddocks
        .filter((paddock) => Boolean(paddock.nome?.trim()))
        .map((paddock) => [paddock.nome.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), paddock])
    );
    const animalReference = (animalId: string | null) => {
      const animal = animalId ? animalsById.get(animalId) : undefined;
      return animal
        ? { animal_id: animal.id, brinco: animal.brinco, lote: animal.lote }
        : { animal_id: animalId, brinco: null, lote: null };
    };
    const vaccinationRecords = vaccineTreatmentRecords.slice(0, 40).map((record) => ({
      ...animalReference(record.animal_id),
      tipo: record.tipo,
      descricao: record.descricao,
      data_aplicacao: record.data_aplicacao,
      imunogeno: record.imunogeno,
      lote_imunogeno: record.lote_imunogeno,
      responsavel_tecnico: record.responsavel_tecnico,
      proxima_dose: record.proxima_dose,
    }));
    const genericVaccinationDates = animals
      .filter((animal) => Boolean(animal.data_vacina))
      .slice(0, 20)
      .map((animal) => ({
        animal_id: animal.id,
        brinco: animal.brinco,
        lote: animal.lote,
        data_vacina: animal.data_vacina,
        data_nascimento: animal.data_nascimento,
        imunogeno_identificado: vaccineRecordsWithImmunogen.some(
          (record) => record.animal_id === animal.id
        ),
      }));
    const treatmentDetails = treatments.slice(0, 40).map((record) => ({
      ...animalReference(record.animal_id),
      tipo: record.tipo,
      descricao: record.descricao,
      data_aplicacao: record.data_aplicacao,
      imunogeno: record.imunogeno,
      lote_imunogeno: record.lote_imunogeno,
      responsavel_tecnico: record.responsavel_tecnico,
      proxima_dose: record.proxima_dose,
    }));
    const sanitaryEventDetails = sanitaryEvents.slice(0, 20).map((record) => ({
      ...animalReference(record.animal_id),
      tipo: record.tipo,
      descricao: record.descricao,
      data_evento: record.data_evento,
    }));
    const managementAnimals = animals
      .filter((animal) => Boolean(animal.piquete_atual?.trim()))
      .slice(0, 30)
      .map((animal) => {
        const label = animal.piquete_atual?.trim() ?? "";
        const normalized = label.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
        const matchingPaddock = paddocksByName.get(normalized);
        return {
          animal_id: animal.id,
          brinco: animal.brinco,
          lote: animal.lote,
          piquete_informado: label,
          nome_correspondente_no_cadastro: matchingPaddock?.nome ?? null,
          correspondencia_exata_por_nome: Boolean(matchingPaddock),
          area_ha: matchingPaddock?.area_ha ?? null,
          capacidade_ua: matchingPaddock?.capacidade_ua ?? null,
        };
      });
    const animalsWithoutPaddockLabel = animals
      .filter((animal) => !animal.piquete_atual?.trim())
      .slice(0, 30)
      .map((animal) => ({
        animal_id: animal.id,
        brinco: animal.brinco,
        lote: animal.lote,
      }));
    const temperatureSensorRecords = telemetry.filter(
      (record) =>
        (record.tipo ?? "").toLowerCase() === "temperatura" &&
        finiteNumber(record.valor_numero) !== null
    );

    const sanidade = (sanidadeResult.data ?? null) as SanidadeViewRow | null;
    const rawSanidadeScore = sanidadeResult.error
      ? null
      : finiteNumber(sanidade?.score);
    const sanidadeScore =
      rawSanidadeScore !== null && rawSanidadeScore >= 0 && rawSanidadeScore <= 100
        ? rawSanidadeScore
        : null;

    if (sanidadeResult.error) {
      console.error("[AI_REBANHO][SANIDADE_VIEW]", sanidadeResult.error.code);
    }

    // Coordenadas próprias da Pastagem sempre têm prioridade.
    const pasturesWithCoordinates = pastures.filter((pasture) => {
      const latitude = finiteNumber(pasture.latitude);
      const longitude = finiteNumber(pasture.longitude);
      return (
        latitude !== null &&
        longitude !== null &&
        latitude >= -90 &&
        latitude <= 90 &&
        longitude >= -180 &&
        longitude <= 180
      );
    });

    // Quando o produtor informou somente município/UF, usa-se um ponto
    // regional explicitamente aproximado. O fallback da sede PecuariaTech
    // é restrito a Costa Rica/MS e nunca é aplicado a outros municípios.
    const hasCostaRicaMsPasture = pastures.some((pasture) =>
      (pasture.estado ?? "").trim().toUpperCase() === PECUARIATECH_CLIMATE_REFERENCE.state &&
      (pasture.municipio ?? "").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase() ===
        PECUARIATECH_CLIMATE_REFERENCE.municipality
    );
    const approximateClimateReference =
      pasturesWithCoordinates.length === 0 && hasCostaRicaMsPasture
        ? {
            nome: PECUARIATECH_CLIMATE_REFERENCE.name,
            latitude: PECUARIATECH_CLIMATE_REFERENCE.latitude,
            longitude: PECUARIATECH_CLIMATE_REFERENCE.longitude,
          }
        : null;
    const weatherLocation =
      pasturesWithCoordinates[0] ?? approximateClimateReference;
    const climateLocationPrecision = pasturesWithCoordinates.length
      ? "property_coordinates" as const
      : approximateClimateReference
        ? "approximate_region" as const
        : null;
    const climateLocationBasis = pasturesWithCoordinates.length
      ? "pasture_coordinates" as const
      : approximateClimateReference
        ? "pecuariatech_headquarters_reference" as const
        : null;

    const areaRecords = pastures.filter((pasture) => {
      const area = finiteNumber(pasture.area);
      return area !== null && area > 0;
    });
    const capacityRecords = pastures.filter((pasture) => {
      const capacity = finiteNumber(pasture.capacidade_suporte);
      return capacity !== null && capacity > 0;
    });
    const paddockCapacityRecords = paddocks.filter((paddock) => {
      const capacity = finiteNumber(paddock.capacidade_ua);
      return capacity !== null && capacity > 0;
    });

    const treatmentSourceAvailable = !treatmentsResult.error;
    const eventsSourceAvailable = !eventsResult.error;
    const telemetrySourceAvailable = !telemetryResult.error;
    const pastureSourceAvailable = !pasturesResult.error;
    const paddockSourceAvailable = !paddocksResult.error;

    const propertyRegions = pastures.map((pasture) => ({
      uf: (pasture.estado ?? "").trim().toUpperCase(),
      municipality: (pasture.municipio ?? "").trim() || null,
    }));
    const regionalHealthRadarPromise = fetchRegionalHealthRadar(
      propertyUfs,
      propertyMunicipalities,
      propertyRegions
    );

    const preventiveContext = {
      generated_at: new Date().toISOString(),
      regional_health_radar: null as RegionalHealthRadar | null,
      property_location: {
        source_available: !pasturesResult.error,
        source_table: "public.pastagem",
        ufs: propertyUfs,
        primary_uf: propertyUfs.length === 1 ? propertyUfs[0] : null,
        municipalities: propertyMunicipalities,
        status: propertyLocationStatus,
        brucellosis_risk_class: null,
        brucellosis_risk_class_source: null,
      },
      herd: {
        female_animals_records: females.map((animal) => ({
          animal_id: animal.id,
          brinco: animal.brinco,
          lote: animal.lote,
          data_nascimento: animal.data_nascimento,
        })),
        brucellosis_vaccine_records: brucellosisVaccineRecords,
        total_animals: animals.length,
        female_animals: females.length,
        female_animals_with_generic_vaccine_date: femalesWithGenericVaccineDate,
        animals_with_generic_vaccine_date: animalsWithGenericVaccineDate,
        female_animals_with_birth_date: femalesWithBirthDate,
        female_animals_with_identified_vaccine_record: new Set(
          vaccineRecordsWithImmunogen
            .map((record) => record.animal_id)
            .filter((animalId): animalId is string => Boolean(animalId) && females.some((animal) => animal.id === animalId))
        ).size,
        brucellosis_vaccine_records_count: brucellosisVaccineRecords.length,
        birth_date_field_available: true,
        vaccine_type_field_available: true,
        gmd_records_without_validated_unit: gmdRecords,
      },
      sanitary_history: {
        treatment_source_available: treatmentSourceAvailable,
        treatment_records: treatmentSourceAvailable ? treatments.length : null,
        vaccine_treatment_records: treatmentSourceAvailable
          ? vaccineTreatmentRecords.length
          : null,
        vaccine_records_with_immunogen: treatmentSourceAvailable
          ? vaccineRecordsWithImmunogen.length
          : null,
        last_treatment_date: treatmentSourceAvailable
          ? treatments[0]?.data_aplicacao ?? null
          : null,
        event_source_available: eventsSourceAvailable,
        sanitary_event_records: eventsSourceAvailable
          ? sanitaryEvents.length
          : null,
        last_sanitary_event_date: eventsSourceAvailable
          ? sanitaryEvents[0]?.data_evento ?? null
          : null,
        aggregate_sanidade_score: sanidadeScore,
        aggregate_sanidade_updated_at: sanidade?.ultima_atualizacao ?? null,
      },
      telemetry: {
        source_available: telemetrySourceAvailable,
        temperature_readings: telemetrySourceAvailable
          ? temperatureSensorRecords.length
          : null,
        latest_temperature_reading_at: telemetrySourceAvailable
          ? temperatureSensorRecords[0]?.leitura_em ?? null
          : null,
        temperature_units: telemetrySourceAvailable
          ? Array.from(
              new Set(
                temperatureSensorRecords
                  .map((record) => record.unidade)
                  .filter((value): value is string => Boolean(value))
              )
            )
          : [],
        note: "Leitura do sensor não é tratada automaticamente como temperatura ambiente ou diagnóstico clínico.",
      },
      pasture: {
        source_available: pastureSourceAvailable,
        pastures: pastureSourceAvailable ? pastures.length : null,
        pastures_with_coordinates: pastureSourceAvailable
          ? pasturesWithCoordinates.length
          : null,
        pastures_with_area: pastureSourceAvailable ? areaRecords.length : null,
        pastures_with_capacity: pastureSourceAvailable
          ? capacityRecords.length
          : null,
        paddock_source_available: paddockSourceAvailable,
        paddocks: paddockSourceAvailable ? paddocks.length : null,
        paddocks_with_capacity: paddockSourceAvailable
          ? paddockCapacityRecords.length
          : null,
        animal_to_paddock_link_verified: false,
      },
      climate: {
        provider_configured: false,
        data_available: false,
        reason: (weatherLocation
          ? "weather_contact_identity_not_configured"
          : "pasture_coordinates_missing") as string | null,
        source_name: null as string | null,
        source_url: null as string | null,
        source_date: null as string | null,
        license_url: null as string | null,
        attribution_text: null as string | null,
        forecast_model: null as string | null,
        current_weather: null as WeatherCurrent | null,
        daily_forecast: [] as WeatherDay[],
        readings: [] as Array<{
          pasture_name: string;
          temperature_c: number;
          dew_point_c: number;
          dew_point_source: "provider" | "estimated_from_temperature_humidity";
          thi: number;
          reading_type: "forecast";
          forecast_time: string;
        }>,
        location_name: null as string | null,
        location_precision: climateLocationPrecision,
        location_basis: climateLocationBasis,
      },
    };

    // MET Norway Locationforecast 2.0: previsão global, inclusive uso comercial
    // sob CC BY 4.0. O User-Agent deve identificar a aplicação e fornecer
    // uma URL pública com dados de contato, conforme os termos do provedor.
    // Cache de 3h e coordenadas truncadas em 4 casas decimais são requisitos
    // operacionais para reduzir consultas idênticas e respeitar os termos.
    const weatherUserAgent =
      process.env.METNORWAY_USER_AGENT?.trim() ||
      "PecuariaTech/1.0 https://github.com/Richeles/pecuariatech/issues";
    const contactAt = weatherUserAgent?.indexOf("@") ?? -1;
    const contactDomain = contactAt > 0
      ? weatherUserAgent?.slice(contactAt + 1) ?? ""
      : "";
    const weatherUserAgentHasContact = Boolean(
      weatherUserAgent &&
      (
        weatherUserAgent.includes("https://") ||
        weatherUserAgent.includes("http://") ||
        (contactDomain.includes(".") && !contactDomain.includes(" "))
      )
    );
    if (weatherLocation && weatherUserAgent && weatherUserAgentHasContact) {
      const latitude = Number(Number(weatherLocation.latitude).toFixed(4));
      const longitude = Number(Number(weatherLocation.longitude).toFixed(4));
      const validCoordinates =
        Number.isFinite(latitude) &&
        Number.isFinite(longitude) &&
        latitude >= -90 &&
        latitude <= 90 &&
        longitude >= -180 &&
        longitude <= 180;

      if (!validCoordinates) {
        preventiveContext.climate.reason = "pasture_coordinates_invalid";
      } else {
        preventiveContext.climate.provider_configured = true;
        preventiveContext.climate.source_name = "MET Norway — Locationforecast 2.0";
        preventiveContext.climate.source_url =
          "https://api.met.no/weatherapi/locationforecast/2.0/documentation";
        preventiveContext.climate.license_url = "https://creativecommons.org/licenses/by/4.0/";
        preventiveContext.climate.attribution_text =
          "MET Norway — Locationforecast 2.0, dados sob licença CC BY 4.0";
        preventiveContext.climate.forecast_model = "ECMWF — previsão global";
        preventiveContext.climate.location_name = weatherLocation.nome;
        preventiveContext.climate.location_precision = climateLocationPrecision;
        preventiveContext.climate.location_basis = climateLocationBasis;
        preventiveContext.climate.reason = "weather_provider_pending_response";

        try {
          const weatherUrl = new URL(
            "https://api.met.no/weatherapi/locationforecast/2.0/compact"
          );
          weatherUrl.searchParams.set("lat", latitude.toFixed(4));
          weatherUrl.searchParams.set("lon", longitude.toFixed(4));

          const weatherResponse = await fetchMetNorwayWeather(
            weatherUrl,
            weatherUserAgent
          );
          const weatherPayload = await weatherResponse.json().catch(() => null);
          const series = Array.isArray(weatherPayload?.properties?.timeseries)
            ? weatherPayload.properties.timeseries
            : [];
          const first = series[0];
          const firstDetails = first?.data?.instant?.details;
          const temperature = finiteNumber(firstDetails?.air_temperature);
          const humidity = finiteNumber(firstDetails?.relative_humidity);
          const providerDewPoint = finiteNumber(firstDetails?.dew_point_temperature);
          const validProviderDewPoint =
            temperature !== null &&
            providerDewPoint !== null &&
            providerDewPoint >= -90 &&
            providerDewPoint <= temperature &&
            temperature <= 70;
          const estimatedDewPoint =
            !validProviderDewPoint && temperature !== null && humidity !== null
              ? estimateDewPointC(temperature, humidity)
              : null;
          const dewPoint = validProviderDewPoint
            ? providerDewPoint
            : estimatedDewPoint;
          const dewPointSource: WeatherCurrent["dew_point_source"] =
            validProviderDewPoint
              ? "provider"
              : dewPoint !== null
                ? "estimated_from_temperature_humidity"
                : "unavailable";
          const windMps = finiteNumber(firstDetails?.wind_speed);
          const sourceDate =
            typeof weatherPayload?.properties?.meta?.updated_at === "string"
              ? weatherPayload.properties.meta.updated_at
              : null;
          const validDewPoint =
            temperature !== null &&
            dewPoint !== null &&
            dewPoint >= -90 &&
            dewPoint <= temperature &&
            temperature <= 70;
          const thermalIndex =
            validDewPoint && temperature !== null && dewPoint !== null
              ? Number((temperature + 0.36 * dewPoint + 41.5).toFixed(1))
              : null;

          if (
            weatherResponse.ok &&
            typeof first?.time === "string" &&
            temperature !== null &&
            humidity !== null &&
            humidity >= 0 &&
            humidity <= 100
          ) {
            const nextHour = first?.data?.next_1_hours;
            const nextSixHours = first?.data?.next_6_hours;
            preventiveContext.climate.data_available = true;
            preventiveContext.climate.source_date = sourceDate;
            preventiveContext.climate.reason = thermalIndex === null
              ? "weather_dew_point_unavailable_for_thi"
              : dewPointSource === "estimated_from_temperature_humidity"
                ? "weather_dew_point_estimated_from_temperature_humidity"
                : null;
            preventiveContext.climate.current_weather = {
              time: first.time,
              temperature_2m: temperature,
              relative_humidity_2m: humidity,
              dew_point_temperature: dewPoint,
              dew_point_source: dewPointSource,
              temperature_humidity_index: thermalIndex,
              apparent_temperature: finiteNumber(
                firstDetails?.apparent_air_temperature
              ),
              precipitation: finiteNumber(
                nextHour?.details?.precipitation_amount
              ),
              wind_speed_10m:
                windMps === null ? null : Number((windMps * 3.6).toFixed(1)),
            };

            // A engine NURA Preventiva já consome climate.readings.
            // O contrato da rota passa a alimentar a engine sem criar API paralela.
            // THI = temperatura do ar + 0,36 × ponto de orvalho + 41,5 (Embrapa, Doc. 187).
            // É uma previsão ambiental da coordenada-base, não medição no animal.
            if (
              thermalIndex !== null &&
              dewPoint !== null &&
              dewPointSource !== "unavailable"
            ) {
              preventiveContext.climate.readings = [{
                pasture_name: weatherLocation.nome,
                temperature_c: temperature,
                dew_point_c: dewPoint,
                dew_point_source: dewPointSource,
                thi: thermalIndex,
                reading_type: "forecast",
                forecast_time: first.time,
              }];
            }

            const byDate = new Map<
              string,
              {
                temperatures: number[];
                rollingMax: number[];
                rollingMin: number[];
                precipitation: number[];
              }
            >();

            for (const point of series) {
              if (typeof point?.time !== "string") continue;
              const date = point.time.slice(0, 10);
              const details = point?.data?.instant?.details ?? {};
              const period6 = point?.data?.next_6_hours?.details ?? {};
              const period1 = point?.data?.next_1_hours?.details ?? {};
              const day = byDate.get(date) ?? {
                temperatures: [],
                rollingMax: [],
                rollingMin: [],
                precipitation: [],
              };

              const pointTemperature = finiteNumber(details.air_temperature);
              const rollingMax = finiteNumber(period6.air_temperature_max);
              const rollingMin = finiteNumber(period6.air_temperature_min);
              const precipitation = finiteNumber(period1.precipitation_amount);

              if (pointTemperature !== null) day.temperatures.push(pointTemperature);
              if (rollingMax !== null) day.rollingMax.push(rollingMax);
              if (rollingMin !== null) day.rollingMin.push(rollingMin);
              // Somar somente janelas explícitas de 1h evita somar previsões
              // móveis de 6h que se sobrepõem.
              if (precipitation !== null) day.precipitation.push(precipitation);
              byDate.set(date, day);
            }

            preventiveContext.climate.daily_forecast = Array.from(byDate.entries())
              .slice(0, 3)
              .map(([date, values]) => {
                const maxima = values.rollingMax.length
                  ? values.rollingMax
                  : values.temperatures;
                const minima = values.rollingMin.length
                  ? values.rollingMin
                  : values.temperatures;
                return {
                  date,
                  temperature_max: maxima.length ? Math.max(...maxima) : null,
                  temperature_min: minima.length ? Math.min(...minima) : null,
                  precipitation_mm: values.precipitation.length
                    ? Number(values.precipitation.reduce((sum, value) => sum + value, 0).toFixed(1))
                    : null,
                };
              });
          } else {
            preventiveContext.climate.reason = weatherResponse.ok
              ? "weather_payload_incomplete"
              : `weather_provider_http_${weatherResponse.status}`;
            console.error(
              "[AI_REBANHO][CLIMATE] Resposta meteorológica indisponível:",
              weatherResponse.status
            );
          }
        } catch (error) {
          preventiveContext.climate.reason =
            error instanceof Error && error.name === "AbortError"
              ? "weather_provider_timeout"
              : "weather_provider_unreachable";
          console.error("[AI_REBANHO][CLIMATE]", preventiveContext.climate.reason);
        }
      }
    }

    preventiveContext.regional_health_radar = await regionalHealthRadarPromise;

    // Peso usa somente medições atuais positivas. As outras métricas permanecem
    // ausentes quando não há fonte e unidade válidas.
    const payload = {
      peso: average(currentWeights),
      ganho: null,
      pressao: null,
      temperatura: null,
      sanidade: sanidadeScore,
      contexto_preventivo: preventiveContext,
    };

    const configuredBaseUrl = process.env.PYTHON_API_URL?.trim();
    const motorPiInternalToken = process.env.MOTOR_PI_INTERNAL_TOKEN?.trim();

    if (!configuredBaseUrl) {
      return runtimeUnavailable("python_api_url_missing");
    }

    if (!motorPiInternalToken) {
      return runtimeUnavailable("motor_pi_internal_token_missing");
    }

    let baseUrl: URL;
    try {
      baseUrl = new URL(configuredBaseUrl);
      if (
        baseUrl.pathname !== "/" ||
        baseUrl.search ||
        baseUrl.hash ||
        (process.env.NODE_ENV === "production" && baseUrl.protocol !== "https:")
      ) {
        return runtimeUnavailable("python_api_url_invalid");
      }
    } catch {
      return runtimeUnavailable("python_api_url_invalid");
    }

    // Health check e análise usam o mesmo serviço Python já configurado no Render.
    let healthResponse: Response;
    try {
      healthResponse = await fetchWithTimeout(new URL("/health", baseUrl), {
        method: "GET",
        headers: { Accept: "application/json" },
      });
    } catch (error) {
      const reason =
        error instanceof Error && error.name === "AbortError"
          ? "python_health_timeout"
          : "python_health_unreachable";
      console.error("[AI_REBANHO][HEALTH]", reason);
      return runtimeUnavailable(reason);
    }

    const health = await healthResponse.json().catch(() => null);
    const healthy =
      healthResponse.ok &&
      health?.status === "healthy" &&
      health?.runtime === "online";

    if (!healthy) {
      console.error("[AI_REBANHO][HEALTH] Serviço não confirmou disponibilidade:", healthResponse.status);
      return runtimeUnavailable("python_health_not_ready");
    }

    let analysisResponse: Response;
    try {
      analysisResponse = await fetchWithTimeout(
        new URL("/rebanho/analisar", baseUrl),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            "X-PI-Internal-Token": motorPiInternalToken,
          },
          body: JSON.stringify(payload),
        }
      );
    } catch (error) {
      const reason =
        error instanceof Error && error.name === "AbortError"
          ? "rebanho_analysis_timeout"
          : "rebanho_analysis_unreachable";
      console.error("[AI_REBANHO][ANALYSIS]", reason);
      return analysisUnavailable(reason);
    }

    if (!analysisResponse.ok) {
      console.error("[AI_REBANHO][ANALYSIS] HTTP:", analysisResponse.status);
      return analysisUnavailable("rebanho_analysis_http_error");
    }

    const engineResponse = await analysisResponse.json().catch(() => null);
    const diagnostic = engineResponse?.diagnostico;

    if (
      !engineResponse ||
      engineResponse.runtime !== "REBANHO_COGNITIVE_ENGINE" ||
      !diagnostic ||
      typeof diagnostic !== "object"
    ) {
      console.error("[AI_REBANHO][ANALYSIS] Contrato inválido do Motor Rebanho.");
      return analysisUnavailable("rebanho_analysis_contract_invalid");
    }

    return NextResponse.json(
      {
        ok: true,
        runtime: engineResponse.runtime,
        runtime_online: true,
        runtime_status: "ONLINE",
        analysis_status: diagnostic.diagnostico_completo ? "COMPLETE" : "PARTIAL",
        diagnostico: diagnostic,
        nura_preventiva: diagnostic.nura_preventiva
          ? {
              ...diagnostic.nura_preventiva,
              records: {
                ...(diagnostic.nura_preventiva.records ?? {}),
                animals: animals.slice(0, 100).map((animal) => ({
                  animal_id: animal.id,
                  brinco: animal.brinco,
                  lote: animal.lote,
                  sexo: animal.sexo,
                  data_nascimento: animal.data_nascimento,
                })),
                vaccinations: vaccinationRecords,
                generic_vaccination_dates: genericVaccinationDates,
                treatments: treatmentDetails,
                sanitary_events: sanitaryEventDetails,
                management: {
                  animals_with_paddock_label: managementAnimals,
                  animals_without_paddock_label: animalsWithoutPaddockLabel,
                  animals_with_paddock_label_total: animals.filter((animal) => Boolean(animal.piquete_atual?.trim())).length,
                  animals_without_paddock_label_total: animals.filter((animal) => !animal.piquete_atual?.trim()).length,
                  animals_with_exact_paddock_name_match: managementAnimals.filter((item) => item.correspondencia_exata_por_nome).length,
                  animals_without_exact_paddock_name_match: managementAnimals.filter((item) => !item.correspondencia_exata_por_nome).length,
                  paddocks: paddocks.slice(0, 30).map((paddock) => ({
                    id: paddock.id,
                    nome: paddock.nome,
                    area_ha: paddock.area_ha,
                    capacidade_ua: paddock.capacidade_ua,
                    status: paddock.status,
                  })),
                  relationship_note: "A correspondência por nome é apenas uma conferência textual; não substitui vínculo relacional animal-piquete validado.",
                },
                regional_health_radar:
                  diagnostic.nura_preventiva?.records?.regional_health_radar ??
                  preventiveContext.regional_health_radar,
                climate: {
                  provider_configured: preventiveContext.climate.provider_configured,
                  data_available: preventiveContext.climate.data_available,
                  source_name: preventiveContext.climate.source_name,
                  source_url: preventiveContext.climate.source_url,
                  source_date: preventiveContext.climate.source_date,
                  license_url: preventiveContext.climate.license_url,
                  attribution_text: preventiveContext.climate.attribution_text,
                  forecast_model: preventiveContext.climate.forecast_model,
                  reason: preventiveContext.climate.reason,
                  location_name: preventiveContext.climate.location_name,
                  location_precision: preventiveContext.climate.location_precision,
                  location_basis: preventiveContext.climate.location_basis,
                  reference_location: approximateClimateReference
                    ? {
                        nome: approximateClimateReference.nome,
                        latitude: Number(approximateClimateReference.latitude.toFixed(4)),
                        longitude: Number(approximateClimateReference.longitude.toFixed(4)),
                      }
                    : null,
                  current_weather: preventiveContext.climate.current_weather,
                  daily_forecast: preventiveContext.climate.daily_forecast,
                  locations: pasturesWithCoordinates.slice(0, 20).map((pasture) => ({
                    nome: pasture.nome,
                    latitude: Number(Number(pasture.latitude).toFixed(4)),
                    longitude: Number(Number(pasture.longitude).toFixed(4)),
                  })),
                },
              },
            }
          : null,
        advisory: Array.isArray(engineResponse.advisory)
          ? engineResponse.advisory
          : Array.isArray(diagnostic.advisory)
            ? diagnostic.advisory
            : [],
        executivo: diagnostic.executivo ?? "Análise cognitiva do Rebanho concluída.",
        operacional: diagnostic.operacional ?? "Resumo operacional obtido da fonte autenticada.",
        tatico: diagnostic.tatico ?? "Consulte as métricas pendentes antes de decidir.",
        decisao_recomendada: diagnostic.decisao_recomendada ?? null,
        resumo_operacional: {
          animais: animals.length,
          com_peso_atual: currentWeights.length,
          peso_medio_atual_kg: payload.peso,
          gmd_records_without_validated_unit: gmdRecords,
        },
        rastreabilidade,
        contexto_evidencias: diagnostic.contexto_evidencias ?? null,
      },
      {
        status: 200,
        headers: { "Cache-Control": "private, no-store" },
      }
    );
  } catch (error) {
    console.error("[AI_REBANHO][API]", error);
    return runtimeUnavailable("runtime_status_unavailable");
  }
}
