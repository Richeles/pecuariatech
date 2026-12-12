import { getNutricaoContext, nutricaoJson } from "../_lib";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIPOS = ["suplemento", "concentrado", "volumoso", "forragem", "silagem", "pastagem", "outro"] as const;
const ORIGENS = ["laboratorio", "garantia_fabricante", "tabela_referencia", "informado"] as const;
const BASES = ["materia_seca", "materia_natural"] as const;
const NUTRIENTES = [
  "materia_seca_percent",
  "proteina_bruta_percent",
  "fdn_percent",
  "fda_percent",
  "extrato_etereo_percent",
  "materia_mineral_percent",
  "ndt_percent",
  "energia_mcal_kg",
  "calcio_percent",
  "fosforo_percent",
  "sodio_percent",
  "enxofre_percent",
] as const;

class ValidationError extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionalUuid(value: unknown, field: string): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || !UUID.test(value)) {
    throw new ValidationError(`Identificador inválido: ${field}.`);
  }
  return value;
}

function requiredText(value: unknown, field: string, max: number): string {
  if (typeof value !== "string" || value.trim().length < 2 || value.trim().length > max) {
    throw new ValidationError(`Informe ${field} (máximo de ${max} caracteres).`);
  }
  return value.trim();
}

function optionalText(value: unknown, field: string, max: number): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || value.trim().length > max) {
    throw new ValidationError(`Campo inválido: ${field}.`);
  }
  return value.trim() || null;
}

function requiredDate(value: unknown, field: string): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ValidationError(`Data inválida: ${field}.`);
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new ValidationError(`Data inválida: ${field}.`);
  }
  return value;
}

function optionalNumeric(value: unknown, field: string, max: number): number | null {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > max) {
    throw new ValidationError(`Valor inválido: ${field}.`);
  }
  return parsed;
}

async function ensureOwned(
  db: any,
  userId: string,
  table: "nutricao_itens" | "engorda" | "piquetes",
  id: string | null
) {
  if (!id) return;
  const ownerColumn = table === "nutricao_itens" ? "owner_id" : "user_id";
  const { data, error } = await db
    .from(table)
    .select("id")
    .eq("id", id)
    .eq(ownerColumn, userId)
    .maybeSingle();

  if (error) throw new Error(`Falha ao validar vínculo de ${table}.`);
  if (!data) throw new ValidationError(`O vínculo informado em ${table} não pertence ao usuário.`);
}

export async function GET(request: Request) {
  const auth = await getNutricaoContext(request);
  if (auth.ok === false) return auth.response;

  try {
    const { db, userId } = auth.context;
    const params = new URL(request.url).searchParams;
    const engordaId = optionalUuid(params.get("engorda_id"), "engorda_id");
    const itemId = optionalUuid(params.get("item_id"), "item_id");
    const piqueteId = optionalUuid(params.get("piquete_id"), "piquete_id");
    const limitRaw = Number(params.get("limit") ?? 100);

    if (!Number.isInteger(limitRaw) || limitRaw < 1) {
      return nutricaoJson({ ok: false, error: "Limite inválido." }, 400);
    }

    let query = db
      .from("nutricao_analises")
      .select("*")
      .eq("owner_id", userId)
      .order("data_coleta", { ascending: false })
      .order("criado_em", { ascending: false })
      .limit(Math.min(limitRaw, 200));

    if (engordaId) query = query.eq("engorda_id", engordaId);
    if (itemId) query = query.eq("item_id", itemId);
    if (piqueteId) query = query.eq("piquete_id", piqueteId);

    const { data, error } = await query;
    if (error) {
      console.error("[NUTRICAO][ANALISES][GET]", error.code);
      return nutricaoJson({ ok: false, error: "Falha ao consultar análises." }, 500);
    }

    return nutricaoJson({ ok: true, data: data ?? [] });
  } catch (error) {
    if (error instanceof ValidationError) {
      return nutricaoJson({ ok: false, error: error.message }, 400);
    }
    console.error("[NUTRICAO][ANALISES][GET][INTERNAL]", error);
    return nutricaoJson({ ok: false, error: "Erro interno ao consultar análises." }, 500);
  }
}

