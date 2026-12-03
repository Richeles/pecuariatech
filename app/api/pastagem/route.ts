// app/api/pastagem/route.ts
// PecuariaTech – API Pastagem Premium Ultra Nutricional
// Inclui tipo de pastagem, nutrientes, manejo e silagem

import { NextRequest, NextResponse } from "next/server";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("❌ Supabase env vars missing");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

function respond(data: any, message?: string, status = 200) {
  return NextResponse.json({
    ok: status < 400,
    message: message || (status < 400 ? "Operacao concluida" : "Erro na operacao"),
    data,
    timestamp: new Date().toISOString(),
  }, { status });
}

// GET – Listar piquetes com dados nutricionais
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
    if (authorization.actor !== "admin_master") {
      const benefit = await requireBenefitSSR("pastagem", req);

      if (!benefit.allowed) {
        return respond(null, benefit.reason, benefit.httpStatus);
      }
    }
    const { searchParams } = new URL(req.url);
    const requestedUserId = searchParams.get("user_id");
    const targetUserId =
      authorization.actor === "admin_master"
        ? String(requestedUserId ?? "").trim()
        : authorization.userId;

    if (
      authorization.actor === "admin_master" &&
      (!targetUserId || !UUID_RE.test(targetUserId))
    ) {
      return respond(null, "Selecione um cliente válido para consultar as pastagens", 400);
    }

    const supabase = getSupabase();
    const query = supabase
      .from("vw_pastagem")
      .select("*")
      .eq("user_id", targetUserId);
    const { data, error } = await query;
    if (error) {
      console.error("[Pastagem GET] Erro:", error);
      return respond(null, error.message, 500);
    }
    return respond(data || []);
  } catch (err: any) {
    console.error("[Pastagem GET] Excecao:", err);
    return respond(null, err?.message || "Erro interno", 500);
  }
}

// POST – Adicionar piquete com informações nutricionais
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
    if (authorization.actor !== "admin_master") {
      const benefit = await requireBenefitSSR("pastagem", req);

      if (!benefit.allowed) {
        return respond(null, benefit.reason, benefit.httpStatus);
      }
    }
const body = await req.json();
    const {
      user_id,
      nome,
      tipo_forragem,
      area,
      data_plantio,
      observacoes,
      // NOVOS CAMPOS NUTRICIONAIS
      nutriente_indicado,    // Ex: Nitrogênio, Fósforo, Potássio
      tipo_manejo,           // Ex: Rotacionado, Contínuo, Intensivo
      irrigacao,             // Ex: Sim, Não, Aspersão
      qualidade_solo,        // Ex: Alta, Média, Baixa
      observacoes_nutricao,  // Observações sobre nutrição do solo
      produtividade_estimada,// kg MS/ha/ano
      especie_animal,        // Ex: Bovino, Ovino
      capacidade_suporte,    // UA/ha
    } = body;

    if (!nome || !area) {
      return respond(null, "Campos obrigatorios: nome, area", 400);
    }

    const targetUserId =
      authorization.actor === "admin_master"
        ? String(user_id ?? "").trim()
        : authorization.userId;

    if (!UUID_RE.test(targetUserId)) {
      return respond(null, "Selecione um cliente válido para cadastrar a pastagem", 400);
    }

    const supabase = getSupabase();

    const { data, error } = await supabase
      .from("pastagem")
      .insert({
        id: crypto.randomUUID(),
        user_id: targetUserId,
        nome,
        tipo_forragem: tipo_forragem || null,
        area: parseFloat(area),
        data_plantio: data_plantio || new Date().toISOString().split("T")[0],
        observacoes: observacoes || null,
        // Campos nutricionais
        nutriente_indicado: nutriente_indicado || null,
        tipo_manejo: tipo_manejo || null,
        irrigacao: irrigacao || null,
        qualidade_solo: qualidade_solo || null,
        observacoes_nutricao: observacoes_nutricao || null,
        produtividade_estimada: produtividade_estimada ? parseFloat(produtividade_estimada) : null,
        especie_animal: especie_animal || null,
        capacidade_suporte: capacidade_suporte ? parseFloat(capacidade_suporte) : null,
      })
      .select()
      .single();

    if (error) {
      console.error("[Pastagem POST] Erro:", error);
      if (error.code === "PGRST204") {
        return respond(
          null,
          "Colunas nutricionais nao encontradas. Execute: ALTER TABLE pastagem ADD COLUMN nutriente_indicado TEXT; ADD COLUMN tipo_manejo TEXT; ADD COLUMN irrigacao TEXT; ADD COLUMN qualidade_solo TEXT; ADD COLUMN observacoes_nutricao TEXT; ADD COLUMN produtividade_estimada NUMERIC; ADD COLUMN especie_animal TEXT; ADD COLUMN capacidade_suporte NUMERIC;",
          500
        );
      }
      return respond(null, error.message, 500);
    }

    return respond(data, "Piquete adicionado com dados nutricionais", 201);
  } catch (err: any) {
    console.error("[Pastagem POST] Excecao:", err);
    return respond(null, err?.message || "Erro ao adicionar piquete", 500);
  }
}

