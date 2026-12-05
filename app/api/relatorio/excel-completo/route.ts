// app/api/relatorio/excel-completo/route.ts
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";
import * as XLSX from "xlsx";

async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => Promise<{ data: T[] | null; error: any }>
): Promise<{ data: T[]; error: any }> {
  const allRows: T[] = [];
  const pageSize = 500;

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await fetchPage(from, from + pageSize - 1);
    if (error) return { data: allRows, error };

    const page = data ?? [];
    allRows.push(...page);
    if (page.length < pageSize) break;
  }

  return { data: allRows, error: null };
}

export async function POST(req: NextRequest) {
  try {
    const operationalAccess = await requireNonRtvOperationalAccess();

    if (operationalAccess.allowed === false) {
      return NextResponse.json(
        { error: operationalAccess.reason },
        { status: operationalAccess.status }
      );
    }

    const benefitAccess = await requireBenefitSSR("financeiro_profissional", req);

    if (!benefitAccess.allowed) {
      return NextResponse.json(
        { error: benefitAccess.reason },
        { status: benefitAccess.httpStatus }
      );
    }

    // Os dados do relatório são consultados no servidor; nenhum KPI enviado
    // pelo navegador é aceito como fonte contábil.
    const userId = operationalAccess.userId;

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceRoleKey) {
      return NextResponse.json(
        { error: "Serviço de exportação indisponível." },
        { status: 503 }
      );
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });

    // ============================================================
    // BUSCAR DADOS REAIS (ou usar os recebidos)
    // ============================================================

    // Financeiro resumido
    const { data: financeiro, error: financeiroError } = await supabase
      .from("vw_financeiro_resumo")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();

    if (financeiroError) {
      console.error("[Relatório][Resumo Financeiro]", financeiroError);
      return NextResponse.json(
        { error: "Não foi possível consultar o resumo financeiro." },
        { status: 500 }
      );
    }

    // Movimentações: mesma fonte unificada utilizada pelas APIs e dashboards.
    const movimentacoesResult = await fetchAllPages<any>((from, to) =>
      supabase
        .from("financeiro_movimentos_unificados_view")
        .select("*")
        .eq("user_id", userId)
        .order("data", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to)
    );
    const movimentacoes = movimentacoesResult.data;
    const movimentacoesError = movimentacoesResult.error;

    if (movimentacoesError) {
      console.error("[Relatório][Movimentações]", movimentacoesError);
      return NextResponse.json(
        { error: "Não foi possível consultar as movimentações financeiras." },
        { status: 500 }
      );
    }

    // Rebanho só é incluído quando o benefício do módulo estiver ativo.
    const rebanhoAccess = await requireBenefitSSR("rebanho", req);
    if (!rebanhoAccess.allowed && rebanhoAccess.httpStatus !== 403) {
      return NextResponse.json(
        { error: rebanhoAccess.reason },
        { status: rebanhoAccess.httpStatus }
      );
    }

    let rebanho: any[] = [];
    if (rebanhoAccess.allowed) {
      const animalsResult = await fetchAllPages<any>((from, to) =>
        supabase
          .from("animais")
          .select("id,user_id,brinco,lote,sexo,raca,peso_entrada,peso_atual,gmd,data_vacina,piquete_atual,criado_em")
          .eq("user_id", userId)
          .order("criado_em", { ascending: false })
          .order("id", { ascending: true })
          .range(from, to)
      );

      if (animalsResult.error) {
        console.error("[Relatório][Rebanho]", animalsResult.error);
        return NextResponse.json(
          { error: "Não foi possível consultar os animais do rebanho." },
          { status: 500 }
        );
      }
      rebanho = animalsResult.data;
    }

    // Dados auxiliares do Rebanho só são incluídos quando o benefício está ativo.
    let vacinas: any[] = [];
    let silagem: any[] = [];
    if (rebanhoAccess.allowed) {
      const [vacinasResult, silagemResult] = await Promise.all([
        fetchAllPages<any>((from, to) =>
          supabase.from("vacinas").select("*").eq("user_id", userId).order("id").range(from, to)
        ),
        fetchAllPages<any>((from, to) =>
          supabase.from("silagem").select("*").eq("user_id", userId).order("id").range(from, to)
        ),
      ]);

      if (vacinasResult.error || silagemResult.error) {
        console.error("[Relatório][Dados do Rebanho]", {
          vacinas: vacinasResult.error,
          silagem: silagemResult.error,
        });
        return NextResponse.json(
          { error: "Não foi possível consultar os dados complementares do Rebanho." },
          { status: 500 }
        );
      }

      vacinas = vacinasResult.data;
      silagem = silagemResult.data;
    }

    // Contas
    const contasResult = await fetchAllPages<any>((from, to) =>
      supabase
        .from("contas")
        .select("*")
        .eq("user_id", userId)
        .order("vencimento", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to)
    );

    if (contasResult.error) {
      console.error("[Relatório][Contas]", contasResult.error);
      return NextResponse.json(
        { error: "Não foi possível consultar as contas do produtor." },
        { status: 500 }
      );
    }
    const contas = contasResult.data;

    // ============================================================
    // MONTAR PLANILHA EXCEL
    // ============================================================
    const workbook = XLSX.utils.book_new();

    // ABA 1 – Resumo Executivo
    // Indicadores derivados exclusivamente das fontes financeiras do servidor.
    // Não utilizar KPIs recebidos do navegador como verdade contábil.
    const receitaReal = Number(financeiro?.total_receitas ?? 0);
    const despesaReal = Number(financeiro?.total_despesas ?? 0);
    const resultadoReal = Number(financeiro?.lucro ?? 0);
    const margemReal = receitaReal > 0
      ? (resultadoReal / receitaReal) * 100
      : 0;
    const roiReal = despesaReal > 0
      ? (resultadoReal / despesaReal) * 100
      : 0;

    const resumo = [
      ["INDICADOR", "VALOR"],
      ["Receita Bruta", receitaReal],
      ["Despesas", despesaReal],
      ["Resultado", resultadoReal],
      ["Margem", `${margemReal.toFixed(2)}%`],
      ["Resultado / Despesas", `${roiReal.toFixed(2)}%`],
      ["EBITDA", "N/D — cálculo contábil não disponível nesta fonte"],
      ["Score π", "N/D — não calculado pelo exportador"],
      ["Capital Score", "N/D — não calculado pelo exportador"],
      ["GMD", "Consultar aba Rebanho"],
      ["Lotação", "N/D — requer consolidação de Pastagem"],
      ["Leitura do saldo", resultadoReal < 0 ? "Resultado negativo no agregado" : "Resultado não negativo no agregado"],
      ["Exportação Rebanho", rebanhoAccess.allowed ? "Incluída" : "Não incluída: benefício Rebanho inativo"],
    ];
    const wsResumo = XLSX.utils.aoa_to_sheet(resumo);
    wsResumo["!cols"] = [{ wch: 30 }, { wch: 25 }];
    XLSX.utils.book_append_sheet(workbook, wsResumo, "Resumo");

    // ABA 2 – DRE
    const dre = [
      ["DESCRIÇÃO", "VALOR (R$)"],
      ["Receita Bruta", financeiro?.receita_bruta || 0],
      ["(-) Custos Operacionais", financeiro?.custo_operacional || 0],
      ["(=) EBITDA", "N/D — não disponível na view financeira atual"],
      ["(-) Depreciação", "N/D"],
      ["(=) EBIT", "N/D"],
      ["(-) Juros", "N/D"],
      ["(=) Resultado Líquido", financeiro?.lucro_liquido ?? financeiro?.lucro ?? 0],
    ];
    const wsDre = XLSX.utils.aoa_to_sheet(dre);
    wsDre["!cols"] = [{ wch: 35 }, { wch: 20 }];
    XLSX.utils.book_append_sheet(workbook, wsDre, "DRE");

    // ABA 3 – Movimentações
    if (movimentacoes && movimentacoes.length > 0) {
      const mov = [
        ["DATA", "DESCRIÇÃO", "TIPO", "VALOR (R$)"],
        ...movimentacoes.map((m: any) => [
          m.data ? new Date(`${m.data}T00:00:00`).toLocaleDateString("pt-BR") : "—",
          m.descricao || "—",
          m.tipo,
          Number(m.valor ?? 0),
        ]),
      ];
      const wsMov = XLSX.utils.aoa_to_sheet(mov);
      wsMov["!cols"] = [{ wch: 15 }, { wch: 40 }, { wch: 15 }, { wch: 20 }];
      XLSX.utils.book_append_sheet(workbook, wsMov, "Movimentações");
    }

    // ABA 4 – Contas a Pagar
    if (contas) {
      const pagar = contas.filter((c: any) => c.tipo === "pagar");
      const sheet = [
        ["VENCIMENTO", "DESCRIÇÃO", "VALOR (R$)", "FORNECEDOR", "STATUS"],
        ...pagar.map((c: any) => [
          new Date(c.vencimento).toLocaleDateString("pt-BR"),
          c.descricao,
          c.valor,
          c.fornecedor || "-",
          c.status || "pendente",
        ]),
      ];
      const ws = XLSX.utils.aoa_to_sheet(sheet);
      ws["!cols"] = [{ wch: 15 }, { wch: 40 }, { wch: 20 }, { wch: 30 }, { wch: 15 }];
      XLSX.utils.book_append_sheet(workbook, ws, "Contas a Pagar");

      // ABA 5 – Contas a Receber
      const receber = contas.filter((c: any) => c.tipo === "receber");
      const sheet2 = [
        ["VENCIMENTO", "DESCRIÇÃO", "VALOR (R$)", "CLIENTE", "STATUS"],
        ...receber.map((c: any) => [
          new Date(c.vencimento).toLocaleDateString("pt-BR"),
          c.descricao,
          c.valor,
          c.cliente || "-",
          c.status || "pendente",
        ]),
      ];
      const ws2 = XLSX.utils.aoa_to_sheet(sheet2);
      ws2["!cols"] = [{ wch: 15 }, { wch: 40 }, { wch: 20 }, { wch: 30 }, { wch: 15 }];
      XLSX.utils.book_append_sheet(workbook, ws2, "Contas a Receber");
    }

    // ABA 6 – Rebanho: fonte oficial do painel do produtor (public.animais).
    if (rebanhoAccess.allowed && rebanho.length > 0) {
      const reb = [
        ["BRINCO", "LOTE", "SEXO", "RAÇA", "PESO ENTRADA (KG)", "PESO ATUAL (KG)", "GMD (KG/DIA)", "DATA VACINA", "PIQUETE ATUAL"],
        ...rebanho.map((r: any) => [
          r.brinco || "—",
          r.lote || "—",
          r.sexo || "—",
          r.raca || "—",
          Number(r.peso_entrada ?? 0),
          Number(r.peso_atual ?? r.peso_entrada ?? 0),
          Number(r.gmd ?? 0),
          r.data_vacina ? new Date(`${r.data_vacina}T00:00:00`).toLocaleDateString("pt-BR") : "—",
          r.piquete_atual || "—",
        ]),
      ];
      const wsReb = XLSX.utils.aoa_to_sheet(reb);
      wsReb["!cols"] = [
        { wch: 16 }, { wch: 18 }, { wch: 12 }, { wch: 18 },
        { wch: 19 }, { wch: 19 }, { wch: 16 }, { wch: 15 }, { wch: 20 },
      ];
      XLSX.utils.book_append_sheet(workbook, wsReb, "Rebanho");
    }

    // ABA 7 – Vacinas
    if (vacinas) {
      const vac = [
        ["DATA", "PRODUTO", "TIPO", "LOTE", "QUANTIDADE", "CUSTO (R$)"],
        ...vacinas.map((v: any) => [
          new Date(v.data_aplicacao).toLocaleDateString("pt-BR"),
          v.produto,
          v.tipo,
          v.lote || "-",
          v.quantidade,
          v.custo_unitario || 0,
        ]),
      ];
      const wsVac = XLSX.utils.aoa_to_sheet(vac);
      wsVac["!cols"] = [{ wch: 15 }, { wch: 30 }, { wch: 20 }, { wch: 15 }, { wch: 12 }, { wch: 20 }];
      XLSX.utils.book_append_sheet(workbook, wsVac, "Vacinas");
    }

    // ABA 8 – Silagem
    if (silagem) {
      const sil = [
        ["DATA", "TIPO", "QUANTIDADE (ton)", "VALOR (R$)"],
        ...silagem.map((s: any) => [
          new Date(s.data_producao).toLocaleDateString("pt-BR"),
          s.tipo,
          s.quantidade,
          s.valor,
        ]),
      ];
      const wsSil = XLSX.utils.aoa_to_sheet(sil);
      wsSil["!cols"] = [{ wch: 15 }, { wch: 20 }, { wch: 20 }, { wch: 20 }];
      XLSX.utils.book_append_sheet(workbook, wsSil, "Silagem");
    }

    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename=relatorio_completo_${new Date().toISOString().slice(0,10)}.xlsx`,
      },
    });
  } catch (error: any) {
    console.error("[Relatório Completo] Erro:", error);
    return NextResponse.json({ error: error.message || "Erro ao gerar relatório" }, { status: 500 });
  }
}