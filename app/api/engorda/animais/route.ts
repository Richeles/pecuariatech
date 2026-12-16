import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { createSupabaseServer } from "@/app/lib/supabase-server";
import { getStatusPlanoSSR, requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MEAT_PAGE_SIZE = 100;

const BASE_ASSOCIATION_FIELDS =
  "id,user_id,engorda_id,animal_id,data_entrada,data_saida,peso_entrada_kg,peso_saida_kg,observacoes,created_at,updated_at";

const PASTURE_ASSOCIATION_FIELDS = [
  "sistema_manejo", "base_alimentar", "piquete_origem_id", "pastagem_origem_id",
] as const;
const ASSOCIATION_FIELDS = [BASE_ASSOCIATION_FIELDS, ...PASTURE_ASSOCIATION_FIELDS].join(",");
const PASTURE_INTEGRATION_PENDING_MESSAGE =
  "A base deste ambiente ainda precisa ser atualizada para registrar ou encerrar associações.";

type AssociationRow = {
  id: string;
  user_id: string;
  engorda_id: string;
  animal_id: string;
  data_entrada: string;
  data_saida: string | null;
  peso_entrada_kg: number | string | null;
  peso_saida_kg: number | string | null;
  observacoes: string | null;
  sistema_manejo?: string | null;
  base_alimentar?: string | null;
  piquete_origem_id?: string | null;
  pastagem_origem_id?: string | null;
  created_at: string;
  updated_at: string;
};

function responseError(message: string, status: number, code?: string) {
  return NextResponse.json(
    { ok: false, error: message, message, ...(code ? { code } : {}) },
    {
      status,
      headers: { "Cache-Control": "private, no-store" },
    }
  );
}

function isMissingPastureAssociationColumn(error: { code: string; message: string } | null) {
  return error?.code === "42703" &&
    PASTURE_ASSOCIATION_FIELDS.some((field) => error.message.includes(field));
}

function isPastureIntegrationPending(error: { code: string; message: string } | null) {
  return error?.code === "PGRST202" || error?.code === "42883" ||
    (error?.code === "42P01" && error.message.includes("animal_piquete_historico")) ||
    isMissingPastureAssociationColumn(error);
}

async function getContext(request: NextRequest, meatIntelligence = false) {
  const operational = await requireNonRtvOperationalAccess();
  if (operational.allowed === false) {
    return {
      ok: false as const,
      response: responseError(operational.reason, operational.status),
    };
  }

  const authClient = await createSupabaseServer();
  const { data, error } = await authClient.auth.getUser();

  if (error || !data.user || data.user.id !== operational.userId) {
    return {
      ok: false as const,
      response: responseError("authentication_required", 401),
    };
  }

  if (meatIntelligence) {
    if (operational.actor !== "admin_master") {
      const status = await getStatusPlanoSSR(request);
      if (status.degraded || !status.ativo || status.plano !== "premium_dominus") {
        return {
          ok: false as const,
          response: status.degraded
            ? responseError("subscription_status_unavailable", 503)
            : responseError("meat_intelligence_not_included", 403),
        };
      }
    }
  } else {
    for (const benefit of ["engorda_base", "rebanho"] as const) {
      const gate = await requireBenefitSSR(benefit, request);
      if (!gate.allowed) {
        return {
          ok: false as const,
          response: responseError(gate.reason, gate.httpStatus),
        };
      }
    }
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!url || !serviceRoleKey) {
    throw new Error("Supabase server credentials are unavailable.");
  }

  const db = createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });

  return {
    ok: true as const,
    user: data.user,
    db,
  };
}

function isDateOnly(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value;
}

function currentDateOnlyInBrazil() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Cuiaba",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts();
  const part = (type: string) => parts.find((item) => item.type === type)?.value;
  return [part("year"), part("month"), part("day")].join("-");
}

function parsePositiveWeight(value: unknown): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "number" && typeof value !== "string") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function cleanNote(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "string") return undefined;
  const note = value.trim();
  return note ? note.slice(0, 1000) : null;
}

function overlaps(
  startA: string,
  endA: string | null,
  startB: string,
  endB: string | null
): boolean {
  // data_saida é o limite exclusivo do período [data_entrada, data_saida).
  return (
    (endA === null || startB < endA) &&
    (endB === null || startA < endB)
  );
}

