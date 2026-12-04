import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

type Modelo = {
  nome: string;
  colunas: string[];
};

const MODELOS: Record<string, Modelo> = {
  rebanho: {
    nome: "Modelo_Rebanho",
    // "brinco" é mantido como cabeçalho amigável; a API converte para brinco_id.
    colunas: ["brinco", "nome", "raca", "sexo", "peso_inicial", "lote", "data_entrada", "origem"],
  },
  financeiro: {
    nome: "Modelo_Financeiro",
    colunas: ["descricao", "tipo", "valor", "categoria", "data_lancamento"],
  },
  pastagem: {
    nome: "Modelo_Pastagem",
    // A tabela public.pastagem utiliza capacidade_suporte e não possui coluna status.
    colunas: ["nome", "area", "tipo_forragem", "capacidade_suporte", "data_plantio"],
  },
  engorda: {
    nome: "Modelo_Engorda",
    colunas: ["lote", "peso_inicial", "gmd", "duracao_dias", "data_inicio", "tipo_racao"],
  },
};

function valorExemplo(coluna: string): string {
  if (["data_entrada", "data_lancamento", "data_plantio", "data_inicio"].includes(coluna)) {
    return "2026-01-01";
  }
  if (coluna === "sexo") return "M";
  if (coluna === "tipo") return "entrada";
  if (["area", "peso_inicial", "valor", "gmd", "capacidade_suporte", "duracao_dias"].includes(coluna)) {
    return "0";
  }
  return `exemplo_${coluna}`;
}

export async function GET(req: NextRequest) {
  const tipo = (req.nextUrl.searchParams.get("tipo") || "rebanho").trim().toLowerCase();
  const modelo = MODELOS[tipo];

  if (!modelo) {
    return NextResponse.json({ message: "Tipo de modelo inválido." }, { status: 400 });
  }

  const cabecalho = modelo.colunas.join(",");
  const linhaExemplo = modelo.colunas.map(valorExemplo).join(",");
  const csv = `\uFEFF${cabecalho}\n${linhaExemplo}\n`;

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${modelo.nome}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
