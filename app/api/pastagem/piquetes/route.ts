import { NextRequest, NextResponse } from "next/server";
import { getPiqueteContext } from "./_lib";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAGE_SIZE = 1000;

function response(data: any, status = 200) {
  return NextResponse.json(
    { ok: status < 400, data },
    { status }
  );
}

function failure(message: string, status = 400) {
  return NextResponse.json(
    { ok: false, error: message },
    { status }
  );
}

function optionalNumber(value: unknown): number | null {
  if (value === undefined || value === null || value === "") {
    return null;
  }

  const n = Number(value);
  return Number.isFinite(n) ? n : NaN;
}

// Paginação completa: não impõe limite artificial de piquetes.
async function readAll(queryFactory: () => any) {
  const rows: any[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await queryFactory()
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      return { data: null, error };
    }

    const page = data ?? [];
    rows.push(...page);

    if (page.length < PAGE_SIZE) break;

    offset += PAGE_SIZE;
  }

  return { data: rows, error: null };
}

async function validatePastagem(
  db: any,
  userId: string,
  pastagemId: string
) {
  const { data, error } = await db
    .from("pastagem")
    .select("id")
    .eq("id", pastagemId)
    .eq("user_id", userId)
    .maybeSingle();

  return !error && !!data;
}

export async function GET(req: NextRequest) {
  try {
    const context = await getPiqueteContext(req);

    if (context.ok === false) {
      return failure(context.error, context.status);
    }

    const piquetesResult = await readAll(() =>
      context.db
        .from("piquetes")
        .select("*")
        .eq("user_id", context.userId)
        .order("nome", { ascending: true })
        .order("id", { ascending: true })
    );

    if (piquetesResult.error) {
      console.error("[Piquetes GET]", piquetesResult.error);
      return failure("Não foi possível carregar os piquetes.", 500);
    }

    const pastagensResult = await readAll(() =>
      context.db
        .from("pastagem")
        .select("id,nome,tipo_forragem,area,latitude,longitude,estado,municipio,qualidade_solo,capacidade_suporte")
        .eq("user_id", context.userId)
        .order("nome", { ascending: true })
        .order("id", { ascending: true })
    );

    if (pastagensResult.error) {
      console.error("[Pastagens GET]", pastagensResult.error);
      return failure("Não foi possível carregar as pastagens.", 500);
    }

    let origins: Record<string,number> | null = null;
    if (context.canReadFinishing && req.nextUrl.searchParams.get("nura") === "1") {
      try {
        const result = await readAll(() => context.db.from("engorda_animais")
          .select("animal_id,piquete_origem_id").eq("user_id",context.userId)
          .is("data_saida",null).not("piquete_origem_id","is",null).order("id"));
        if (!result.error) {
          const distinct = new Map<string,Set<string>>();
          for (const row of result.data ?? []) {
            if (!row.animal_id || !row.piquete_origem_id) continue;
            const set = distinct.get(row.piquete_origem_id) ?? new Set<string>();
            set.add(row.animal_id);
            distinct.set(row.piquete_origem_id,set);
          }
          origins = Object.fromEntries((piquetesResult.data ?? []).map(q => [q.id, distinct.get(q.id)?.size ?? 0]));
        }
      } catch { origins = null; }
    }
    return response({
      ...(context.canReadFinishing && req.nextUrl.searchParams.get("nura") === "1" ? {origins} : {}),
      piquetes: piquetesResult.data ?? [],
      pastagens: pastagensResult.data ?? [],
      total: piquetesResult.data?.length ?? 0,
    });
  } catch (error) {
    console.error("[Piquetes GET]", error);
    return failure("Erro interno ao consultar piquetes.", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const context = await getPiqueteContext(req);

    if (context.ok === false) {
      return failure(context.error, context.status);
    }

    const body = await req.json();

    const nome = String(body?.nome ?? "").trim();
    const pastagemId = String(body?.pastagem_id ?? "").trim();
    const areaHa = optionalNumber(body?.area_ha ?? body?.area);
    const capacidadeUa = optionalNumber(body?.capacidade_ua);
    const numero = optionalNumber(body?.numero);

    if (!nome || nome.length > 120) {
      return failure("Informe um nome válido para o piquete.");
    }

    if (!pastagemId) {
      return failure("Selecione a pastagem à qual o piquete pertence.");
    }

    if (
      numero === null ||
      !Number.isInteger(numero) ||
      numero <= 0
    ) {
      return failure("Informe um número inteiro positivo para o piquete.");
    }

    if (
      areaHa === null ||
      !Number.isFinite(areaHa) ||
      areaHa <= 0
    ) {
      return failure("A área deve ser maior que zero.");
    }

    if (
      capacidadeUa !== null &&
      (!Number.isFinite(capacidadeUa) || capacidadeUa < 0)
    ) {
      return failure("Capacidade em UA inválida.");
    }

    const belongsToUser = await validatePastagem(
      context.db,
      context.userId,
      pastagemId
    );

    if (!belongsToUser) {
      return failure("A pastagem selecionada não pertence à sua conta.", 403);
    }

    const payload = {
      user_id: context.userId,
      pastagem_id: pastagemId,
      numero,
      nome,
      area_ha: areaHa,
      tipo_pasto:
        String(body?.tipo_pasto ?? body?.tipo_forragem ?? "").trim() || null,
      capacidade_ua: capacidadeUa,
      status: String(body?.status ?? "disponivel").trim() || "disponivel",
    };

    const { data, error } = await context.db
      .from("piquetes")
      .insert(payload)
      .select("*")
      .single();

    if (error) {
      console.error("[Piquetes POST]", error);

      if (error.code === "23505") {
        return failure(
          "Esse número já está cadastrado nessa pastagem.",
          409
        );
      }

      return failure("Não foi possível cadastrar o piquete.", 500);
    }

    return response(data, 201);
  } catch (error) {
    console.error("[Piquetes POST]", error);
    return failure("Erro interno ao cadastrar piquete.", 500);
  }
}