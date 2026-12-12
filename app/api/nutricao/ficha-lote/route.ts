import { getNutricaoContext, nutricaoJson } from "../_lib";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SEXOS = ["machos_inteiros", "machos_castrados", "femeas", "misto"] as const;

class ValidationError extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function textoOpcional(value: unknown, field: string, max = 160): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || value.trim().length > max) {
    throw new ValidationError(`Campo inválido: ${field}.`);
  }
  return value.trim() || null;
}

function numeroOpcional(
  value: unknown,
  field: string,
  min: number,
  max: number,
  integer = false
): number | null {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  if (
    !Number.isFinite(parsed) ||
    parsed < min ||
    parsed > max ||
    (integer && !Number.isInteger(parsed))
  ) {
    throw new ValidationError(`Valor inválido: ${field}.`);
  }
  return parsed;
}

function dataValida(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ValidationError("Data de referência inválida.");
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new ValidationError("Data de referência inválida.");
  }
  return value;
}

export async function GET() {
  const auth = await getNutricaoContext(new Request("http://localhost/api/nutricao/ficha-lote"));
  if (auth.ok === false) return auth.response;

  try {
    const { db, userId } = auth.context;
    const { data: lotes, error: lotesError } = await db
      .from("engorda")
      .select("id,lote,peso_inicial,peso_final,data_inicio,data_fim")
      .eq("user_id", userId)
      .order("data_inicio", { ascending: false })
      .limit(200);

    if (lotesError) {
      console.error("[NUTRICAO][FICHA][LOTES]", lotesError.code);
      return nutricaoJson({ ok: false, error: "Não foi possível consultar os lotes." }, 500);
    }

    const lotIds = (lotes ?? []).map((row: { id: string }) => row.id);
    const { data: fichas, error: fichasError } = lotIds.length
      ? await db
          .from("engorda_fichas_zootecnicas")
          .select("*")
          .eq("user_id", userId)
          .in("engorda_id", lotIds)
          .order("data_referencia", { ascending: false })
          .order("criado_em", { ascending: false })
          .limit(500)
      : { data: [], error: null };

    if (fichasError) {
      console.error("[NUTRICAO][FICHA][HISTORY]", fichasError.code);
      return nutricaoJson({ ok: false, error: "Não foi possível consultar as fichas." }, 500);
    }

    return nutricaoJson({ ok: true, data: { lotes: lotes ?? [], fichas: fichas ?? [] } });
  } catch (error) {
    console.error("[NUTRICAO][FICHA][GET]", error);
    return nutricaoJson({ ok: false, error: "Erro interno ao consultar ficha zootécnica." }, 500);
  }
}

export async function POST(request: Request) {
  const auth = await getNutricaoContext(request);
  if (auth.ok === false) return auth.response;

  try {
    const body = await request.json().catch(() => null);
    if (!isRecord(body) || typeof body.engorda_id !== "string" || !UUID.test(body.engorda_id)) {
      return nutricaoJson({ ok: false, error: "Informe um lote válido de Engorda." }, 400);
    }

    const { db, userId } = auth.context;
    const { data: lot, error: lotError } = await db
      .from("engorda")
      .select("id")
      .eq("id", body.engorda_id)
      .eq("user_id", userId)
      .maybeSingle();

    if (lotError) throw new Error("Falha ao validar titularidade do lote.");
    if (!lot) return nutricaoJson({ ok: false, error: "Lote não encontrado para este usuário." }, 404);

    const forragemAnaliseId =
      body.forragem_analise_id === undefined || body.forragem_analise_id === null || body.forragem_analise_id === ""
        ? null
        : body.forragem_analise_id;

    if (forragemAnaliseId !== null) {
      if (typeof forragemAnaliseId !== "string" || !UUID.test(forragemAnaliseId)) {
        throw new ValidationError("Análise de forragem inválida.");
      }
      const { data: analysis, error: analysisError } = await db
        .from("nutricao_analises")
        .select("id")
        .eq("id", forragemAnaliseId)
        .eq("owner_id", userId)
        .eq("engorda_id", body.engorda_id)
        .maybeSingle();
      if (analysisError) throw new Error("Falha ao validar a análise vinculada.");
      if (!analysis) throw new ValidationError("A análise de forragem não pertence a este lote.");
    }

    const payload = {
      user_id: userId,
      engorda_id: body.engorda_id,
      data_referencia: body.data_referencia ? dataValida(body.data_referencia) : new Date().toISOString().slice(0, 10),
      quantidade_animais: numeroOpcional(body.quantidade_animais, "quantidade_animais", 1, 1000000, true),
      peso_medio_kg: numeroOpcional(body.peso_medio_kg, "peso_medio_kg", 1, 2000),
      raca_grupo_genetico: textoOpcional(body.raca_grupo_genetico, "raca_grupo_genetico"),
      categoria_sexual: textoOpcional(body.categoria_sexual, "categoria_sexual", 40),
      idade_media_meses: numeroOpcional(body.idade_media_meses, "idade_media_meses", 0, 600),
      sistema_producao: textoOpcional(body.sistema_producao, "sistema_producao", 100),
      objetivo: textoOpcional(body.objetivo, "objetivo"),
      gmd_desejado_kg_dia: numeroOpcional(body.gmd_desejado_kg_dia, "gmd_desejado_kg_dia", 0, 5),
      forragem_base: textoOpcional(body.forragem_base, "forragem_base"),
      forragem_analise_id: forragemAnaliseId,
      observacoes: textoOpcional(body.observacoes, "observacoes", 2000),
    };

    if (
      payload.categoria_sexual !== null &&
      !SEXOS.includes(payload.categoria_sexual as (typeof SEXOS)[number])
    ) {
      throw new ValidationError("Categoria sexual inválida.");
    }

    if (Object.entries(payload).every(([key, value]) =>
      ["user_id", "engorda_id", "data_referencia"].includes(key) || value === null
    )) {
      throw new ValidationError("Informe ao menos um dado zootécnico para salvar a ficha.");
    }

    const { data, error } = await db
      .from("engorda_fichas_zootecnicas")
      .insert(payload)
      .select("*")
      .single();

    if (error) {
      console.error("[NUTRICAO][FICHA][POST]", error.code);
      return nutricaoJson({ ok: false, error: "Não foi possível registrar a ficha." }, 500);
    }

    return nutricaoJson({ ok: true, data }, 201);
  } catch (error) {
    if (error instanceof ValidationError) {
      return nutricaoJson({ ok: false, error: error.message }, 400);
    }
    console.error("[NUTRICAO][FICHA][POST][INTERNAL]", error);
    return nutricaoJson({ ok: false, error: "Erro interno ao salvar ficha zootécnica." }, 500);
  }
}
