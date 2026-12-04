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

const CAMPOS_PERMITIDOS: Record<string, string[]> = {
  rebanho: [
    "nome", "raca", "sexo", "peso_inicial", "lote",
    "data_entrada", "origem", "brinco_id",
  ],
  financeiro: [
    "descricao", "tipo", "valor", "categoria", "data_lancamento",
  ],
  pastagem: [
    "nome", "area", "tipo_forragem", "capacidade_suporte", "data_plantio",
  ],
  engorda: [
    "lote", "peso_inicial", "gmd", "duracao_dias", "data_inicio", "tipo_racao",
  ],
};

const CAMPOS_NUMERICOS: Record<string, string[]> = {
  rebanho: ["peso_inicial"],
  financeiro: ["valor"],
  pastagem: ["area", "capacidade_suporte"],
  engorda: ["peso_inicial", "gmd", "duracao_dias"],
};

const CAMPOS_DATA: Record<string, string[]> = {
  rebanho: ["data_entrada"],
  financeiro: ["data_lancamento"],
  pastagem: ["data_plantio"],
  engorda: ["data_inicio"],
};

function resposta(payload: Record<string, unknown>, status = 200) {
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

function valorTexto(valor: unknown): string {
  return typeof valor === "string" ? valor.trim() : "";
}

function numeroOuNulo(valor: unknown, campo: string): number | null {
  if (valor === null || valor === undefined || valor === "") return null;
  const numero = typeof valor === "number" ? valor : Number(String(valor).trim());
  if (!Number.isFinite(numero)) {
    throw new Error(`Valor numérico inválido no campo "${campo}".`);
  }
  if (campo === "duracao_dias" && !Number.isInteger(numero)) {
    throw new Error('O campo "duracao_dias" deve ser um número inteiro.');
  }
  return numero;
}

function dataOuNulo(valor: unknown, campo: string): string | null {
  if (valor === null || valor === undefined || valor === "") return null;

  // Datas serializadas pelo Excel (sistema de datas 1900).
  if (typeof valor === "number" && Number.isFinite(valor)) {
    const data = new Date(Date.UTC(1899, 11, 30) + valor * 86_400_000);
    if (!Number.isFinite(data.getTime())) {
      throw new Error(`Data inválida no campo "${campo}".`);
    }
    return data.toISOString().slice(0, 10);
  }

  const texto = String(valor).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(texto)) return texto;

  const data = new Date(texto);
  if (!Number.isFinite(data.getTime())) {
    throw new Error(`Data inválida no campo "${campo}". Use AAAA-MM-DD.`);
  }
  return data.toISOString().slice(0, 10);
}