// PUT – Atualizar piquete (inclui dados nutricionais)
export async function PUT(req: NextRequest) {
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
    if (authorization.actor !== "admin_master") {
      const benefit = await requireBenefitSSR("pastagem", req);

      if (!benefit.allowed) {
        return respond(null, benefit.reason, benefit.httpStatus);
      }
    }
const body = await req.json();
    const { id, user_id: requestedUserId, ...updates } = body;
    if (!id) return respond(null, "ID do registro e obrigatorio", 400);

    const targetUserId =
      authorization.actor === "admin_master"
        ? String(requestedUserId ?? "").trim()
        : authorization.userId;

    if (!UUID_RE.test(targetUserId)) {
      return respond(null, "Selecione um cliente válido para atualizar a pastagem", 400);
    }

    // A titularidade nunca pode ser alterada por este endpoint.
    delete updates.user_id;

    const supabase = getSupabase();
    const updatePayload = {
      ...updates,
      nutriente_indicado: updates.nutriente_indicado || null,
      tipo_manejo: updates.tipo_manejo || null,
      irrigacao: updates.irrigacao || null,
      qualidade_solo: updates.qualidade_solo || null,
      observacoes_nutricao: updates.observacoes_nutricao || null,
      produtividade_estimada: updates.produtividade_estimada ? parseFloat(updates.produtividade_estimada) : null,
      capacidade_suporte: updates.capacidade_suporte ? parseFloat(updates.capacidade_suporte) : null,
    };

    const updateQuery = supabase
      .from("pastagem")
      .update(updatePayload)
      .eq("id", id)
      .eq("user_id", targetUserId);

    const { data, error } = await updateQuery.select().single();
    if (error) {
      console.error("[Pastagem PUT] Erro:", error);
      return respond(null, error.message, 500);
    }
    return respond(data, "Piquete atualizado", 200);
  } catch (err: any) {
    console.error("[Pastagem PUT] Excecao:", err);
    return respond(null, err?.message || "Erro ao atualizar", 500);
  }
}

// DELETE
export async function DELETE(req: NextRequest) {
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
    if (authorization.actor !== "admin_master") {
      const benefit = await requireBenefitSSR("pastagem", req);

      if (!benefit.allowed) {
        return respond(null, benefit.reason, benefit.httpStatus);
      }
    }
const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) return respond(null, "ID do registro e obrigatorio", 400);

    const requestedUserId = searchParams.get("user_id");
    const targetUserId =
      authorization.actor === "admin_master"
        ? String(requestedUserId ?? "").trim()
        : authorization.userId;

    if (!UUID_RE.test(targetUserId)) {
      return respond(null, "Selecione um cliente válido para remover a pastagem", 400);
    }

    const supabase = getSupabase();
    const deleteQuery = supabase
      .from("pastagem")
      .delete()
      .eq("id", id)
      .eq("user_id", targetUserId);

    const { error } = await deleteQuery;
    if (error) {
      console.error("[Pastagem DELETE] Erro:", error);
      return respond(null, error.message, 500);
    }
    return respond({ id }, "Piquete removido", 200);
  } catch (err: any) {
    console.error("[Pastagem DELETE] Excecao:", err);
    return respond(null, err?.message || "Erro ao remover", 500);
  }
}

