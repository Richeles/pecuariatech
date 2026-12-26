import { recordedFeedCost } from "../_lib/engordaEvidence";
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


type EngordaAssociationEvidence = {
  id: string;
  engorda_id: string;
  animal_id: string;
  data_entrada: string;
  data_saida: string | null;
  peso_entrada_kg: number | string | null;
  peso_saida_kg: number | string | null;
};

function numericOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function dateOnlyUtc(value: string | null | undefined): number | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const timestamp = Date.UTC(year, month - 1, day);
  return new Date(timestamp).toISOString().slice(0, 10) === value
    ? timestamp
    : null;
}

function gmdFromAssociation(association: EngordaAssociationEvidence): number | null {
  const entryWeight = numericOrNull(association.peso_entrada_kg);
  const exitWeight = numericOrNull(association.peso_saida_kg);
  const entryDate = dateOnlyUtc(association.data_entrada);
  const exitDate = dateOnlyUtc(association.data_saida);

  if (
    entryWeight === null || exitWeight === null ||
    entryWeight <= 0 || exitWeight <= 0 ||
    entryDate === null || exitDate === null
  ) return null;

  const elapsedDays = (exitDate - entryDate) / 86_400_000;
  if (!Number.isInteger(elapsedDays) || elapsedDays <= 0) return null;

  // Uses only explicit entry/exit weights and their recorded dates.
  // Negative gain is preserved; no interpolation or fallback is applied.
  return (exitWeight - entryWeight) / elapsedDays;
}

function parseEuropeanDate(value: unknown): number {
  if (typeof value !== "string") return 0;
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!match) return 0;
  const [, day, month, year] = match;
  return Date.UTC(Number(year), Number(month) - 1, Number(day));
}

function formatEuropeanDate(value: Date): string {
  const day = String(value.getUTCDate()).padStart(2, "0");
  const month = String(value.getUTCMonth() + 1).padStart(2, "0");
  return `${day}/${month}/${value.getUTCFullYear()}`;
}

async function fetchMarketJson(
  endpoint: string,
  params: Record<string, string>
): Promise<{ ok: true; rows: Record<string, unknown>[] } | { ok: false }> {
  const url = new URL(endpoint);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5_500);

  try {
    const response = await fetch(url.toString(), {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
      next: { revalidate: 21_600 },
    });
    if (!response.ok) return { ok: false };
    const payload: unknown = await response.json();
    if (!Array.isArray(payload)) return { ok: false };
    return {
      ok: true,
      rows: payload.filter(
        (item): item is Record<string, unknown> =>
          typeof item === "object" && item !== null && !Array.isArray(item)
      ),
    };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(timeout);
  }
}

