import { NextRequest, NextResponse } from "next/server";
import { getPiqueteContext } from "../_lib";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function failure(message: string, status = 400) {
  return NextResponse.json(
    { ok: false, error: message },
    { status }
  );
}

function response(data: any, status = 200) {
  return NextResponse.json(
    { ok: status < 400, data },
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

function getId(req: NextRequest) {
  return req.nextUrl.pathname.split("/").filter(Boolean).pop() ?? "";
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
    const id = getId(req);

    if (!id) return failure("Identificador inválido.");

    const context = await getPiqueteContext(
      req,
      req.nextUrl.searchParams.get("user_id")
    );

    if (context.ok === false) {
      return failure(context.error, context.status);
    }

    const { data, error } = await context.db
      .from("piquetes")
      .select("*")
      .eq("id", id)
      .eq("user_id", context.userId)
      .maybeSingle();

    if (error) {
      console.error("[Piquetes GET ID]", error);
      return failure("Não foi possível consultar o piquete.", 500);
    }

    if (!data) return failure("Piquete não encontrado.", 404);

    return response(data);
  } catch (error) {
    console.error("[Piquetes GET ID]", error);
    return failure("Erro interno ao consultar piquete.", 500);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const id = getId(req);

    if (!id) return failure("Identificador inválido.");

    const body = await req.json();
    const context = await getPiqueteContext(
      req,
      typeof body?.user_id === "string" ? body.user_id : null
    );

    if (context.ok === false) {
      return failure(context.error, context.status);
    }

    const { data: atual, error: consultaError } = await context.db
      .from("piquetes")
      .select("id,pastagem_id,numero")
      .eq("id", id)
      .eq("user_id", context.userId)
      .maybeSingle();

    if (consultaError) {
      console.error("[Piquetes PUT/Consulta]", consultaError);
      return failure("Não foi possível consultar o piquete.", 500);
    }

    if (!atual) return failure("Piquete não encontrado.", 404);

    const updates: Record<string, unknown> = {};

    const pastagemId = Object.prototype.hasOwnProperty.call(body, "pastagem_id")
      ? String(body.pastagem_id ?? "").trim()
      : String(atual.pastagem_id ?? "").trim();

    const numero = Object.prototype.hasOwnProperty.call(body, "numero")
      ? optionalNumber(body.numero)
      : optionalNumber(atual.numero);

    if (!pastagemId) {
      return failure("O vínculo com uma pastagem é obrigatório.");
    }

    if (
      numero === null ||
      !Number.isInteger(numero) ||
      numero <= 0
    ) {
      return failure("O número do piquete deve ser positivo.");
    }

    const belongsToUser = await validatePastagem(
      context.db,
      context.userId,
      pastagemId
    );

    if (!belongsToUser) {
      return failure("A pastagem selecionada não pertence à sua conta.", 403);
    }

    if (Object.prototype.hasOwnProperty.call(body, "nome")) {
      const nome = String(body.nome ?? "").trim();

      if (!nome || nome.length > 120) {
        return failure("Informe um nome válido.");
      }

      updates.nome = nome;
    }

    if (Object.prototype.hasOwnProperty.call(body, "area_ha")) {
      const area = optionalNumber(body.area_ha);

      if (area === null || !Number.isFinite(area) || area <= 0) {
        return failure("A área deve ser maior que zero.");
      }

      updates.area_ha = area;
    }

    if (Object.prototype.hasOwnProperty.call(body, "tipo_pasto")) {
      updates.tipo_pasto = String(body.tipo_pasto ?? "").trim() || null;
    }

    if (Object.prototype.hasOwnProperty.call(body, "capacidade_ua")) {
      const capacidade = optionalNumber(body.capacidade_ua);

      if (
        capacidade !== null &&
        (!Number.isFinite(capacidade) || capacidade < 0)
      ) {
        return failure("Capacidade em UA inválida.");
      }

      updates.capacidade_ua = capacidade;
    }

    if (Object.prototype.hasOwnProperty.call(body, "status")) {
      updates.status = String(body.status ?? "").trim() || "disponivel";
    }

    if (Object.prototype.hasOwnProperty.call(body, "pastagem_id")) {
      updates.pastagem_id = pastagemId;
    }

    if (Object.prototype.hasOwnProperty.call(body, "numero")) {
      updates.numero = numero;
    }

    if (Object.keys(updates).length === 0) {
      return failure("Nenhum campo válido foi enviado.");
    }

    const { data, error } = await context.db
      .from("piquetes")
      .update(updates)
      .eq("id", id)
      .eq("user_id", context.userId)
      .select("*")
      .single();

    if (error) {
      console.error("[Piquetes PUT]", error);

      if (error.code === "23505") {
        return failure(
          "Esse número já está cadastrado nessa pastagem.",
          409
        );
      }

      return failure("Não foi possível atualizar o piquete.", 500);
    }

    return response(data);
  } catch (error) {
    console.error("[Piquetes PUT]", error);
    return failure("Erro interno ao atualizar piquete.", 500);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = getId(req);

    if (!id) return failure("Identificador inválido.");

    const context = await getPiqueteContext(
      req,
      req.nextUrl.searchParams.get("user_id")
    );

    if (context.ok === false) {
      return failure(context.error, context.status);
    }

    const { data, error } = await context.db
      .from("piquetes")
      .delete()
      .eq("id", id)
      .eq("user_id", context.userId)
      .select("id")
      .maybeSingle();

    if (error) {
      console.error("[Piquetes DELETE]", error);

      if (error.code === "23503") {
        return failure(
          "Este piquete possui movimentações vinculadas e não pode ser excluído.",
          409
        );
      }

      return failure("Não foi possível excluir o piquete.", 500);
    }

    if (!data) return failure("Piquete não encontrado.", 404);

    return response({ id: data.id, removido: true });
  } catch (error) {
    console.error("[Piquetes DELETE]", error);
    return failure("Erro interno ao excluir piquete.", 500);
  }
}