function normalizarLinha(
  tipo: string,
  linha: Record<string, unknown>
): { registro: Record<string, unknown>; avisos: string[] } {
  const origem = { ...linha };
  const avisos: string[] = [];

  // Compatibilidade com arquivos antigos: o nome comercial "brinco"
  // corresponde à coluna real public.rebanho.brinco_id.
  if (tipo === "rebanho" && origem.brinco_id == null && origem.brinco != null) {
    origem.brinco_id = origem.brinco;
  }
  delete origem.brinco;

  // Compatibilidade com o cabeçalho antigo capacidade_ua.
  if (tipo === "pastagem" && origem.capacidade_suporte == null && origem.capacidade_ua != null) {
    origem.capacidade_suporte = origem.capacidade_ua;
  }
  delete origem.capacidade_ua;

  // A tabela public.pastagem não possui status. O valor não é persistido;
  // o aviso torna explícito que esse campo legado não tem destino no schema.
  if (tipo === "pastagem" && valorTexto(origem.status)) {
    avisos.push('Campo "status" ignorado: public.pastagem não possui essa coluna.');
  }
  delete origem.status;

  const permitidos = CAMPOS_PERMITIDOS[tipo];
  const registro: Record<string, unknown> = {};

  for (const campo of permitidos) {
    if (Object.prototype.hasOwnProperty.call(origem, campo)) {
      registro[campo] = origem[campo];
    }
  }

  const camposDesconhecidos = Object.keys(origem).filter(
    (campo) => !permitidos.includes(campo) && campo !== "user_id" && campo !== "id"
  );
  if (camposDesconhecidos.length > 0) {
    avisos.push(`Campos não reconhecidos ignorados: ${camposDesconhecidos.join(", ")}.`);
  }

  for (const campo of CAMPOS_NUMERICOS[tipo]) {
    registro[campo] = numeroOuNulo(registro[campo], campo);
  }

  for (const campo of CAMPOS_DATA[tipo]) {
    registro[campo] = dataOuNulo(registro[campo], campo);
  }

  if (tipo === "financeiro") {
    const tipoOriginal = valorTexto(registro.tipo).toLowerCase();
    const tiposEntrada = ["entrada", "receita", "income"];
    const tiposSaida = ["saida", "saída", "despesa", "expense"];

    if (tiposEntrada.includes(tipoOriginal)) registro.tipo = "entrada";
    else if (tiposSaida.includes(tipoOriginal)) registro.tipo = "saida";
    else throw new Error('Financeiro: o campo "tipo" deve ser entrada ou saida.');

    if (!valorTexto(registro.descricao)) {
      throw new Error('Financeiro: o campo "descricao" é obrigatório.');
    }
    if (registro.valor === null) {
      throw new Error('Financeiro: o campo "valor" é obrigatório.');
    }
  }

  if ((tipo === "rebanho" || tipo === "pastagem") && !valorTexto(registro.nome)) {
    throw new Error(`${tipo}: o campo "nome" é obrigatório.`);
  }

  // Evita que colunas de controle enviadas pelo arquivo sobrescrevam a sessão.
  registro.user_id = "";
  registro.id = randomUUID();

  return { registro, avisos };
}

export async function POST(req: NextRequest) {
  try {
    // Z: identidade e classificação RTV são validadas no servidor.
    const operationalAccess = await requireNonRtvOperationalAccess();

    if (!operationalAccess.allowed) {
      return resposta(
        { message: operationalAccess.reason },
        operationalAccess.status
      );
    }

    // Y: status, concessões, trial, Admin Master e benefícios são centrais.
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
        (linha) => !linha || typeof linha !== "object" || Array.isArray(linha)
      )
    ) {
      return resposta(
        { message: "Cada linha da planilha deve ser um objeto válido." },
        400
      );
    }

    const userId = operationalAccess.userId;
    const supabase = getSupabaseAdmin();
    const resultados: Array<Record<string, unknown>> = [];
    const avisosGerais = new Set<string>();

    for (const linha of dados as Record<string, unknown>[]) {
      try {
        const normalizado = normalizarLinha(tipo, linha);
        for (const aviso of normalizado.avisos) avisosGerais.add(aviso);

        // A identidade autenticada sempre prevalece sobre qualquer valor do arquivo.
        normalizado.registro.user_id = userId;

        const { error } = await supabase
          .from(tabela)
          .insert(normalizado.registro);

        if (error) {
          resultados.push({ erro: error.message });
        } else {
          resultados.push({
            sucesso: true,
            ...(normalizado.avisos.length > 0
              ? { avisos: normalizado.avisos }
              : {}),
          });
        }
      } catch (error) {
        resultados.push({
          erro: error instanceof Error ? error.message : "Linha inválida.",
        });
      }
    }

    const processados = resultados.filter((item) => item.sucesso === true).length;
    const erros = resultados.filter((item) => typeof item.erro === "string").length;

    return resposta({
      message: `${processados} registros importados com sucesso. ${erros} erros.`,
      processados,
      erros,
      resultados,
      ...(avisosGerais.size > 0 ? { avisos: [...avisosGerais] } : {}),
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
