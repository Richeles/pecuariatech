import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import {
  getStatusPlanoSSR,
  type BeneficioPlano,
} from "@/app/lib/getStatusPlanoSSR";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TABELAS_POR_TIPO: Record<string, string> = {
  rebanho: "rebanho",
  financeiro: "financeiro",
  pastagem: "pastagem",
  engorda: "engorda",
};

const BENEFICIOS_POR_TIPO: Record<string, BeneficioPlano> = {
  rebanho: "rebanho",
  financeiro: "financeiro",
  pastagem: "pastagem",
  engorda: "engorda_base",
};

function resposta(
  payload: Record<string, unknown>,
  status = 200
) {
  return NextResponse.json(payload, {
    status,
    headers: {
      "Cache-Control": "private, no-store, no-cache, must-revalidate",
    },
  });
}

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error("PLANILHA_OPERACIONAL_SERVICE_CONFIG_MISSING");
  }

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export async function POST(req: NextRequest) {
  try {
    // Z: usuário e classificação RTV vêm da sessão validada no servidor.
    const operationalAccess = await requireNonRtvOperationalAccess();

    if (!operationalAccess.allowed) {
      return resposta(
        { message: operationalAccess.reason },
        operationalAccess.status
      );
    }

    // Y: assinatura, concessão, trial, Admin Master e benefícios
    // são resolvidos pela fonte central de entitlement.
    const status = await getStatusPlanoSSR(req);

    if (status.degraded) {
      return resposta(
        { message: "Não foi possível validar os benefícios do plano." },
        503
      );
    }

    if (!status.ativo) {
      return resposta(
        { message: "É necessário possuir assinatura, concessão ou trial ativo." },
        401
      );
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return resposta({ message: "JSON inválido." }, 400);
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return resposta({ message: "Corpo da requisição inválido." }, 400);
    }

    const input = body as Record<string, unknown>;
    const tipo = typeof input.tipo === "string"
      ? input.tipo.trim().toLowerCase()
      : "";
    const dados = input.dados;

    const tabela = TABELAS_POR_TIPO[tipo];
    const beneficio = BENEFICIOS_POR_TIPO[tipo];

    if (!tabela || !beneficio) {
      return resposta({ message: "Tipo inválido." }, 400);
    }

    if (status.beneficios[beneficio] !== true) {
      return resposta(
        { message: "O plano atual não inclui importação para este módulo." },
        403
      );
    }

    if (!Array.isArray(dados) || dados.length === 0) {
      return resposta({ message: "Nenhum dado válido para importar." }, 400);
    }

    if (
      dados.some(
        (linha) =>
          !linha ||
          typeof linha !== "object" ||
          Array.isArray(linha)
      )
    ) {
      return resposta(
        { message: "Cada linha da planilha deve ser um objeto válido." },
        400
      );
    }

    // O user_id enviado pelo navegador é ignorado.
    const userId = operationalAccess.userId;
    const supabase = getSupabaseAdmin();
    const resultados: Array<Record<string, unknown>> = [];

    for (const linha of dados as Record<string, any>[]) {
      const registro = {
        ...linha,
        user_id: userId,
        id: randomUUID(),
        // Conversões mantêm o contrato de persistência atual.
        peso_inicial: linha.peso_inicial ? parseFloat(linha.peso_inicial) : null,
        peso_atual: linha.peso_atual ? parseFloat(linha.peso_atual) : null,
        gmd: linha.gmd ? parseFloat(linha.gmd) : null,
        area: linha.area ? parseFloat(linha.area) : null,
        valor: linha.valor ? parseFloat(linha.valor) : null,
        data_entrada: linha.data_entrada || null,
        data_lancamento: linha.data_lancamento || null,
        data_plantio: linha.data_plantio || null,
        data_inicio: linha.data_inicio || null,
      };

      const { error } = await supabase
        .from(tabela)
        .insert(registro);

      if (error) {
        resultados.push({
          erro: error.message,
        });
      } else {
        resultados.push({ sucesso: true });
      }
    }

    const processados = resultados.filter((item) => item.sucesso === true).length;
    const erros = resultados.filter((item) => typeof item.erro === "string").length;

    return resposta({
      message: `${processados} registros importados com sucesso. ${erros} erros.`,
      processados,
      erros,
      resultados,
    });
  } catch (error) {
    console.error("[PLANILHA_OPERACIONAL]", error);

    if (
      error instanceof Error &&
      error.message === "PLANILHA_OPERACIONAL_SERVICE_CONFIG_MISSING"
    ) {
      return resposta(
        { message: "Serviço de importação indisponível." },
        503
      );
    }

    return resposta(
      { message: "Não foi possível processar a planilha." },
      500
    );
  }
}