async function getEngordaMarketReference() {
  const now = new Date();
  const beginDate = formatEuropeanDate(new Date(now.getTime() - 42 * 86_400_000));
  const endDate = formatEuropeanDate(now);
  const countries = "PT,ES,FR,DE";

  const [cerealsResult, beefResult] = await Promise.all([
    fetchMarketJson("https://api.tech.ec.europa.eu/agrifood/api/cereal/prices", {
      memberStateCodes: countries,
      productCodes: "MAI,ORGFOUR",
      beginDate,
      endDate,
    }),
    fetchMarketJson("https://api.tech.ec.europa.eu/agrifood/api/beef/prices", {
      memberStateCodes: countries,
      categories: "heifers,cows",
      beginDate,
      endDate,
    }),
  ]);

  const cereals = cerealsResult.ok
    ? cerealsResult.rows
        .filter((row) =>
          ["feed maize", "feed barley"].includes(
            String(row.productName ?? "").trim().toLowerCase()
          )
        )
        .sort((a, b) =>
          parseEuropeanDate(b.referencePeriod ?? b.endDate) -
          parseEuropeanDate(a.referencePeriod ?? a.endDate)
        )
        .slice(0, 12)
    : [];

  const beefCarcasses = beefResult.ok
    ? beefResult.rows
        .filter((row) =>
          ["heifers", "cows"].includes(
            String(row.category ?? "").trim().toLowerCase()
          )
        )
        .sort((a, b) =>
          parseEuropeanDate(b.endDate ?? b.beginDate) -
          parseEuropeanDate(a.endDate ?? a.beginDate)
        )
        .slice(0, 12)
    : [];

  return {
    source: "European Commission — Agri-food Data Portal",
    source_url: "https://agridata.ec.europa.eu/",
    queried_at: new Date().toISOString(),
    status:
      cerealsResult.ok || beefResult.ok
        ? cerealsResult.ok && beefResult.ok ? "available" : "partial"
        : "unavailable",
    comparability: "context_only",
    notice:
      "Referências europeias externas. Não representam preço local brasileiro, preço de animal vivo, custo da fazenda, receita ou margem do lote.",
    cereals: {
      status: cerealsResult.ok ? "available" : "unavailable",
      endpoint: "https://api.tech.ec.europa.eu/agrifood/api/cereal/prices",
      product_codes: { MAI: "Feed maize", ORGFOUR: "Feed barley" },
      currency: "EUR",
      unit: "TONNES",
      records: cereals,
    },
    beef_carcasses: {
      status: beefResult.ok ? "available" : "unavailable",
      endpoint: "https://api.tech.ec.europa.eu/agrifood/api/beef/prices",
      categories: ["heifers", "cows"],
      currency: "EUR",
      unit: "€/100Kg",
      pricing_basis: "carcass_weight",
      records: beefCarcasses,
      notice: "Preço de carcaça SEUROP; não é preço por kg de peso vivo.",
    },
    regional_connectors: [
      {
        region: "Brasil",
        source: "CONAB",
        status: "external_reference_only",
        reason: "A reutilização comercial dos dados é restrita; permanece apenas como referência externa até existir autorização compatível.",
      },
      {
        region: "Estados Unidos",
        source: "USDA AMS Market News",
        status: "credentials_required",
        reason: "Conector depende de cadastro e credenciais de API.",
      },
      {
        region: "Ásia",
        source: "AGMARKNET / KAMIS / WAGRI",
        status: "credentials_or_terms_required",
        reason: "Fontes identificadas; ingestão depende de credenciais e validação dos termos de reutilização.",
      },
      {
        region: "Global",
        source: "World Bank Commodity Price Data (Pink Sheet)",
        status: "monthly_reference_candidate",
        reason: "Série mensal de commodities; não representa preço local diário de boi vivo.",
      },
    ],
  };
}

