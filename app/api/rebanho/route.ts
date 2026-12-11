import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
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
      if (typeof birthDate === "string" && birthDate > new Date().toISOString().slice(0, 10)) {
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
      if (dataAplicacao > new Date().toISOString().slice(0, 10)) {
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
          // Contrato do banco: animal_tratamentos.tipo aceita "vacina".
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
      const tipo = asTrimmedText(body.tipo, 120);
      const descricao = asTrimmedText(body.descricao, 500);
      const dataRegistro = isSanitaryEvent ? body.data_evento : body.data_aplicacao;

      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(animalId)) {
        return NextResponse.json({ ok: false, error: "ID do animal inválido." }, { status: 400 });
      }
      if (!tipo || !descricao) {
        return NextResponse.json({ ok: false, error: "Informe o tipo e a descrição do registro." }, { status: 400 });
      }

      const tipoNormalizado = tipo.toLocaleLowerCase("pt-BR");
      const tiposPermitidos = isSanitaryEvent
        ? ["vacinacao", "vermifugacao", "exame", "tratamento", "mortalidade"]
        : ["vacina", "medicamento", "manejo"];

      if (!tiposPermitidos.includes(tipoNormalizado)) {
        return NextResponse.json(
          {
            ok: false,
            error: "Tipo de registro não permitido.",
            allowed_types: tiposPermitidos,
          },
          { status: 400 }
        );
      }

      if (!isValidDateOnly(dataRegistro)) {
        return NextResponse.json({ ok: false, error: "Data do registro inválida." }, { status: 400 });
      }
      if (dataRegistro > new Date().toISOString().slice(0, 10)) {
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
            tipo: tipoNormalizado,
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
          tipo: tipoNormalizado,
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
    if (typeof dataNascimento === "string" && dataNascimento > new Date().toISOString().slice(0, 10)) {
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

    // A sessão e o plano já foram validados acima. Como a tabela
    // permite leitura via RLS mas não possui política INSERT para authenticated,
    // a gravação usa Service Role somente no servidor, com user_id fixado
    // pela identidade autenticada (nunca pelo payload do navegador).
    const adminDb = createAdminDataClient();
    const { data, error } = await adminDb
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

