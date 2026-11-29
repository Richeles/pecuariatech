import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
// CAMINHO: app/api/pecuariatech/cfo/interpretar/route.ts
// Next.js 16 + TypeScript strict
// PecuariaTech CFO AI — Interpretação Financeira
// Equação Y preservada (server-safe absoluto)

import { NextResponse } from "next/server";

type DecisaoCFO = {
  nivel: "critico" | "atencao" | "normal";
  resultado_operacional: number;
  margem_percentual: number;
  mensagem: string;
};

function gerarRecomendacao(decisao: DecisaoCFO) {
  if (decisao.nivel === "critico") {
    return {
      prioridade: "IMEDIATA",
      acao_principal:
        "Reduzir custos operacionais e revisar fluxo de caixa.",
      recomendacoes: [
        "Suspender despesas não essenciais.",
        "Reavaliar compra de insumos.",
        "Analisar venda estratégica de animais.",
        "Negociar prazos com fornecedores.",
      ],
      horizonte: "7 dias",
    };
  }

  if (decisao.nivel === "atencao") {
    return {
      prioridade: "ALTA",
      acao_principal:
        "Ajustar custos e monitorar margens semanalmente.",
      recomendacoes: [
        "Revisar custo por animal.",
        "Ajustar manejo para ganho de eficiência.",
        "Evitar novos investimentos no curto prazo.",
      ],
      horizonte: "30 dias",
    };
  }

  return {
    prioridade: "NORMAL",
    acao_principal:
      "Manter operação e buscar otimizações graduais.",
    recomendacoes: [
      "Planejar investimentos futuros.",
      "Monitorar indicadores mensalmente.",
      "Buscar ganhos de produtividade.",
    ],
    horizonte: "90 dias",
  };
}

export async function GET(request: Request) {
  try {

    // MPVEC_RTV_OPERATIONAL_GUARD: GET
    const operationalAccess = await requireNonRtvOperationalAccess();
    if ("reason" in operationalAccess) {
      return NextResponse.json(
        { ok: false, error: operationalAccess.reason },
        {
          status: operationalAccess.status,
          headers: { "Cache-Control": "private, no-store" },
        }
      );
    }
    // ===============================
    // 1️⃣ FETCH INTERNO — PADRÃO CORRETO
    // ===============================
    const res = await fetch(
      new URL("/api/cfo/decisoes/latest", request.url),
      {
        cache: "no-store",
        headers: { cookie: request.headers.get("cookie") ?? "" },
      }
    );

    if (!res.ok) {
      throw new Error("Falha ao consultar decisões do CFO");
    }

    const json = await res.json();

    const ultima: DecisaoCFO | undefined =
      json?.decisao ?? json?.decisoes?.[0];

    if (!ultima) {
      throw new Error("Nenhuma decisão CFO encontrada");
    }

    // ===============================
    // 2️⃣ GERAR INTERPRETAÇÃO
    // ===============================
    const interpretacao = gerarRecomendacao(ultima);

    // ===============================
    // 3️⃣ RESPOSTA FINAL
    // ===============================
    return NextResponse.json({
      status: "ok",
      origem: "PecuariaTech CFO AI",
      nivel: ultima.nivel,
      resultado_operacional: ultima.resultado_operacional,
      mensagem_cfo: ultima.mensagem,
      interpretacao,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        erro: "Erro na interpretação do CFO",
        detalhe: error.message,
      },
      { status: 500 }
    );
  }
}