// GET — Listar somente lotes do usuário autenticado.
export async function GET(request: NextRequest) {
  try {
    const operationalAccess = await requireNonRtvOperationalAccess();
    if ("reason" in operationalAccess) {
      return NextResponse.json(
        { ok: false, error: operationalAccess.reason },
        { status: operationalAccess.status, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const { user, db } = await getAuthenticatedContext();
    if (!user || !db) return errorResponse("Usuário não autenticado.", 401);

    if (operationalAccess.userId !== user.id) return errorResponse("Sessão divergente.", 403);
    const gate = await requireBenefitSSR("engorda_base", request);
    if (!gate.allowed) {
      return NextResponse.json(
        { ok: false, reason: gate.reason },
        { status: gate.httpStatus }
      );
    }

    const [lotesResult, resumoResult] = await Promise.all([
      db.from("engorda").select("*").eq("user_id", user.id)
        .order("data_inicio", { ascending: false }),
      db.from("vw_engorda")
        .select("gmd_medio,peso_inicial_medio,peso_final_medio,duracao_media,total_lotes,ultima_atualizacao")
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);

    if (lotesResult.error) {
      console.error("[ENGORDA][GET]", lotesResult.error.code);
      return errorResponse("Não foi possível consultar os lotes.", 500);
    }
    if (resumoResult.error) {
      console.error("[ENGORDA][RESUMO]", resumoResult.error.code);
    }

    const lotes = lotesResult.data ?? [];
    const lotIds = lotes.map((lot) => lot.id).filter(Boolean);
    const [associationResult, marketReference] = await Promise.all([
      lotIds.length
        ? db.from("engorda_animais")
            .select("id,engorda_id,animal_id,data_entrada,data_saida,peso_entrada_kg,peso_saida_kg", { count: "exact" })
            .eq("user_id", user.id)
            .in("engorda_id", lotIds)
            .order("data_entrada", { ascending: true })
        : Promise.resolve({ data: [], error: null }),
      getEngordaMarketReference(),
    ]);

    const associations = associationResult.error || !Array.isArray(associationResult.data)
      ? []
      : associationResult.data as EngordaAssociationEvidence[];
    if (associationResult.error) {
      console.error("[ENGORDA][ASSOCIATIONS]", associationResult.error.code);
    }

    const measuredRows = associations.flatMap((association) => {
      const measuredGmd = gmdFromAssociation(association);
      return measuredGmd === null
        ? []
        : [{
            association_id: association.id,
            engorda_id: association.engorda_id,
            animal_id: association.animal_id,
            gmd_kg_dia: measuredGmd,
          }];
    });

    const measuredGmdByLot = new Map<string, { total: number; samples: number }>();
    for (const row of measuredRows) {
      const current = measuredGmdByLot.get(row.engorda_id) ?? { total: 0, samples: 0 };
      current.total += row.gmd_kg_dia;
      current.samples += 1;
      measuredGmdByLot.set(row.engorda_id, current);
    }

    const candidates = [...new Set(associations.map(row => row.animal_id))];
    const owned = candidates.length ? await db.from("animais").select("id")
      .eq("user_id", user.id).in("id", candidates) : { data: [], error: null };
    if (owned.error) return errorResponse("Falha na verificação do rebanho.", 503);
    const animalIds = (owned.data ?? []).map(row => row.id);
    if (animalIds.length !== candidates.length) return errorResponse("Vínculos do rebanho inconsistentes.", 409);
    const [
      nutritionResult,
      financialResult,
      healthByAnimalResult,
      healthByLotResult,
      treatmentResult,
      telemetryResult,
    ] = await Promise.all([
      animalIds.length
        ? db.from("nutricao_aplicacoes")
            .select("id,item_id,animal_id,piquete_id,dose_dia,unidade_dose,data_inicio,data_fim,ativo")
            .eq("owner_id", user.id)
            .in("animal_id", animalIds)
            .order("data_inicio", { ascending: false })
            .limit(1000)
        : Promise.resolve({ data: [], error: null }),
      lotIds.length
        ? db.from("eventos_financeiros")
            .select("id,lote_id,animal_id,tipo,valor,data_evento,origem", { count: "exact" })
            .eq("user_id", user.id)
            .in("lote_id", lotIds)
            .order("data_evento", { ascending: false })
            .limit(1000)
        : Promise.resolve({ data: [], error: null }),
      animalIds.length
        ? db.from("eventos_sanitarios")
            .select("id,animal_id,lote_id,tipo,data_evento")
            .in("animal_id", animalIds)
            .limit(1000)
        : Promise.resolve({ data: [], error: null }),
      lotIds.length
        ? db.from("eventos_sanitarios")
            .select("id,animal_id,lote_id,tipo,data_evento")
            .in("lote_id", lotIds)
            .limit(1000)
        : Promise.resolve({ data: [], error: null }),
      animalIds.length
        ? db.from("animal_tratamentos")
            .select("id,animal_id,tipo,data_aplicacao,proxima_dose")
            .in("animal_id", animalIds)
            .limit(1000)
        : Promise.resolve({ data: [], error: null }),
      animalIds.length
        ? db.from("animal_dados")
            .select("id,animal_id,tipo,valor_numero,unidade,leitura_em,qualidade_dado")
            .in("animal_id", animalIds)
            .order("leitura_em", { ascending: false, nullsFirst: false })
            .limit(2000)
        : Promise.resolve({ data: [], error: null }),
    ]);

    // Origem alimentar registrada: não inferir consumo de pasto ou dieta.
    const feedingOriginResult = lotIds.length
      ? await db.from("engorda_animais")
          .select("engorda_id,animal_id,sistema_manejo,base_alimentar,piquete_origem_id,pastagem_origem_id")
          .eq("user_id", user.id)
          .in("engorda_id", lotIds)
          .limit(1000)
      : { data: [], error: null };
    const feedingOrigins = feedingOriginResult.error ? [] : (feedingOriginResult.data ?? []);
    const originPaddockIds = [...new Set(feedingOrigins.map(row => row.piquete_origem_id).filter(Boolean))];
    const originPastureIds = [...new Set(feedingOrigins.map(row => row.pastagem_origem_id).filter(Boolean))];
    const [originPaddockResult, originPastureResult] = await Promise.all([
      originPaddockIds.length
        ? db.from("piquetes").select("id,area_ha,capacidade_ua,tipo_pasto").eq("user_id", user.id).in("id", originPaddockIds).limit(1000)
        : Promise.resolve({ data: [], error: null }),
      originPastureIds.length
        ? db.from("pastagem").select("id,tipo_forragem,area,capacidade_suporte,tipo_manejo").eq("user_id", user.id).in("id", originPastureIds).limit(1000)
        : Promise.resolve({ data: [], error: null }),
    ]);
    const verifiedPaddocks = new Set((originPaddockResult.data ?? []).map(row => row.id));
    const verifiedPastures = new Set((originPastureResult.data ?? []).map(row => row.id));
    const paddockCapacityById = new Map((originPaddockResult.error ? [] : originPaddockResult.data ?? []).map(row => [row.id, row]));
    const pastureById = new Map((originPastureResult.error ? [] : originPastureResult.data ?? []).map(row => [row.id, row]));
    const forageNames = [...new Set([
      ...(originPaddockResult.data ?? []).map(row => row.tipo_pasto),
      ...(originPastureResult.data ?? []).map(row => row.tipo_forragem),
    ].filter((name): name is string => typeof name === "string" && name.trim().length > 0))].slice(0, 100);
    const forageResult = forageNames.length
      ? await db.from("plantas_forrageiras").select("id,nome,tipo,efeitos,clima_preferencial").in("nome", forageNames).limit(100)
      : { data: [], error: null };
    const feedingByLot = lotes.map(lot => {
      const rows = feedingOrigins.filter(row => row.engorda_id === lot.id);
      return {
        engorda_id: lot.id,
        pastagens_origem_cadastradas: [...new Set(rows.map(row => row.pastagem_origem_id).filter(Boolean))].flatMap(id => {
          const p = pastureById.get(id);
          return p ? [{ pastagem_id: p.id, tipo_forragem: p.tipo_forragem, area_cadastrada: numericOrNull(p.area), capacidade_suporte_cadastrada: numericOrNull(p.capacidade_suporte), tipo_manejo: p.tipo_manejo }] : [];
        }),
        piquetes_origem_cadastrados: [...new Set(rows.map(row => row.piquete_origem_id).filter(Boolean))].flatMap(id => {
          const p = paddockCapacityById.get(id);
          return p ? [{
            piquete_id: p.id,
            area_ha: numericOrNull(p.area_ha),
            capacidade_ua_cadastrada: numericOrNull(p.capacidade_ua),
            tipo_pasto_cadastrado: p.tipo_pasto ?? null,
          }] : [];
        }),
        registros_na_amostra: feedingOriginResult.error ? null : rows.length,
        sistemas_manejo: [...new Set(rows.map(row => row.sistema_manejo).filter(Boolean))],
        bases_alimentares: [...new Set(rows.map(row => row.base_alimentar).filter(Boolean))],
        registros_com_piquete_origem: feedingOriginResult.error ? null : rows.filter(row => row.piquete_origem_id).length,
        registros_com_pastagem_origem: feedingOriginResult.error ? null : rows.filter(row => row.pastagem_origem_id).length,
        registros_com_piquete_validado_no_titular: feedingOriginResult.error || originPaddockResult.error ? null : rows.filter(row => verifiedPaddocks.has(row.piquete_origem_id)).length,
        registros_com_pastagem_validada_no_titular: feedingOriginResult.error || originPastureResult.error ? null : rows.filter(row => verifiedPastures.has(row.pastagem_origem_id)).length,
      };
    });

    const nutritionRows = nutritionResult.data ?? [];
    const overlappingNutrition = nutritionRows.filter((application) =>
      associations.some((association) =>
        application.animal_id === association.animal_id &&
        (!association.data_saida || application.data_inicio < association.data_saida) &&
        (!application.data_fim || application.data_fim > association.data_entrada)
      )
    );
    const nutritionItemIds = [
      ...new Set(overlappingNutrition.map((row) => row.item_id).filter(Boolean)),
    ];
    const nutritionItemsResult = nutritionItemIds.length
      ? await db.from("nutricao_itens")
          .select("id,custo_unitario_rs,pb_percent,ndt_percent,energia_mcal_kg")
          .eq("owner_id", user.id)
          .in("id", nutritionItemIds)
      : { data: [], error: null };
    const nutritionItems = nutritionItemsResult.data ?? [];

    const healthEventIds = new Set<string>();
    for (const event of [
      ...(healthByAnimalResult.data ?? []),
      ...(healthByLotResult.data ?? []),
    ]) {
      if (event.id) healthEventIds.add(event.id);
    }

    const telemetryRows = telemetryResult.data ?? [];
    const telemetryWeightRows = telemetryRows.filter(
      (row) => String(row.tipo ?? "").trim().toLowerCase() === "peso"
    );
    const measuredMean = measuredRows.length
      ? measuredRows.reduce((sum, row) => sum + row.gmd_kg_dia, 0) / measuredRows.length
      : null;

    const measuredByLot = lotes.map((lot) => {
      const values = measuredGmdByLot.get(lot.id);
      return {
        engorda_id: lot.id,
        lote: lot.lote ?? null,
        sample_count: values?.samples ?? 0,
        gmd_kg_dia:
          values && values.samples > 0 ? values.total / values.samples : null,
      };
    });

    const summary = resumoResult.error || !resumoResult.data
      ? null
      : {
          ...resumoResult.data,
          // vw_engorda averages values entered in engorda.gmd; it is not a measured recalculation.
          gmd_cadastrado_medio: resumoResult.data.gmd_medio,
          gmd_origem: "engorda.gmd",
        };

    return NextResponse.json(
      {
        ok: true,
        rows: lotes,
        summary,
        summary_status: resumoResult.error ? "unavailable" : resumoResult.data ? "available" : "empty",
        cognitive: {
          gmd_informado: {
            value: numericOrNull(summary?.gmd_cadastrado_medio),
            source: "vw_engorda → engorda.gmd",
            status: summary ? "available" : "unavailable",
            interpretation: "Média dos valores de GMD cadastrados nos lotes; não é recálculo independente por pesagens.",
          },
          gmd_medido: {
            value_kg_day: measuredMean,
            sample_count: measuredRows.length,
            status: associationResult.error
              ? "unavailable"
              : measuredRows.length > 0
                ? "available"
                : associations.length > 0
                  ? "pending_valid_weights"
                  : "pending_associations",
            method: "Diferença entre peso de saída e entrada da mesma associação individual, dividida pelos dias entre as datas registradas.",
            by_lot: measuredByLot,
          },
          nutritional_decision_readiness: {
            scope: "owner_scoped_lot_evidence",
            brcorte_available: gate.status.beneficios.engorda_ultra === true,
            by_lot: measuredByLot.map(lot => {
              const origin = feedingByLot.find(row => row.engorda_id === lot.engorda_id);
              const linkedFinance = (financialResult.data ?? []).filter(row => row.lote_id === lot.engorda_id);
              const cohort = associations.filter(a => a.engorda_id === lot.engorda_id);
              const cost = gate.status.beneficios.cfo === true ? recordedFeedCost(cohort, linkedFinance,
                !financialResult.error && !associationResult.error &&
                "count" in financialResult && financialResult.count === financialResult.data?.length &&
                "count" in associationResult && associationResult.count === associations.length) : null;
              const linksComplete = !associationResult.error && "count" in associationResult &&
                associationResult.count === associations.length;
              const overlaps = (id: string, date: string) => cohort.some(link =>
                link.animal_id === id && date >= link.data_entrada && (!link.data_saida || date <= link.data_saida));
              const hasHealth = (healthByAnimalResult.data ?? []).some(e =>
                (!e.lote_id || e.lote_id === lot.engorda_id) && overlaps(e.animal_id, e.data_evento)) ||
                (treatmentResult.data ?? []).some(e => overlaps(e.animal_id, e.data_aplicacao));
              const hasNutrition = nutritionRows.some(n => cohort.some(link =>
                n.animal_id === link.animal_id && n.data_inicio &&
                (!link.data_saida || n.data_inicio <= link.data_saida) &&
                (!n.data_fim || n.data_fim >= link.data_entrada)));
              const verifiedOrigin = (origin?.registros_com_piquete_validado_no_titular ?? 0) > 0 ||
                (origin?.registros_com_pastagem_validada_no_titular ?? 0) > 0;
              return {
                recorded_feed_cost: cost,
                linked_animals: linksComplete ? new Set(cohort.map(row => row.animal_id)).size : null,
                nutrition_in_sample: !linksComplete || nutritionResult.error ? null : hasNutrition,
                health_in_sample: !linksComplete || healthByAnimalResult.error || treatmentResult.error ? null : hasHealth,
                origin_in_sample: !linksComplete || feedingOriginResult.error || originPaddockResult.error || originPastureResult.error ? null : verifiedOrigin,
                engorda_id: lot.engorda_id,
                measured_gmd_kg_day: lot.gmd_kg_dia,
                measured_gmd_samples: lot.sample_count,
                feeding_origin_records: feedingOriginResult.error ? null : feedingOrigins.filter(r => r.engorda_id === lot.engorda_id && (r.base_alimentar || r.piquete_origem_id || r.pastagem_origem_id)).length,
                linked_financial_records: !gate.status.beneficios.cfo || financialResult.error ? null : linkedFinance.length,
                cost_per_kg_gain_rs: null,
                motor_pi_optimization_status: "pending_verified_intake_cost_and_nutrient_requirements",
                preventive_recommendation: !linksComplete ? "Conferir a disponibilidade e a cobertura dos vínculos."
                  : !cohort.length ? "Vincular os animais deste lote no painel de associações."
                  : lot.sample_count === 0
                  ? "Registrar pesagens individuais de entrada e saída com datas."
                  : !verifiedOrigin && origin?.sistemas_manejo.includes("pastejo") ? "Conferir piquete e pastagem de origem do lote."
                  : lot.gmd_kg_dia !== null && lot.gmd_kg_dia <= 0 ? "Verificar perda ou estagnação de peso antes de otimizar a dieta."
                  : "Validar consumo de matéria seca, composição e custo alimentar na mesma população e período.",
              };
            }),
            notice: "Indicadores de prontidão; não constituem otimização de dieta ou cálculo de margem.",
          },
          evidence: {
            feeding_origin: {
              status: feedingOriginResult.error ? "unavailable" : feedingOrigins.length ? "sampled" : "pending_associations",
              source: "engorda_animais",
              limit: 1000,
              by_lot: feedingByLot,
              forage_catalog: { status: forageResult.error ? "unavailable" : forageNames.length ? "sampled" : "pending_origin", match_method: "exact_registered_name", records: forageResult.error ? [] : forageResult.data ?? [], composition_verified: false },
              pasture_intake_kg_dm: null,
              nutrient_balance_status: "pending_measured_intake_and_composition",
              notice: "Origem declarada não comprova vínculo territorial, disponibilidade de forragem ou consumo efetivo.",
            },
            associations: {
              count: associations.length,
              status: associationResult.error ? "unavailable" : associations.length > 0 ? "available" : "pending",
            },
            nutrition: {
              applications_overlapping_associations: overlappingNutrition.length,
              linked_items: nutritionItems.length,
              items_with_unit_cost: nutritionItems.filter((item) => item.custo_unitario_rs !== null).length,
              items_with_complete_composition: nutritionItems.filter(
                (item) => item.pb_percent !== null && item.ndt_percent !== null && item.energia_mcal_kg !== null
              ).length,
              status: nutritionResult.error || nutritionItemsResult.error
                ? "unavailable"
                : overlappingNutrition.length > 0
                  ? "available"
                  : "pending_association_or_application",
            },
            finance: !gate.status.beneficios.cfo ? { margin_status: "restricted" } : {
              lot_linked_events: (financialResult.data ?? []).length,
              distinct_event_types: [...new Set((financialResult.data ?? []).map((row) => row.tipo).filter(Boolean))],
              margin_status: financialResult.error ? "unavailable" : "pending_classified_costs_and_revenues",
            },
            health: {
              sanitary_events: healthEventIds.size,
              animal_treatments: (treatmentResult.data ?? []).length,
              status: healthByAnimalResult.error || healthByLotResult.error || treatmentResult.error
                ? "unavailable"
                : healthEventIds.size > 0 || (treatmentResult.data ?? []).length > 0
                  ? "available"
                  : "pending_linked_records",
              risk_status: "not_calculated",
            },
            telemetry: {
              linked_readings: telemetryRows.length,
              linked_weight_readings: telemetryWeightRows.length,
              status: telemetryResult.error ? "unavailable" : telemetryRows.length > 0 ? "available" : "pending_association",
              used_for_gmd: false,
            },
          },
        },
        market_reference: marketReference,
        meat_intelligence_disponivel:
          operationalAccess.actor === "admin_master" || gate.status.plano === "premium_dominus",
        generated_at: new Date().toISOString(),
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