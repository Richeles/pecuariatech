import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { LinhaPlanilhaInvalida } from "@/app/services/importacao/registroPlanilha";
import { importarHistoricoSanitario } from "@/app/services/rebanho/importarHistoricoSanitario";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";

async function getAuthenticatedClient() {
  const cookieStore = await cookies();

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
        set(name: string, value: string, options: any) {
          cookieStore.set(name, value, options);
        },
        remove(name: string, options: any) {
          cookieStore.set(name, "", { ...options, maxAge: 0 });
        },
      },
    }
  );

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  return {
    supabase,
    user: error ? null : user,
  };
}


function createAdminDataClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceRoleKey) {
    throw new Error("Supabase server-side credentials are not configured.");
  }
  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

function currentDateOnlyInBrazil(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Cuiaba",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function isValidDateOnly(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function asTrimmedText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLength) : null;
}

const ANIMAL_TREATMENT_TYPES = ["medicamento", "manejo"] as const;
const SANITARY_EVENT_TYPES = [
  "vacinacao",
  "vermifugacao",
  "exame",
  "tratamento",
  "mortalidade",
] as const;

function normalizeSanitaryType(value: unknown): string {
  return typeof value === "string"
    ? value
        .trim()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLocaleLowerCase("pt-BR")
    : "";
}

type PreventiveActionStatus =
  | "pendente"
  | "em_andamento"
  | "concluida"
  | "cancelada";

type PreventiveActionPriority = "baixa" | "normal" | "alta" | "critica";

const PREVENTIVE_ACTION_PRIORITIES: PreventiveActionPriority[] = [
  "baixa",
  "normal",
  "alta",
  "critica",
];

const PREVENTIVE_ACTION_TRANSITIONS: Record<
  PreventiveActionStatus,
  PreventiveActionStatus[]
> = {
  pendente: ["em_andamento", "concluida", "cancelada"],
  em_andamento: ["pendente", "concluida", "cancelada"],
  concluida: [],
  cancelada: [],
};

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function isPreventiveActionStatus(value: unknown): value is PreventiveActionStatus {
  return value === "pendente" ||
    value === "em_andamento" ||
    value === "concluida" ||
    value === "cancelada";
}

function isPreventiveActionPriority(value: unknown): value is PreventiveActionPriority {
  return typeof value === "string" &&
    PREVENTIVE_ACTION_PRIORITIES.includes(value as PreventiveActionPriority);
}

function isSafeEvidenceUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function appendPreventiveActionHistory(
  current: unknown,
  event: Record<string, unknown>
): Record<string, unknown>[] {
  const history = Array.isArray(current)
    ? current.filter((item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === "object" && !Array.isArray(item)
      )
    : [];
  return [...history.slice(-48), event];
}

type SensorReadingKind = "chip_rfid" | "peso" | "temperatura" | "gps";

type SensorReadingRow = {
  animal_id: string;
  tipo: string | null;
  valor_texto: string | null;
  valor_numero: number | string | null;
  unidade: string | null;
  sensor_id: string | null;
  leitura_em: string | null;
  criado_em: string | null;
  qualidade_dado: number | string | null;
};

type SensorMetric = {
  tipo: string;
  valor_texto: string | null;
  valor_numero: number | null;
  unidade: string | null;
  sensor_id: string | null;
  leitura_em: string | null;
  registrado_em: string | null;
  qualidade_dado: number | null;
};

type AnimalTelemetry = Partial<Record<SensorReadingKind, SensorMetric>> & {
  outras?: SensorMetric[];
};

// =====================================================
// GET /api/rebanho
// Lista os animais do usuário autenticado
// =====================================================
export async function GET(req: NextRequest) {
  try {
    const authorization = await requireNonRtvOperationalAccess();

    if (authorization.allowed === false) {
      return NextResponse.json(
        { ok: false, error: authorization.reason },
        {
          status: authorization.status,
          headers: { "Cache-Control": "private, no-store" },
        }
      );
    }

    const planGate = await requireBenefitSSR("rebanho", req);
    if (!planGate.allowed) {
      return NextResponse.json(
        { ok: false, error: planGate.reason },
        {
          status: planGate.httpStatus,
          headers: { "Cache-Control": "private, no-store" },
        }
      );
    }

    const { supabase, user } = await getAuthenticatedClient();

    if (!user) {
      return NextResponse.json(
        {
          ok: false,
          error: "Usuário não autenticado",
        },
        { status: 401 }
      );
    }


    if (req.nextUrl.searchParams.get("resource") === "acoes_preventivas") {
      const actionGate = await requireBenefitSSR("motor_pi", req);
      if (!actionGate.allowed) {
        return NextResponse.json(
          {
            ok: false,
            error: actionGate.reason,
            code: "MOTOR_PI_BENEFIT_REQUIRED",
          },
          {
            status: actionGate.httpStatus,
            headers: { "Cache-Control": "private, no-store" },
          }
        );
      }

      const adminDb = createAdminDataClient();
      const { data: actionRows, error: actionError } = await adminDb
        .from("rebanho_acoes_preventivas")
        .select(
          "id,user_id,animal_id,alert_id,alert_title,alert_message,alert_level,alert_source,rule_id,rule_version,alert_snapshot,titulo,descricao,responsavel,prazo,prioridade,status,conclusao_observacao,evidencia_texto,evidencia_url,historico,started_at,completed_at,cancelled_at,created_at,updated_at"
        )
        .eq("user_id", user.id)
        .order("prazo", { ascending: true, nullsFirst: false })
        .order("created_at", { ascending: false })
        .limit(100);

      if (actionError) {
        console.error("[REBANHO][ACOES_PREVENTIVAS][SELECT]", actionError.code);
        return NextResponse.json(
          { ok: false, error: "Não foi possível consultar as ações preventivas." },
          { status: 500, headers: { "Cache-Control": "private, no-store" } }
        );
      }

      const actionAnimalIds = Array.from(
        new Set(
          (actionRows ?? [])
            .map((row) => row.animal_id)
            .filter((id): id is string => typeof id === "string" && id.length > 0)
        )
      );
      const animalById = new Map<string, { brinco: string | null; lote: string | null }>();

      if (actionAnimalIds.length > 0) {
        const { data: actionAnimals, error: actionAnimalsError } = await adminDb
          .from("animais")
          .select("id,brinco,lote")
          .eq("user_id", user.id)
          .in("id", actionAnimalIds);

        if (actionAnimalsError) {
          console.error("[REBANHO][ACOES_PREVENTIVAS][ANIMALS]", actionAnimalsError.code);
        } else {
          for (const animal of actionAnimals ?? []) {
            animalById.set(animal.id, {
              brinco: animal.brinco ?? null,
              lote: animal.lote ?? null,
            });
          }
        }
      }

      const actions = (actionRows ?? []).map((row) => ({
        ...row,
        animal: row.animal_id ? animalById.get(row.animal_id) ?? null : null,
      }));

      return NextResponse.json(
        {
          ok: true,
          data: actions,
          summary: {
            total: actions.length,
            pendentes: actions.filter((item) => item.status === "pendente").length,
            em_andamento: actions.filter((item) => item.status === "em_andamento").length,
            concluidas: actions.filter((item) => item.status === "concluida").length,
            canceladas: actions.filter((item) => item.status === "cancelada").length,
          },
          timestamp: new Date().toISOString(),
        },
        { status: 200, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const { data, error } = await supabase
      .from("animais")
      .select(
        `
        id,
        brinco,
        lote,
        sexo,
        raca,
        peso_entrada,
        peso_atual,
        gmd,
        data_vacina,
        data_nascimento,
        piquete_atual,
        criado_em
        `
      )
      .eq("user_id", user.id)
      .order("criado_em", { ascending: false });

    if (error) {
      console.error("Erro Supabase listar animais:", error);

      return NextResponse.json(
        {
          ok: false,
          error: error.message,
        },
        { status: 400 }
      );
    }

    // Telemetria é consultada somente depois de validar a sessão e obter
    // os IDs dos animais pertencentes ao titular autenticado.
    // A Service Role permanece no servidor e a consulta é limitada a esses IDs.
    const ownedAnimalIds = (data ?? [])
      .map((item) => item.id)
      .filter((id): id is string => typeof id === "string" && id.length > 0);

    const latestTelemetryByAnimal = new Map<string, AnimalTelemetry>();
    let sensorSourceStatus: "available" | "no_data" | "unavailable" =
      ownedAnimalIds.length === 0 ? "no_data" : "available";

    if (ownedAnimalIds.length > 0) {
      try {
        const adminDb = createAdminDataClient();
        const { data: sensorRows, error: sensorError } = await adminDb
          .from("animal_dados")
          .select(
            "animal_id,tipo,valor_texto,valor_numero,unidade,sensor_id,leitura_em,criado_em,qualidade_dado"
          )
          .in("animal_id", ownedAnimalIds)
          .not("tipo", "is", null)
          .order("criado_em", { ascending: false, nullsFirst: false })
          .limit(2000);

        if (sensorError) {
          sensorSourceStatus = "unavailable";
          console.error("[REBANHO][TELEMETRIA]", sensorError.code);
        } else {
          const orderedSensorRows = [...(sensorRows ?? []) as SensorReadingRow[]]
            .sort((left, right) => {
              const leftAt = left.leitura_em ?? left.criado_em ?? "";
              const rightAt = right.leitura_em ?? right.criado_em ?? "";
              return new Date(rightAt).getTime() - new Date(leftAt).getTime();
            });

          for (const record of orderedSensorRows) {
            const rawKind = record.tipo?.trim().toLowerCase() ?? "";
            if (!/^[a-z][a-z0-9_]{0,59}$/.test(rawKind)) continue;

            const knownKind = (
              ["chip_rfid", "peso", "temperatura", "gps"] as const
            ).find((kind) => kind === rawKind);
            const current = latestTelemetryByAnimal.get(record.animal_id) ?? {};

            const numericValue =
              record.valor_numero === null || record.valor_numero === ""
                ? null
                : Number(record.valor_numero);
            const qualityValue =
              record.qualidade_dado === null || record.qualidade_dado === ""
                ? null
                : Number(record.qualidade_dado);
            const textValue = record.valor_texto?.trim() || null;

            if (
              (knownKind === "chip_rfid" || knownKind === "gps") &&
              !textValue
            ) {
              continue;
            }
            if (
              (knownKind === "peso" || knownKind === "temperatura") &&
              (numericValue === null || !Number.isFinite(numericValue))
            ) {
              continue;
            }
            if (
              !knownKind &&
              textValue === null &&
              (numericValue === null || !Number.isFinite(numericValue))
            ) {
              continue;
            }

            const metric: SensorMetric = {
              tipo: rawKind,
              valor_texto: textValue,
              valor_numero:
                numericValue !== null && Number.isFinite(numericValue)
                  ? numericValue
                  : null,
              unidade: record.unidade?.trim() || null,
              sensor_id: record.sensor_id?.trim() || null,
              leitura_em: record.leitura_em,
              registrado_em: record.criado_em,
              qualidade_dado:
                qualityValue !== null && Number.isFinite(qualityValue)
                  ? qualityValue
                  : null,
            };

            if (knownKind) {
              // A primeira ocorrência de cada tipo é a leitura mais recente,
              // usando leitura_em e, para legado, criado_em como fallback.
              if (!current[knownKind]) current[knownKind] = metric;
            } else {
              const otherReadings = current.outras ?? [];
              if (!otherReadings.some((item) => item.tipo === rawKind)) {
                otherReadings.push(metric);
                current.outras = otherReadings;
              }
            }

            latestTelemetryByAnimal.set(record.animal_id, current);
          }

          if (latestTelemetryByAnimal.size === 0) {
            sensorSourceStatus = "no_data";
          }
        }
      } catch (sensorError) {
        sensorSourceStatus = "unavailable";
        console.error(
          "[REBANHO][TELEMETRIA][INTERNAL]",
          sensorError instanceof Error ? sensorError.message : "unknown_error"
        );
      }
    }


    type ActiveEngordaLink = {
      association_id: string;
      engorda_id: string;
      lote: string | null;
      data_entrada: string;
      peso_entrada_kg: number | string | null;
    };

    const activeEngordaByAnimal = new Map<string, ActiveEngordaLink>();
    let engordaAssociationStatus: "available" | "not_included" | "error" =
      "not_included";

    const engordaGate = await requireBenefitSSR("engorda_base", req);
    if (!engordaGate.allowed) {
      engordaAssociationStatus =
        engordaGate.httpStatus === 503 ? "error" : "not_included";
    } else if ((data ?? []).length > 0) {
      try {
        const adminDb = createAdminDataClient();
        const animalIds = (data ?? []).map((animal) => animal.id);

        const { data: associations, error: associationError } = await adminDb
          .from("engorda_animais")
          .select("id,animal_id,engorda_id,data_entrada,peso_entrada_kg")
          .eq("user_id", user.id)
          .is("data_saida", null)
          .in("animal_id", animalIds);

        if (associationError) {
          console.error("[REBANHO][ENGORDA_ASSOCIATION]", associationError.code);
          engordaAssociationStatus = "error";
        } else {
          const lotIds = [...new Set((associations ?? []).map((row) => row.engorda_id))];
          const { data: lots, error: lotsError } = lotIds.length
            ? await adminDb
                .from("engorda")
                .select("id,lote")
                .eq("user_id", user.id)
                .in("id", lotIds)
            : { data: [], error: null };

          if (lotsError) {
            console.error("[REBANHO][ENGORDA_ASSOCIATION][LOTS]", lotsError.code);
            engordaAssociationStatus = "error";
          } else {
            const lotById = new Map((lots ?? []).map((lot) => [lot.id, lot]));
            for (const association of associations ?? []) {
              const lot = lotById.get(association.engorda_id);
              if (!lot) continue;
              activeEngordaByAnimal.set(association.animal_id, {
                association_id: association.id,
                engorda_id: association.engorda_id,
                lote: lot.lote,
                data_entrada: association.data_entrada,
                peso_entrada_kg: association.peso_entrada_kg,
              });
            }
            engordaAssociationStatus = "available";
          }
        }
      } catch (associationFailure) {
        console.error(
          "[REBANHO][ENGORDA_ASSOCIATION][INTERNAL]",
          associationFailure instanceof Error
            ? associationFailure.message
            : "unknown_error"
        );
        engordaAssociationStatus = "error";
      }
    } else {
      engordaAssociationStatus = "available";
    }

    const currentPaddockByAnimal = new Map<
      string,
      {
        id: string;
        piquete_id: string;
        pastagem_id: string;
        data_entrada: string;
        piquete_nome: string;
        pastagem_nome: string | null;
      }
    >();

    if (ownedAnimalIds.length > 0) {
      try {
        const adminDb = createAdminDataClient();
        const { data: locations, error: locationError } = await adminDb
          .from("animal_piquete_historico")
          .select("id,animal_id,piquete_id,pastagem_id,data_entrada")
          .eq("user_id", user.id)
          .is("data_saida", null)
          .in("animal_id", ownedAnimalIds);

        if (locationError) {
          console.error("[REBANHO][CURRENT_PADDOCK]", locationError.code);
        } else {
          const paddockIds = [...new Set((locations ?? []).map((row) => row.piquete_id))];
          const pastureIds = [...new Set((locations ?? []).map((row) => row.pastagem_id))];
          const [paddocksResult, pasturesResult] = await Promise.all([
            paddockIds.length
              ? adminDb.from("piquetes").select("id,nome").eq("user_id", user.id).in("id", paddockIds)
              : Promise.resolve({ data: [], error: null }),
            pastureIds.length
              ? adminDb.from("pastagem").select("id,nome").eq("user_id", user.id).in("id", pastureIds)
              : Promise.resolve({ data: [], error: null }),
          ]);

          if (paddocksResult.error || pasturesResult.error) {
            console.error(
              "[REBANHO][CURRENT_PADDOCK_ENRICH]",
              paddocksResult.error?.code,
              pasturesResult.error?.code
            );
          } else {
            const paddockById = new Map((paddocksResult.data ?? []).map((row) => [row.id, row]));
            const pastureById = new Map((pasturesResult.data ?? []).map((row) => [row.id, row]));
            for (const location of locations ?? []) {
              const paddock = paddockById.get(location.piquete_id);
              if (!paddock) continue;
              currentPaddockByAnimal.set(location.animal_id, {
                id: location.id,
                piquete_id: location.piquete_id,
                pastagem_id: location.pastagem_id,
                data_entrada: location.data_entrada,
                piquete_nome: paddock.nome,
                pastagem_nome: pastureById.get(location.pastagem_id)?.nome ?? null,
              });
            }
          }
        }
      } catch (locationFailure) {
        console.error(
          "[REBANHO][CURRENT_PADDOCK][INTERNAL]",
          locationFailure instanceof Error ? locationFailure.message : "unknown_error"
        );
      }
    }

    const rows = (data || []).map((item) => {
      let sexoNormalizado = item.sexo || "—";

      if (sexoNormalizado === "M") {
        sexoNormalizado = "Macho";
      } else if (sexoNormalizado === "F") {
        sexoNormalizado = "Fêmea";
      }

      return {
        animal_id: item.id,
        animal_brinco: item.brinco || "—",
        raca: item.raca || "—",
        sexo: sexoNormalizado,
        peso: item.peso_atual ?? item.peso_entrada ?? null,
        data_nascimento: item.data_nascimento ?? null,
        status_biologico: "Ativo",
        movimentacao_local:
          item.piquete_atual || item.lote || "—",
        piquete_atual: item.piquete_atual ?? null,
        localizacao_atual: currentPaddockByAnimal.get(item.id) ?? null,
        telemetria: latestTelemetryByAnimal.get(item.id) ?? {},
        engorda_association_status: engordaAssociationStatus,
        engorda_atual: activeEngordaByAnimal.get(item.id) ?? null,
      };
    });

    return NextResponse.json({
      ok: true,
      message: "Operação concluída",
      data: rows,
      rows,
      sensor_source_status: sensorSourceStatus,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error("Erro inesperado ao listar rebanho:", err);

    return NextResponse.json(
      {
        ok: false,
        error: "Erro interno ao listar rebanho",
      },
      { status: 500 }
    );
  }
}

// =====================================================
// POST /api/rebanho
// Cadastra animal no tenant autenticado
// =====================================================
export async function POST(req: NextRequest) {
  try {
    const authorization = await requireNonRtvOperationalAccess();

    if (authorization.allowed === false) {
      return NextResponse.json(
        { ok: false, error: authorization.reason },
        {
          status: authorization.status,
          headers: { "Cache-Control": "private, no-store" },
        }
      );
    }

    const planGate = await requireBenefitSSR("rebanho", req);
    if (!planGate.allowed) {
      return NextResponse.json(
        { ok: false, error: planGate.reason },
        {
          status: planGate.httpStatus,
          headers: { "Cache-Control": "private, no-store" },
        }
      );
    }

    const { supabase, user } = await getAuthenticatedClient();

    if (!user) {
      return NextResponse.json(
        {
          ok: false,
          error: "Usuário não autenticado",
        },
        { status: 401 }
      );
    }

    const body = await req.json();

    if (body?.action === "importar_vacinacao" || body?.action === "importar_sanidade") {
      if (authorization.userId !== user.id) {
        return NextResponse.json({ ok: false, error: "Acesso operacional indisponível." }, { status: 403 });
      }
      try {
        const resultado = await importarHistoricoSanitario(
          createAdminDataClient(), user.id, currentDateOnlyInBrazil(), body.action === "importar_vacinacao", body.linhas,
        );
        return NextResponse.json({ ok: true, ...resultado }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
      } catch (error) {
        if (error instanceof LinhaPlanilhaInvalida) {
          return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
        }
        throw error;
      }
    }

    if (body?.action === "registrar_movimentacao_piquete") {
      const pastureGate = await requireBenefitSSR("pastagem", req);
      if (!pastureGate.allowed) {
        return NextResponse.json(
          { ok: false, error: pastureGate.reason },
          { status: pastureGate.httpStatus, headers: { "Cache-Control": "private, no-store" } }
        );
      }

      const animalId = String(body.animal_id ?? "").trim();
      const paddockId = String(body.piquete_id ?? "").trim();
      const entryDate = body.data_entrada;
      const note = asTrimmedText(body.observacoes, 1000);

      if (!isUuid(animalId) || !isUuid(paddockId)) {
        return NextResponse.json(
          { ok: false, error: "Selecione um animal e um piquete válidos." },
          { status: 400 }
        );
      }
      if (!isValidDateOnly(entryDate) || entryDate > currentDateOnlyInBrazil()) {
        return NextResponse.json(
          { ok: false, error: "Informe uma data válida, não futura, para a localização." },
          { status: 400 }
        );
      }
      if (body.observacoes !== undefined && body.observacoes !== null &&
          typeof body.observacoes !== "string") {
        return NextResponse.json(
          { ok: false, error: "Observação de movimentação inválida." },
          { status: 400 }
        );
      }

      const adminDb = createAdminDataClient();
      const { data: locationId, error: locationError } = await adminDb.rpc(
        "registrar_movimentacao_animal_piquete",
        {
          p_user_id: user.id,
          p_animal_id: animalId,
          p_piquete_id: paddockId,
          p_data_entrada: entryDate,
          p_observacoes: note,
          p_confirmar_piquete_textual: body.confirmar_piquete_atual === true,
        }
      );

      if (locationError) {
        console.error("[REBANHO][PADDOCK_MOVE]", locationError.code, locationError.message);
        const message = locationError.message ?? "";
        const conflict = [
          "legacy_paddock_mismatch_confirmation_required",
          "paddock_change_confirmation_required",
          "location_change_must_follow_current_start",
          "location_event_precedes_current_location",
          "animal_location_period_overlap",
        ].some((reason) => message.includes(reason));
        const notFound = [
          "animal_owner_not_found",
          "paddock_not_owned_or_not_linked_to_pasture",
        ].some((reason) => message.includes(reason));
        const invalid = [
          "location_required_fields_missing",
          "location_note_too_long",
        ].some((reason) => message.includes(reason));
        return NextResponse.json(
          {
            ok: false,
            error: conflict
              ? "Confirme a localização atual ou corrija a data da movimentação."
              : notFound
                ? "Animal ou piquete não encontrado nesta fazenda."
                : invalid
                  ? "Os dados da movimentação são inválidos."
                  : "Não foi possível registrar a localização do animal.",
          },
          { status: conflict ? 409 : notFound ? 404 : invalid ? 400 : 500 }
        );
      }

      const { data: location, error: readError } = await adminDb
        .from("animal_piquete_historico")
        .select("id,animal_id,piquete_id,pastagem_id,data_entrada,data_saida,observacoes")
        .eq("id", locationId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (readError || !location) {
        console.error("[REBANHO][PADDOCK_MOVE][READBACK]", readError?.code);
        return NextResponse.json(
          { ok: false, error: "A movimentação foi registrada, mas não foi possível confirmar a leitura." },
          { status: 500 }
        );
      }

      return NextResponse.json(
        { ok: true, message: "Localização individual registrada e histórico preservado.", data: location },
        { status: 201, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    if (
      body?.action === "criar_acao_preventiva" ||
      body?.action === "atualizar_acao_preventiva"
    ) {
      const actionGate = await requireBenefitSSR("motor_pi", req);
      if (!actionGate.allowed) {
        return NextResponse.json(
          {
            ok: false,
            error: actionGate.reason,
            code: "MOTOR_PI_BENEFIT_REQUIRED",
          },
          { status: actionGate.httpStatus }
        );
      }

      const adminDb = createAdminDataClient();

      if (body.action === "criar_acao_preventiva") {
        const alertId = asTrimmedText(body.alert_id, 180);
        const alertTitle = asTrimmedText(body.alert_title, 240);
        const alertMessage = asTrimmedText(body.alert_message, 2000);
        const title = asTrimmedText(body.titulo, 180);
        const description = asTrimmedText(body.descricao, 2000) || alertMessage;
        const responsible = asTrimmedText(body.responsavel, 180);
        const dueDate = body.prazo;
        const priority = body.prioridade ?? "normal";
        const rawAnimalId = body.animal_id;
        const animalId = rawAnimalId === null || rawAnimalId === "" || rawAnimalId === undefined
          ? null
          : rawAnimalId;
        const alertLevel = body.alert_level;
        const rawSnapshot = body.alert_snapshot;

        if (!alertId || !alertTitle || !alertMessage || !title || !responsible) {
          return NextResponse.json(
            { ok: false, error: "Informe o alerta, o título da ação e o responsável." },
            { status: 400 }
          );
        }
        if (!isValidDateOnly(dueDate)) {
          return NextResponse.json(
            { ok: false, error: "Informe um prazo válido para a ação." },
            { status: 400 }
          );
        }
        if (!isPreventiveActionPriority(priority)) {
          return NextResponse.json(
            { ok: false, error: "Prioridade inválida." },
            { status: 400 }
          );
        }
        if (alertLevel !== "info" && alertLevel !== "attention" && alertLevel !== "critical") {
          return NextResponse.json(
            { ok: false, error: "Nível de alerta inválido." },
            { status: 400 }
          );
        }
        if (animalId !== null && !isUuid(animalId)) {
          return NextResponse.json(
            { ok: false, error: "ID do animal inválido." },
            { status: 400 }
          );
        }

        if (animalId) {
          const { data: ownedAnimal, error: ownerError } = await adminDb
            .from("animais")
            .select("id")
            .eq("id", animalId)
            .eq("user_id", user.id)
            .maybeSingle();

          if (ownerError) {
            console.error("[REBANHO][ACOES_PREVENTIVAS][OWNER]", ownerError.code);
            return NextResponse.json(
              { ok: false, error: "Não foi possível validar o animal selecionado." },
              { status: 500 }
            );
          }
          if (!ownedAnimal) {
            return NextResponse.json(
              { ok: false, error: "O animal selecionado não pertence a esta fazenda." },
              { status: 404 }
            );
          }
        }

        const safeSnapshot =
          rawSnapshot && typeof rawSnapshot === "object" && !Array.isArray(rawSnapshot)
            ? rawSnapshot
            : {};
        const now = new Date().toISOString();
        const initialHistory = [{
          event: "acao_criada",
          status: "pendente",
          actor_id: user.id,
          at: now,
        }];

        const { data: createdAction, error: insertError } = await adminDb
          .from("rebanho_acoes_preventivas")
          .insert({
            user_id: user.id,
            animal_id: animalId,
            alert_id: alertId,
            alert_title: alertTitle,
            alert_message: alertMessage,
            alert_level: alertLevel,
            alert_source: "nura_rebanho",
            rule_id: asTrimmedText(body.rule_id, 120),
            rule_version: asTrimmedText(body.rule_version, 80),
            alert_snapshot: safeSnapshot,
            titulo: title,
            descricao: description,
            responsavel: responsible,
            prazo: dueDate,
            prioridade: priority,
            status: "pendente",
            created_by: user.id,
            updated_by: user.id,
            historico: initialHistory,
            created_at: now,
            updated_at: now,
          })
          .select(
            "id,animal_id,alert_id,alert_title,alert_message,alert_level,titulo,descricao,responsavel,prazo,prioridade,status,historico,created_at,updated_at"
          )
          .single();

        if (insertError) {
          console.error("[REBANHO][ACOES_PREVENTIVAS][INSERT]", insertError.code);
          return NextResponse.json(
            { ok: false, error: "Não foi possível criar a ação preventiva." },
            { status: 500 }
          );
        }

        return NextResponse.json(
          {
            ok: true,
            message: "Ação preventiva criada.",
            data: createdAction,
          },
          { status: 201, headers: { "Cache-Control": "private, no-store" } }
        );
      }

      const actionId = String(body.id ?? "").trim();
      if (!isUuid(actionId)) {
        return NextResponse.json(
          { ok: false, error: "ID da ação preventiva inválido." },
          { status: 400 }
        );
      }

      const { data: currentAction, error: currentError } = await adminDb
        .from("rebanho_acoes_preventivas")
        .select(
          "id,status,prazo,prioridade,responsavel,descricao,conclusao_observacao,evidencia_texto,evidencia_url,historico,started_at,completed_at,cancelled_at,updated_at"
        )
        .eq("id", actionId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (currentError) {
        console.error("[REBANHO][ACOES_PREVENTIVAS][CURRENT]", currentError.code);
        return NextResponse.json(
          { ok: false, error: "Não foi possível carregar a ação preventiva." },
          { status: 500 }
        );
      }
      if (!currentAction) {
        return NextResponse.json(
          { ok: false, error: "Ação preventiva não encontrada nesta fazenda." },
          { status: 404 }
        );
      }
      if (!isPreventiveActionStatus(currentAction.status)) {
        return NextResponse.json(
          { ok: false, error: "A situação atual da ação é inválida." },
          { status: 409 }
        );
      }
      if (currentAction.status === "concluida" || currentAction.status === "cancelada") {
        return NextResponse.json(
          { ok: false, error: "Ações concluídas ou canceladas não podem ser reabertas nesta versão." },
          { status: 409 }
        );
      }

      const requestedStatus = body.status;
      if (requestedStatus !== undefined && !isPreventiveActionStatus(requestedStatus)) {
        return NextResponse.json(
          { ok: false, error: "Situação da ação inválida." },
          { status: 400 }
        );
      }
      const nextStatus = requestedStatus as PreventiveActionStatus | undefined;
      if (
        nextStatus &&
        nextStatus !== currentAction.status &&
        !PREVENTIVE_ACTION_TRANSITIONS[currentAction.status as PreventiveActionStatus].includes(nextStatus)
      ) {
        return NextResponse.json(
          { ok: false, error: "Transição de situação não permitida." },
          { status: 409 }
        );
      }

      const nextDueDate = body.prazo === undefined
        ? currentAction.prazo
        : body.prazo === null || body.prazo === ""
          ? null
          : body.prazo;
      if (nextDueDate !== null && !isValidDateOnly(nextDueDate)) {
        return NextResponse.json(
          { ok: false, error: "Prazo inválido." },
          { status: 400 }
        );
      }

      const nextPriority = body.prioridade === undefined
        ? currentAction.prioridade
        : body.prioridade;
      if (!isPreventiveActionPriority(nextPriority)) {
        return NextResponse.json(
          { ok: false, error: "Prioridade inválida." },
          { status: 400 }
        );
      }

      const nextResponsible = body.responsavel === undefined
        ? currentAction.responsavel
        : asTrimmedText(body.responsavel, 180);
      if (!nextResponsible) {
        return NextResponse.json(
          { ok: false, error: "Informe o responsável pela ação." },
          { status: 400 }
        );
      }

      const nextDescription = body.descricao === undefined
        ? currentAction.descricao
        : asTrimmedText(body.descricao, 2000) ?? currentAction.descricao;
      const nextEvidenceText = body.evidencia_texto === undefined
        ? currentAction.evidencia_texto
        : asTrimmedText(body.evidencia_texto, 2000);
      const nextEvidenceUrl = body.evidencia_url === undefined
        ? currentAction.evidencia_url
        : body.evidencia_url === null || body.evidencia_url === ""
          ? null
          : body.evidencia_url;
      if (nextEvidenceUrl !== null && !isSafeEvidenceUrl(nextEvidenceUrl)) {
        return NextResponse.json(
          { ok: false, error: "A evidência deve usar um endereço HTTPS válido." },
          { status: 400 }
        );
      }

      const nextConclusionNote = body.conclusao_observacao === undefined
        ? currentAction.conclusao_observacao
        : asTrimmedText(body.conclusao_observacao, 2000);

      if (
        nextStatus === "concluida" &&
        !nextEvidenceText &&
        !nextEvidenceUrl &&
        !nextConclusionNote
      ) {
        return NextResponse.json(
          { ok: false, error: "Registre a evidência ou observação da conclusão." },
          { status: 400 }
        );
      }
      if (nextStatus === "cancelada" && !nextConclusionNote) {
        return NextResponse.json(
          { ok: false, error: "Informe o motivo do cancelamento." },
          { status: 400 }
        );
      }

      const now = new Date().toISOString();
      const historyEvent: Record<string, unknown> = {
        event: "acao_atualizada",
        actor_id: user.id,
        at: now,
      };
      if (nextStatus && nextStatus !== currentAction.status) {
        historyEvent.from_status = currentAction.status;
        historyEvent.to_status = nextStatus;
      }
      const changedFields: Record<string, { before: unknown; after: unknown }> = {};
      if (nextDueDate !== currentAction.prazo) {
        changedFields.prazo = { before: currentAction.prazo, after: nextDueDate };
      }
      if (nextPriority !== currentAction.prioridade) {
        changedFields.prioridade = { before: currentAction.prioridade, after: nextPriority };
      }
      if (nextResponsible !== currentAction.responsavel) {
        changedFields.responsavel = { before: currentAction.responsavel, after: nextResponsible };
      }
      if (nextDescription !== currentAction.descricao) {
        changedFields.descricao = { before: currentAction.descricao, after: nextDescription };
      }
      if (Object.keys(changedFields).length > 0) {
        historyEvent.changes = changedFields;
      }
      const nextHistory = appendPreventiveActionHistory(currentAction.historico, historyEvent);
      const updatePayload: Record<string, unknown> = {
        prazo: nextDueDate,
        prioridade: nextPriority,
        responsavel: nextResponsible,
        descricao: nextDescription,
        conclusao_observacao: nextConclusionNote,
        evidencia_texto: nextEvidenceText,
        evidencia_url: nextEvidenceUrl,
        updated_by: user.id,
        updated_at: now,
        historico: nextHistory,
      };

      if (nextStatus) updatePayload.status = nextStatus;
      if (nextStatus === "em_andamento" && !currentAction.started_at) {
        updatePayload.started_at = now;
      }
      if (nextStatus === "concluida") updatePayload.completed_at = now;
      if (nextStatus === "cancelada") updatePayload.cancelled_at = now;

      const { data: updatedAction, error: updateError } = await adminDb
        .from("rebanho_acoes_preventivas")
        .update(updatePayload)
        .eq("id", actionId)
        .eq("user_id", user.id)
        .eq("updated_at", currentAction.updated_at)
        .select(
          "id,animal_id,alert_id,alert_title,alert_message,alert_level,titulo,descricao,responsavel,prazo,prioridade,status,conclusao_observacao,evidencia_texto,evidencia_url,historico,started_at,completed_at,cancelled_at,created_at,updated_at"
        )
        .maybeSingle();

      if (updateError) {
        console.error("[REBANHO][ACOES_PREVENTIVAS][UPDATE]", updateError.code);
        return NextResponse.json(
          { ok: false, error: "Não foi possível atualizar a ação preventiva." },
          { status: 500 }
        );
      }
      if (!updatedAction) {
        return NextResponse.json(
          { ok: false, error: "A ação foi atualizada em outra sessão. Atualize a lista e tente novamente." },
          { status: 409 }
        );
      }

      return NextResponse.json(
        { ok: true, message: "Ação preventiva atualizada.", data: updatedAction },
        { status: 200, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    // Ações preventivas usam a mesma API operacional e a sessão do titular.
    // O cliente administrativo só é criado no servidor, depois da autorização,
    // e cada leitura/gravação é restringida por user_id + animal_id.
    if (body?.action === "atualizar_nascimento") {
      const animalId = String(body.animal_id ?? "").trim();
      const rawBirthDate = body.data_nascimento;
      const birthDate = rawBirthDate === null || rawBirthDate === "" ? null : rawBirthDate;

      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(animalId)) {
        return NextResponse.json({ ok: false, error: "ID do animal inválido." }, { status: 400 });
      }
      if (birthDate !== null && !isValidDateOnly(birthDate)) {
        return NextResponse.json({ ok: false, error: "Data de nascimento inválida." }, { status: 400 });
      }
      if (typeof birthDate === "string" && birthDate > currentDateOnlyInBrazil()) {
        return NextResponse.json({ ok: false, error: "A data de nascimento não pode estar no futuro." }, { status: 400 });
      }

      const adminDb = createAdminDataClient();
      const { data, error } = await adminDb
        .from("animais")
        .update({ data_nascimento: birthDate })
        .eq("id", animalId)
        .eq("user_id", user.id)
        .select("id,brinco,data_nascimento")
        .maybeSingle();

      if (error) {
        console.error("[REBANHO][NASCIMENTO]", error.code);
        return NextResponse.json({ ok: false, error: "Não foi possível atualizar o nascimento." }, { status: 500 });
      }
      if (!data) {
        return NextResponse.json({ ok: false, error: "Animal não encontrado nesta fazenda." }, { status: 404 });
      }
      return NextResponse.json({ ok: true, message: "Nascimento atualizado.", data });
    }

    if (body?.action === "registrar_vacinacao") {
      const animalId = String(body.animal_id ?? "").trim();
      const imunogeno = asTrimmedText(body.imunogeno, 180);
      const dataAplicacao = body.data_aplicacao;
      const loteImunogeno = asTrimmedText(body.lote_imunogeno, 120);
      const responsavelTecnico = asTrimmedText(body.responsavel_tecnico, 180);
      const proximaDose = body.proxima_dose === null || body.proxima_dose === "" || body.proxima_dose === undefined
        ? null
        : body.proxima_dose;

      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(animalId)) {
        return NextResponse.json({ ok: false, error: "ID do animal inválido." }, { status: 400 });
      }
      if (!imunogeno) {
        return NextResponse.json({ ok: false, error: "Informe a vacina ou imunógeno aplicado." }, { status: 400 });
      }
      if (!isValidDateOnly(dataAplicacao)) {
        return NextResponse.json({ ok: false, error: "Data de aplicação inválida." }, { status: 400 });
      }
      if (dataAplicacao > currentDateOnlyInBrazil()) {
        return NextResponse.json({ ok: false, error: "A data de aplicação não pode estar no futuro." }, { status: 400 });
      }
      if (proximaDose !== null && (!isValidDateOnly(proximaDose) || proximaDose < dataAplicacao)) {
        return NextResponse.json({ ok: false, error: "Data da próxima dose inválida." }, { status: 400 });
      }

      const adminDb = createAdminDataClient();
      const { data: ownedAnimal, error: ownerError } = await adminDb
        .from("animais")
        .select("id")
        .eq("id", animalId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (ownerError) {
        console.error("[REBANHO][VACINA][OWNER]", ownerError.code);
        return NextResponse.json({ ok: false, error: "Não foi possível validar o animal." }, { status: 500 });
      }
      if (!ownedAnimal) {
        return NextResponse.json({ ok: false, error: "Animal não encontrado nesta fazenda." }, { status: 404 });
      }

      const descricao = asTrimmedText(body.descricao, 500) || `Aplicação de ${imunogeno}`;
      const { data, error } = await adminDb
        .from("animal_tratamentos")
        .insert({
          animal_id: ownedAnimal.id,
          // O schema de animal_tratamentos aceita o tipo canônico "vacina".
          tipo: "vacina",
          descricao,
          data_aplicacao: dataAplicacao,
          imunogeno,
          lote_imunogeno: loteImunogeno,
          responsavel_tecnico: responsavelTecnico,
          proxima_dose: proximaDose,
        })
        .select("id,animal_id,tipo,descricao,data_aplicacao,imunogeno,lote_imunogeno,responsavel_tecnico,proxima_dose")
        .single();

      if (error) {
        console.error("[REBANHO][VACINA][INSERT]", error.code);
        return NextResponse.json({ ok: false, error: "Não foi possível registrar a vacinação." }, { status: 500 });
      }

      return NextResponse.json({ ok: true, message: "Vacinação registrada no histórico individual.", data }, { status: 201 });
    }

    if (body?.action === "registrar_tratamento" || body?.action === "registrar_evento_sanitario") {
      const isSanitaryEvent = body.action === "registrar_evento_sanitario";
      const animalId = String(body.animal_id ?? "").trim();
      const tipo = normalizeSanitaryType(body.tipo);
      const descricao = asTrimmedText(body.descricao, 500);
      const dataRegistro = isSanitaryEvent ? body.data_evento : body.data_aplicacao;
      const allowedType = isSanitaryEvent
        ? SANITARY_EVENT_TYPES.some((allowed) => allowed === tipo)
        : ANIMAL_TREATMENT_TYPES.some((allowed) => allowed === tipo);

      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(animalId)) {
        return NextResponse.json({ ok: false, error: "ID do animal inválido." }, { status: 400 });
      }
      if (!descricao) {
        return NextResponse.json({ ok: false, error: "Informe a descrição do registro." }, { status: 400 });
      }
      if (!allowedType) {
        return NextResponse.json(
          {
            ok: false,
            error: isSanitaryEvent
              ? "Tipo de ocorrência inválido. Selecione vacinação, vermifugação, exame, tratamento ou mortalidade."
              : "Tipo de tratamento inválido. Selecione medicamento ou manejo.",
          },
          { status: 400 }
        );
      }
      if (!isValidDateOnly(dataRegistro)) {
        return NextResponse.json({ ok: false, error: "Data do registro inválida." }, { status: 400 });
      }
      if (dataRegistro > currentDateOnlyInBrazil()) {
        return NextResponse.json({ ok: false, error: "A data do registro não pode estar no futuro." }, { status: 400 });
      }

      const adminDb = createAdminDataClient();
      const { data: ownedAnimal, error: ownerError } = await adminDb
        .from("animais")
        .select("id")
        .eq("id", animalId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (ownerError) {
        console.error("[REBANHO][SANIDADE][OWNER]", ownerError.code);
        return NextResponse.json({ ok: false, error: "Não foi possível validar o animal." }, { status: 500 });
      }
      if (!ownedAnimal) {
        return NextResponse.json({ ok: false, error: "Animal não encontrado nesta fazenda." }, { status: 404 });
      }

      if (isSanitaryEvent) {
        const { data, error } = await adminDb
          .from("eventos_sanitarios")
          .insert({
            animal_id: ownedAnimal.id,
            tipo,
            descricao,
            data_evento: dataRegistro,
          })
          .select("id,animal_id,tipo,descricao,data_evento")
          .single();

        if (error) {
          console.error("[REBANHO][SANIDADE][EVENT]", error.code);
          return NextResponse.json({ ok: false, error: "Não foi possível registrar a ocorrência sanitária." }, { status: 500 });
        }
        return NextResponse.json({ ok: true, message: "Ocorrência sanitária registrada.", data }, { status: 201 });
      }

      const { data, error } = await adminDb
        .from("animal_tratamentos")
        .insert({
          animal_id: ownedAnimal.id,
          tipo,
          descricao,
          data_aplicacao: dataRegistro,
        })
        .select("id,animal_id,tipo,descricao,data_aplicacao")
        .single();

      if (error) {
        console.error("[REBANHO][SANIDADE][TREATMENT]", error.code);
        return NextResponse.json({ ok: false, error: "Não foi possível registrar o tratamento." }, { status: 500 });
      }
      return NextResponse.json({ ok: true, message: "Tratamento registrado no histórico individual.", data }, { status: 201 });
    }

    const brinco =
      body.brinco ??
      body.brinco_id ??
      null;

    if (!brinco) {
      return NextResponse.json(
        {
          ok: false,
          error: "Brinco é obrigatório",
        },
        { status: 400 }
      );
    }

    const pesoInicial = Number(body.peso_inicial);

    if (!Number.isFinite(pesoInicial)) {
      return NextResponse.json(
        {
          ok: false,
          error: "Peso inicial inválido",
        },
        { status: 400 }
      );
    }

    // Somente colunas existentes na entidade canônica "animais".
    // user_id vem exclusivamente da sessão autenticada.
    const dataNascimento = body.data_nascimento === undefined || body.data_nascimento === null || body.data_nascimento === ""
      ? null
      : body.data_nascimento;
    if (dataNascimento !== null && !isValidDateOnly(dataNascimento)) {
      return NextResponse.json({ ok: false, error: "Data de nascimento inválida." }, { status: 400 });
    }
    if (typeof dataNascimento === "string" && dataNascimento > currentDateOnlyInBrazil()) {
      return NextResponse.json({ ok: false, error: "A data de nascimento não pode estar no futuro." }, { status: 400 });
    }

    const payload = {
      user_id: user.id,
      brinco,
      lote: body.lote || null,
      sexo: body.sexo || null,
      raca: body.raca || null,
      peso_entrada: pesoInicial,
      data_nascimento: dataNascimento,
    };

    const { data, error } = await supabase
      .from("animais")
      .insert([payload])
      .select(
        `
        id,
        user_id,
        brinco,
        lote,
        sexo,
        raca,
        peso_entrada,
        peso_atual,
        gmd,
        data_vacina,
        data_nascimento,
        piquete_atual,
        criado_em
        `
      )
      .single();

    if (error) {
      console.error("Erro Supabase cadastrar animal:", error);

      return NextResponse.json(
        {
          ok: false,
          error: error.message,
        },
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        message: "Animal cadastrado com sucesso",
        data,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Erro inesperado ao cadastrar animal:", err);

    return NextResponse.json(
      {
        ok: false,
        error: "Erro interno ao cadastrar animal",
      },
      { status: 500 }
    );
  }
}