export async function POST(request: Request) {
  const auth = await getNutricaoContext(request);
  if (auth.ok === false) return auth.response;

  try {
    const body = await request.json().catch(() => null);
    if (!isRecord(body)) {
      return nutricaoJson({ ok: false, error: "Corpo inválido." }, 400);
    }

    const { db, userId } = auth.context;
    const engordaId = optionalUuid(body.engorda_id, "engorda_id");
    const itemId = optionalUuid(body.item_id, "item_id");
    const piqueteId = optionalUuid(body.piquete_id, "piquete_id");

    if (!engordaId && !itemId && !piqueteId) {
      throw new ValidationError("Vincule a análise a um lote, item nutricional ou piquete.");
    }

    await Promise.all([
      ensureOwned(db, userId, "engorda", engordaId),
      ensureOwned(db, userId, "nutricao_itens", itemId),
      ensureOwned(db, userId, "piquetes", piqueteId),
    ]);

    const tipoAmostra = requiredText(body.tipo_amostra, "tipo de amostra", 40);
    const origemDado = requiredText(body.origem_dado, "origem do dado", 40);
    const baseMateria = requiredText(body.base_materia, "base da matéria", 40);

    if (!TIPOS.includes(tipoAmostra as (typeof TIPOS)[number])) {
      throw new ValidationError("Tipo de amostra inválido.");
    }
    if (!ORIGENS.includes(origemDado as (typeof ORIGENS)[number])) {
      throw new ValidationError("Origem da análise inválida.");
    }
    if (!BASES.includes(baseMateria as (typeof BASES)[number])) {
      throw new ValidationError("Base de matéria inválida.");
    }

    const dataColeta = requiredDate(body.data_coleta, "data_coleta");
    const dataAnalise = body.data_analise
      ? requiredDate(body.data_analise, "data_analise")
      : null;

    if (dataAnalise && dataAnalise < dataColeta) {
      throw new ValidationError("A data da análise não pode ser anterior à coleta.");
    }

    const laboratorio = optionalText(body.laboratorio, "laboratorio", 180);
    if (origemDado === "laboratorio" && !laboratorio) {
      throw new ValidationError("Informe o laboratório responsável pela análise.");
    }

    const nutrientValues = Object.fromEntries(
      NUTRIENTES.map((field) => [
        field,
        optionalNumeric(body[field], field, field === "energia_mcal_kg" ? 10 : 100),
      ])
    );

    if (Object.values(nutrientValues).every((value) => value === null)) {
      throw new ValidationError("Informe ao menos um resultado bromatológico ou mineral.");
    }

    const payload = {
      owner_id: userId,
      engorda_id: engordaId,
      item_id: itemId,
      piquete_id: piqueteId,
      identificacao_amostra: optionalText(body.identificacao_amostra, "identificacao_amostra", 120),
      nome_amostra: requiredText(body.nome_amostra, "nome_amostra", 160),
      tipo_amostra: tipoAmostra,
      origem_dado: origemDado,
      base_materia: baseMateria,
      data_coleta: dataColeta,
      data_analise: dataAnalise,
      laboratorio,
      metodo_analitico: optionalText(body.metodo_analitico, "metodo_analitico", 180),
      ...nutrientValues,
      documento_nome: optionalText(body.documento_nome, "documento_nome", 255),
      documento_referencia: optionalText(body.documento_referencia, "documento_referencia", 500),
      observacoes: optionalText(body.observacoes, "observacoes", 2000),
      status_validacao: "pendente",
    };

    const { data, error } = await db
      .from("nutricao_analises")
      .insert(payload)
      .select("*")
      .single();

    if (error) {
      console.error("[NUTRICAO][ANALISES][POST]", error.code);
      return nutricaoJson({ ok: false, error: "Não foi possível registrar a análise." }, 500);
    }

    return nutricaoJson({ ok: true, data }, 201);
  } catch (error) {
    if (error instanceof ValidationError) {
      return nutricaoJson({ ok: false, error: error.message }, 400);
    }
    console.error("[NUTRICAO][ANALISES][POST][INTERNAL]", error);
    return nutricaoJson({ ok: false, error: "Erro interno ao registrar análise." }, 500);
  }
}