async function enrichAssociations(
  db: SupabaseClient<any, "public", "public", any, any>,
  userId: string,
  rows: AssociationRow[]
) {
  const animalIds = [...new Set(rows.map((row) => row.animal_id))];
  const engordaIds = [...new Set(rows.map((row) => row.engorda_id))];
  const paddockIds = [...new Set(rows.map((row) => row.piquete_origem_id).filter(Boolean))] as string[];
  const pastureIds = [...new Set(rows.map((row) => row.pastagem_origem_id).filter(Boolean))] as string[];

  const [animalsResult, lotsResult, paddocksResult, pasturesResult] = await Promise.all([
    animalIds.length
      ? db.from("animais").select("id,brinco,raca,sexo").eq("user_id", userId).in("id", animalIds)
      : Promise.resolve({ data: [], error: null }),
    engordaIds.length
      ? db.from("engorda").select("id,lote,data_inicio,data_fim,peso_inicial,peso_final,gmd").eq("user_id", userId).in("id", engordaIds)
      : Promise.resolve({ data: [], error: null }),
    paddockIds.length
      ? db.from("piquetes").select("id,nome,pastagem_id").eq("user_id", userId).in("id", paddockIds)
      : Promise.resolve({ data: [], error: null }),
    pastureIds.length
      ? db.from("pastagem").select("id,nome").eq("user_id", userId).in("id", pastureIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (animalsResult.error || lotsResult.error || paddocksResult.error || pasturesResult.error) {
    throw new Error("association_enrichment_failed");
  }

  const animals = new Map((animalsResult.data ?? []).map((animal) => [animal.id, animal]));
  const lots = new Map((lotsResult.data ?? []).map((lot) => [lot.id, lot]));
  const paddocks = new Map((paddocksResult.data ?? []).map((paddock) => [paddock.id, paddock]));
  const pastures = new Map((pasturesResult.data ?? []).map((pasture) => [pasture.id, pasture]));

  return rows.map((row) => ({
    ...row,
    sistema_manejo: row.sistema_manejo ?? null,
    base_alimentar: row.base_alimentar ?? null,
    piquete_origem_id: row.piquete_origem_id ?? null,
    pastagem_origem_id: row.pastagem_origem_id ?? null,
    animal: animals.get(row.animal_id) ?? null,
    engorda: lots.get(row.engorda_id) ?? null,
    piquete_origem: row.piquete_origem_id ? paddocks.get(row.piquete_origem_id) ?? null : null,
    pastagem_origem: row.pastagem_origem_id ? pastures.get(row.pastagem_origem_id) ?? null : null,
    ativo: row.data_saida === null,
  }));
}

export async function GET(request: NextRequest) {
  try {
    const meatIntelligence = request.nextUrl.searchParams.get("visao") === "meat-intelligence";
    const cursor = meatIntelligence ? request.nextUrl.searchParams.get("cursor") : null;
    const loteId = meatIntelligence ? request.nextUrl.searchParams.get("lote_id") : null;
    const context = await getContext(request, meatIntelligence);
    if (!context.ok) return context.response;

    if (cursor !== null && !UUID_PATTERN.test(cursor)) {
      return responseError("Cursor de rastreabilidade inválido.", 400);
    }

    if (loteId !== null && !UUID_PATTERN.test(loteId)) {
      return responseError("Lote de rastreabilidade inválido.", 400);
    }

    const listAssociations = (fields: string) => {
      const scoped = context.db.from("engorda_animais").select(fields)
        .eq("user_id", context.user.id);
      if (loteId !== null) scoped.eq("engorda_id", loteId);
      if (cursor !== null) scoped.gt("id", cursor);
      const ordered = meatIntelligence
        ? scoped.order("id").limit(MEAT_PAGE_SIZE + 1)
        : scoped.order("data_entrada", { ascending: false });
      return ordered.overrideTypes<AssociationRow[], { merge: false }>();
    };

    const current = await listAssociations(ASSOCIATION_FIELDS);
    const integrationPending = isMissingPastureAssociationColumn(current.error);
    const result = integrationPending
      ? await listAssociations(BASE_ASSOCIATION_FIELDS)
      : current;

    if (result.error) {
      console.error("[ENGORDA][ANIMAIS][GET]", result.error.code);
      return responseError("Não foi possível consultar os vínculos animal–Engorda.", 500);
    }

    const rows = result.data ?? [];
    const page = meatIntelligence ? rows.slice(0, MEAT_PAGE_SIZE) : rows;
    const associations = await enrichAssociations(context.db, context.user.id, page);

    if (meatIntelligence) {
      return NextResponse.json({
        ok: true,
        associations: associations.map((row) => ({
          id: row.id,
          ...(loteId !== null && { animal_id: row.animal_id }),
          animal: row.animal?.brinco ?? null,
          lote: row.engorda?.lote ?? null,
          origem: row.piquete_origem?.nome ?? row.pastagem_origem?.nome ?? null,
          data_entrada: row.data_entrada,
          data_saida: row.data_saida,
        })),
        proximo_cursor: rows.length > MEAT_PAGE_SIZE ? page.at(-1)?.id ?? null : null,
      }, { headers: { "Cache-Control": "private, no-store" } });
    }

    return NextResponse.json(
      {
        ok: true,
        associations,
        integracao_pastagem: integrationPending ? "pendente" : "disponivel",
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    console.error("[ENGORDA][ANIMAIS][GET][INTERNAL]", error);
    return responseError("Erro interno ao consultar vínculos da Engorda.", 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const context = await getContext(request);
    if (!context.ok) return context.response;

    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return responseError("Corpo da requisição inválido.", 400);
    }

    const payload = body as Record<string, unknown>;
    const engordaId = payload.engorda_id;
    const animalId = payload.animal_id;
    const entryDate = payload.data_entrada;
    const entryWeight = parsePositiveWeight(payload.peso_entrada_kg);
    const note = cleanNote(payload.observacoes);
    const system = payload.sistema_manejo === undefined ? "nao_informado" : payload.sistema_manejo;
    const feedBase = payload.base_alimentar === undefined ? "nao_informada" : payload.base_alimentar;
    const paddockId = payload.piquete_id ?? null;
    const movementDate = payload.data_movimentacao ?? null;
    const confirmPaddock = payload.confirmar_piquete_atual === true;
    const leavePaddock = payload.encerrar_piquete === true;

    const allowedSystems = ["a_pasto", "semi_confinamento", "confinamento", "nao_informado"];
    const allowedFeedBases = [
      "capim_pastejado", "capim_cortado", "feno", "silagem",
      "suplementacao", "mista", "nao_informada",
    ];

    if (
      typeof engordaId !== "string" || !UUID_PATTERN.test(engordaId) ||
      typeof animalId !== "string" || !UUID_PATTERN.test(animalId)
    ) {
      return responseError("Selecione um lote de Engorda e um animal válidos.", 400);
    }
    if (!isDateOnly(entryDate)) {
      return responseError("Informe uma data de entrada válida.", 400);
    }
    const todayDate = currentDateOnlyInBrazil();
    if (entryDate > todayDate) {
      return responseError("A data de entrada não pode estar no futuro para uma etapa ativa.", 400);
    }
    if (entryWeight === undefined) {
      return responseError("O peso de entrada deve ser um número positivo em kg.", 400);
    }
    if (note === undefined) {
      return responseError("Observações inválidas.", 400);
    }
    if (typeof system !== "string" || !allowedSystems.includes(system)) {
      return responseError("Sistema de manejo da Engorda inválido.", 400);
    }
    if (typeof feedBase !== "string" || !allowedFeedBases.includes(feedBase)) {
      return responseError("Base alimentar inválida.", 400);
    }

    if (paddockId !== null && (typeof paddockId !== "string" || !UUID_PATTERN.test(paddockId))) {
      return responseError("Piquete inválido.", 400);
    }
    if (movementDate !== null && (!isDateOnly(movementDate) || movementDate > entryDate || movementDate > todayDate)) {
      return responseError("Data efetiva da movimentação inválida.", 400);
    }
    if (leavePaddock) {
      if (
        (system !== "semi_confinamento" && system !== "confinamento") ||
        paddockId === null || movementDate === null || !confirmPaddock
      ) {
        return responseError("Informe o piquete, a data e confirme a saída física para o cocho.", 400);
      }
    } else if ((paddockId !== null && system !== "a_pasto") || (movementDate !== null && paddockId === null)) {
      return responseError("Informe um piquete válido para o registro a pasto.", 400);
    }

    if (system === "a_pasto" || leavePaddock) {
      const pastureGate = await requireBenefitSSR("pastagem", request);
      if (!pastureGate.allowed) return responseError(pastureGate.reason, pastureGate.httpStatus);
    }

    const [lotResult, animalResult, existingResult] = await Promise.all([
      context.db.from("engorda")
        .select("id,data_inicio,data_fim")
        .eq("id", engordaId)
        .eq("user_id", context.user.id)
        .maybeSingle(),
      context.db.from("animais")
        .select("id")
        .eq("id", animalId)
        .eq("user_id", context.user.id)
        .maybeSingle(),
      context.db.from("engorda_animais")
        .select("id,engorda_id,data_entrada,data_saida")
        .eq("animal_id", animalId)
        .eq("user_id", context.user.id),
    ]);

    if (lotResult.error || animalResult.error || existingResult.error) {
      console.error(
        "[ENGORDA][ANIMAIS][POST][LOOKUP]",
        lotResult.error?.code,
        animalResult.error?.code,
        existingResult.error?.code
      );
      return responseError("Não foi possível validar o animal e o lote.", 500);
    }
    if (!lotResult.data) return responseError("O lote não pertence à fazenda autenticada.", 404);
    if (!animalResult.data) return responseError("O animal não pertence à fazenda autenticada.", 404);
    if (lotResult.data.data_inicio && entryDate < lotResult.data.data_inicio) {
      return responseError("A entrada do animal não pode anteceder o início cadastrado da Engorda.", 400);
    }
    if (lotResult.data.data_fim && entryDate >= lotResult.data.data_fim) {
      return responseError("A entrada deve ocorrer antes da data de encerramento do registro de Engorda.", 400);
    }

    const hasOverlap = (existingResult.data ?? []).some((row) =>
      overlaps(row.data_entrada, row.data_saida, entryDate, null)
    );
    if (hasOverlap) {
      return responseError(
        "Este animal já possui vínculo com outro período de Engorda que coincide com a data informada.",
        409
      );
    }

    const { data: associationId, error: createError } = await context.db.rpc(
      "registrar_engorda_animal_com_origem",
      {
        p_user_id: context.user.id,
        p_animal_id: animalId,
        p_engorda_id: engordaId,
        p_data_entrada: entryDate,
        p_peso_entrada_kg: entryWeight,
        p_observacoes: note,
        p_sistema_manejo: system,
        p_base_alimentar: feedBase,
        p_piquete_id: paddockId,
        p_data_movimentacao: movementDate,
        p_confirmar_piquete_atual: confirmPaddock,
        p_encerrar_piquete: leavePaddock,
      }
    );

    if (createError || typeof associationId !== "string") {
      const message = createError?.message ?? "";
      console.error("[ENGORDA][ANIMAIS][POST][RPC]", createError?.code, message);

      if (isPastureIntegrationPending(createError)) {
        return responseError(PASTURE_INTEGRATION_PENDING_MESSAGE, 503, "pasture_integration_pending");
      }
      if (message.includes("paddock_change_confirmation_required") || message.includes("legacy_paddock_mismatch_confirmation_required")) {
        return responseError("Confirme a mudança física de piquete.", 409);
      }
      if (message.includes("paddock_not_owned_or_not_linked_to_pasture")) {
        return responseError("Piquete não pertence à fazenda ou não está vinculado a uma pastagem.", 404);
      }
      if (message === "pasture_departure_requires_active_location") {
        return responseError("Verifique o piquete atual. A saída deve ser posterior à entrada registrada nesse piquete.", 409);
      }
      if (message === "paddock_at_engorda_entry_mismatch") {
        return responseError("O piquete selecionado não corresponde ao histórico na data de entrada na Engorda.", 409);
      }
      if (message === "animal_location_period_overlap" ||
          message === "invalid_paddock_movement_date" ||
          message === "location_change_must_follow_current_start" ||
          message === "location_event_precedes_current_location") {
        return responseError("Data da movimentação incompatível com o histórico.", 409);
      }
      if (message.includes("active_pasture_location_required_for_pasture_engorda")) {
        return responseError(
          "Para Engorda a pasto, registre primeiro o piquete atual do animal. A etapa de Engorda não retira o animal da pastagem.",
          409
        );
      }
      if (message.includes("engorda_lot_owner_not_found") || message.includes("animal_owner_not_found")) {
        return responseError("O animal ou lote não pertence à fazenda autenticada.", 404);
      }
      if (
        createError?.code === "23505" ||
        createError?.code === "23P01" ||
        message.includes("duplicate key")
      ) {
        return responseError("Já existe uma associação ativa ou sobreposta para este animal.", 409);
      }
      if (createError?.code === "22007") {
        return responseError("Data de entrada incompatível com o período do lote de Engorda.", 400);
      }
      if (message.includes("invalid_engorda_system") || message.includes("invalid_feed_base")) {
        return responseError("Sistema de manejo ou base alimentar inválidos.", 400);
      }
      return responseError("Não foi possível associar o animal ao lote de Engorda.", 500);
    }

    const { data: created, error: readError } = await context.db
      .from("engorda_animais")
      .select(ASSOCIATION_FIELDS)
      .eq("id", associationId)
      .eq("user_id", context.user.id)
      .maybeSingle()
      .overrideTypes<AssociationRow, { merge: false }>();

    if (readError || !created) {
      console.error("[ENGORDA][ANIMAIS][POST][READBACK]", readError?.code);
      return NextResponse.json(
        { ok: true, association_id: associationId, ativo: true },
        { status: 201, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const [association] = await enrichAssociations(
      context.db,
      context.user.id,
      [created]
    ).catch((error) => {
      console.error("[ENGORDA][ANIMAIS][POST][ENRICH]", error);
      return [{ ...created, animal: null, engorda: null, piquete_origem: null, pastagem_origem: null }];
    });

    return NextResponse.json(
      { ok: true, association: { ...association, ativo: true } },
      { status: 201, headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    console.error("[ENGORDA][ANIMAIS][POST][INTERNAL]", error);
    return responseError("Erro interno ao associar o animal ao lote.", 500);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const context = await getContext(request);
    if (!context.ok) return context.response;

    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return responseError("Corpo da requisição inválido.", 400);
    }

    const payload = body as Record<string, unknown>;
    const associationId = payload.association_id;
    const exitDate = payload.data_saida;
    const exitWeight = parsePositiveWeight(payload.peso_saida_kg);
    const paddockId = payload.piquete_id ?? null;
    const movementDate = payload.data_movimentacao ?? null;

    if (typeof associationId !== "string" || !UUID_PATTERN.test(associationId)) {
      return responseError("Identificador de associação inválido.", 400);
    }

    if (!isDateOnly(exitDate)) {
      return responseError("Informe uma data de saída válida.", 400);
    }

    const todayDate = currentDateOnlyInBrazil();
    if (exitDate > todayDate) {
      return responseError("A data de saída não pode estar no futuro para encerrar uma etapa.", 400);
    }

    if (exitWeight === undefined) {
      return responseError("O peso de saída deve ser um número positivo em kg.", 400);
    }

    if (paddockId !== null || movementDate !== null) {
      if (
        typeof paddockId !== "string" || !UUID_PATTERN.test(paddockId) ||
        !isDateOnly(movementDate) || movementDate < exitDate || movementDate > todayDate ||
        payload.confirmar_piquete_atual !== true
      ) {
        return responseError("Confirme o piquete do retorno e informe a data efetiva, a partir da saída da Engorda.", 400);
      }

      const pastureGate = await requireBenefitSSR("pastagem", request);
      if (!pastureGate.allowed) return responseError(pastureGate.reason, pastureGate.httpStatus);
    }

    const { data, error } = await context.db.rpc("encerrar_engorda_animal", {
      p_user_id: context.user.id,
      p_association_id: associationId,
      p_data_saida: exitDate,
      p_peso_saida_kg: exitWeight,
      p_piquete_id: paddockId,
      p_data_movimentacao: movementDate,
    });

    if (error || !data) {
      console.error("[ENGORDA][ANIMAIS][PATCH][RPC]", error?.code);
      if (isPastureIntegrationPending(error)) {
        return responseError(PASTURE_INTEGRATION_PENDING_MESSAGE, 503, "pasture_integration_pending");
      }
      if (error?.code === "P0002") {
        return responseError("Associação, lote ou piquete não encontrado nesta fazenda.", 404);
      }
      if (error?.message === "engorda_association_closed") {
        return responseError("Esta associação já foi encerrada e não pode ser reaberta.", 409);
      }
      if (error?.message === "invalid_engorda_exit_date") {
        return responseError("A saída deve ser posterior à entrada e respeitar a data final do lote.", 400);
      }
      if (error?.code === "23P01" || error?.code === "22007") {
        return responseError("A data da saída ou do retorno conflita com o histórico registrado.", 409);
      }
      return responseError("Não foi possível encerrar a associação.", 500);
    }

    return NextResponse.json(
      { ok: true, association: { ...data, ativo: false } },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    console.error("[ENGORDA][ANIMAIS][PATCH][INTERNAL]", error);
    return responseError("Erro interno ao encerrar a associação.", 500);
  }
}
