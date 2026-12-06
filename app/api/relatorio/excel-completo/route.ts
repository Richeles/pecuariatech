// app/api/relatorio/excel-completo/route.ts
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";
import * as XLSX from "xlsx";

async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>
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


function parseCents(value: unknown): bigint | null {
  if (value === null || value === undefined || value === "") return null;
  let raw = String(value).trim().replace(/R\$/gi, "").replace(/BRL/gi, "").replace(/\s/g, "");
  if (!raw) return null;

  const negativeByParentheses = raw.startsWith("(") && raw.endsWith(")");
  raw = raw.replace(/[()]/g, "");

  if (raw.includes(",") && raw.includes(".")) {
    if (raw.lastIndexOf(",") > raw.lastIndexOf(".")) {
      raw = raw.replace(/\./g, "").replace(",", ".");
    } else {
      raw = raw.replace(/,/g, "");
    }
  } else if (raw.includes(",")) {
    raw = raw.replace(",", ".");
  }

  const match = raw.match(/^([+-]?)(\d+)(?:\.(\d+))?$/);
  if (!match) return null;

  const sign = match[1] === "-" || negativeByParentheses ? -1n : 1n;
  const whole = BigInt(match[2]);
  const fraction = (match[3] || "").padEnd(3, "0");
  let cents = whole * 100n + BigInt(fraction.slice(0, 2) || "0");
  if (fraction.charAt(2) >= "5") cents += 1n;
  return cents * sign;
}

function centsToNumber(cents: bigint): number {
  return Number(cents) / 100;
}

function percentFromCents(numerator: bigint, denominator: bigint): number | null {
  if (denominator === 0n) return null;
  const sign = denominator < 0n ? -1n : 1n;
  const positiveDenominator = denominator * sign;
  const scaled = numerator * sign * 10000n;
  const rounded = scaled >= 0n
    ? (scaled + positiveDenominator / 2n) / positiveDenominator
    : (scaled - positiveDenominator / 2n) / positiveDenominator;
  return Number(rounded) / 100;
}

function finiteMetric(value: unknown, allowNegative = false): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && (allowNegative || parsed >= 0) ? parsed : null;
}

function average(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

function datePtBr(value: unknown): string {
  if (!value) return "—";
  const raw = String(value).slice(0, 10);
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) return match[3] + "/" + match[2] + "/" + match[1];
  return "—";
}

function todayInCuiaba(): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Cuiaba",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value || "";
  return part("year") + "-" + part("month") + "-" + part("day");
}

function accountSituation(account: any, today: string): string {
  const status = String(account?.status || "pendente").trim().toLowerCase();
  if (status === "pago") return "Pago";
  if (status === "cancelado") return "Cancelado";
  if (status !== "pendente") return "Status não reconhecido";

  const due = String(account?.vencimento || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) return "Data de vencimento inválida";
  if (due < today) return "Vencida";
  if (due === today) return "Vence hoje";
  return "A vencer";
}

function applyNumberFormat(sheet: XLSX.WorkSheet, column: number, format: string): void {
  if (!sheet["!ref"]) return;
  const range = XLSX.utils.decode_range(sheet["!ref"]);
  for (let row = range.s.r + 1; row <= range.e.r; row += 1) {
    const address = XLSX.utils.encode_cell({ r: row, c: column });
    const cell = sheet[address];
    if (cell && typeof cell.v === "number" && Number.isFinite(cell.v)) {
      cell.z = format;
    }
  }
}

const CURRENCY_FORMAT = '"R$" #,##0.00;[Red]-"R$" #,##0.00';
const NUMBER_FORMAT = '#,##0.00';
const PERCENT_FORMAT = '0.00"%"';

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

    // Pastagem e piquetes: incluídos somente quando o benefício correspondente
    // está ativo; todas as consultas são filtradas pela identidade autenticada.
    const pastagemAccess = await requireBenefitSSR("pastagem", req);
    if (!pastagemAccess.allowed && pastagemAccess.httpStatus !== 403) {
      return NextResponse.json(
        { error: pastagemAccess.reason },
        { status: pastagemAccess.httpStatus }
      );
    }

    let pastagens: any[] = [];
    let piquetes: any[] = [];

    if (pastagemAccess.allowed) {
      const pastagensResult = await fetchAllPages<any>((from, to) =>
        supabase
          .from("pastagem")
          .select("id,user_id,nome,tipo_forragem,area,data_plantio,data_ultima_adubacao,tipo_manejo,irrigacao,qualidade_solo,nutriente_indicado,produtividade_estimada,especie_animal,capacidade_suporte,observacoes,criado_em")
          .eq("user_id", userId)
          .order("criado_em", { ascending: false })
          .order("id", { ascending: true })
          .range(from, to)
      );

      if (pastagensResult.error) {
        console.error("[Relatório][Pastagens]", pastagensResult.error);
        return NextResponse.json(
          { error: "Não foi possível consultar as pastagens." },
          { status: 500 }
        );
      }
      pastagens = pastagensResult.data;

      const piquetesResult = await fetchAllPages<any>((from, to) =>
        supabase
          .from("piquetes")
          .select("id,user_id,pastagem_id,numero,nome,area_ha,tipo_pasto,capacidade_ua,status,criado_em,atualizado_em")
          .eq("user_id", userId)
          .order("numero", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to)
      );

      if (piquetesResult.error) {
        console.error("[Relatório][Piquetes]", piquetesResult.error);
        return NextResponse.json(
          { error: "Não foi possível consultar os piquetes." },
          { status: 500 }
        );
      }
      piquetes = piquetesResult.data;
    }

    // Engorda segue o mesmo gate e a mesma fonte da API /api/engorda.
    const engordaAccess = await requireBenefitSSR("engorda_base", req);
    if (!engordaAccess.allowed && engordaAccess.httpStatus !== 403) {
      return NextResponse.json(
        { error: engordaAccess.reason },
        { status: engordaAccess.httpStatus }
      );
    }

    let lotesEngorda: any[] = [];
    if (engordaAccess.allowed) {
      const engordaResult = await fetchAllPages<any>((from, to) =>
        supabase
          .from("engorda")
          .select("id,user_id,lote,peso_inicial,peso_final,gmd,duracao_dias,data_inicio,data_fim,tipo_racao,suplemento,silagem,nutriente_principal,consumo_diario,observacoes_nutricao,eficiencia_conversao,custo_alimentar_dia,criado_em")
          .eq("user_id", userId)
          .order("data_inicio", { ascending: false })
          .order("id", { ascending: true })
          .range(from, to)
      );

      if (engordaResult.error) {
        console.error("[Relatório][Engorda]", engordaResult.error);
        return NextResponse.json(
          { error: "Não foi possível consultar os lotes de engorda." },
          { status: 500 }
        );
      }
      lotesEngorda = engordaResult.data;
    }

    // Dados complementares sem user_id/FK não são exportados até existir
    // contrato explícito de ownership nas APIs que os gravam.

    // A tabela oficial animais já contém data_vacina.
    // O schema público atual não possui relações vacinas/silagem;
    // não consultar tabelas inexistentes nem criar estruturas paralelas.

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
    // CÁLCULOS AUDITÁVEIS — dados do produtor, em centavos inteiros.
    // ============================================================
    let receitaCents = 0n;
    let despesaCents = 0n;
    let invalidValueRows = 0;
    let unclassifiedRows = 0;
    const monthly = new Map<string, { receita: bigint; despesa: bigint; quantidade: number }>();
    const categories = new Map<string, { tipo: string; categoria: string; valor: bigint; quantidade: number }>();

    for (const movement of movimentacoes) {
      const amount = parseCents(movement.valor);
      if (amount === null) {
        invalidValueRows += 1;
        continue;
      }

      const type = String(movement.tipo || "").trim().toLowerCase();
      if (type === "receita") receitaCents += amount;
      else if (type === "despesa") despesaCents += amount;
      else {
        unclassifiedRows += 1;
        continue;
      }

      const date = String(movement.data || "").slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        const monthKey = date.slice(0, 7);
        const current = monthly.get(monthKey) || { receita: 0n, despesa: 0n, quantidade: 0 };
        if (type === "receita") current.receita += amount;
        else current.despesa += amount;
        current.quantidade += 1;
        monthly.set(monthKey, current);
      }

      const categoryName = String(movement.categoria || "").trim() || "(Sem categoria)";
      const categoryKey = type + "::" + categoryName;
      const categoryCurrent = categories.get(categoryKey) || {
        tipo: type, categoria: categoryName, valor: 0n, quantidade: 0,
      };
      categoryCurrent.valor += amount;
      categoryCurrent.quantidade += 1;
      categories.set(categoryKey, categoryCurrent);
    }

    const resultadoCents = receitaCents - despesaCents;
    const margemPercent = percentFromCents(resultadoCents, receitaCents);
    const resultadoSobreDespesasPercent = percentFromCents(resultadoCents, despesaCents);
    const summaryRevenueCents = parseCents(financeiro?.total_receitas);
    const summaryExpenseCents = parseCents(financeiro?.total_despesas);
    const revenueDifferenceCents = summaryRevenueCents === null ? null : receitaCents - summaryRevenueCents;
    const expenseDifferenceCents = summaryExpenseCents === null ? null : despesaCents - summaryExpenseCents;

    const today = todayInCuiaba();
    const accountMetrics = {
      pagarPendente: 0n, pagarVencido: 0n, pagarHoje: 0n,
      receberPendente: 0n, receberVencido: 0n, receberHoje: 0n,
      pagarPendentesCount: 0, pagarVencidasCount: 0,
      receberPendentesCount: 0, receberVencidasCount: 0,
    };

    for (const account of contas) {
      if (String(account.status || "pendente").toLowerCase() !== "pendente") continue;
      const value = parseCents(account.valor);
      if (value === null) continue;
      const situation = accountSituation(account, today);

      if (account.tipo === "pagar") {
        accountMetrics.pagarPendente += value;
        accountMetrics.pagarPendentesCount += 1;
        if (situation === "Vencida") {
          accountMetrics.pagarVencido += value;
          accountMetrics.pagarVencidasCount += 1;
        } else if (situation === "Vence hoje") accountMetrics.pagarHoje += value;
      } else if (account.tipo === "receber") {
        accountMetrics.receberPendente += value;
        accountMetrics.receberPendentesCount += 1;
        if (situation === "Vencida") {
          accountMetrics.receberVencido += value;
          accountMetrics.receberVencidasCount += 1;
        } else if (situation === "Vence hoje") accountMetrics.receberHoje += value;
      }
    }

    const animals = rebanho;
    const currentWeights = animals.map((animal: any) => finiteMetric(animal.peso_atual))
      .filter((value: number | null): value is number => value !== null);
    const entryWeights = animals.map((animal: any) => finiteMetric(animal.peso_entrada))
      .filter((value: number | null): value is number => value !== null);
    const suppliedGmd = animals.map((animal: any) => finiteMetric(animal.gmd, true))
      .filter((value: number | null): value is number => value !== null);

    const buildAnimalGroups = (field: "lote" | "raca" | "sexo") => {
      const groups = new Map<string, { quantidade: number; pesos: number[]; gmds: number[] }>();
      for (const animal of animals) {
        const key = String(animal[field] || "(Não informado)").trim();
        const group = groups.get(key) || { quantidade: 0, pesos: [], gmds: [] };
        group.quantidade += 1;
        const weight = finiteMetric(animal.peso_atual);
        const gmd = finiteMetric(animal.gmd, true);
        if (weight !== null) group.pesos.push(weight);
        if (gmd !== null) group.gmds.push(gmd);
        groups.set(key, group);
      }
      return [...groups.entries()].sort((a, b) => b[1].quantidade - a[1].quantidade);
    };

    // ============================================================
    // MONTAR PLANILHA EXCEL
    // ============================================================
    const workbook = XLSX.utils.book_new();

    // ABA 1 – Resumo Executivo.
    const receitaReal = centsToNumber(receitaCents);
    const despesaReal = centsToNumber(despesaCents);
    const resultadoReal = centsToNumber(resultadoCents);
    const resumo = [
      ["INDICADOR", "VALOR", "BASE / OBSERVAÇÃO"],
      ["Receita registrada", receitaReal, "Soma de movimentações classificadas como receita"],
      ["Despesa registrada", despesaReal, "Soma de movimentações classificadas como despesa"],
      ["Resultado operacional registrado", resultadoReal, "Receitas registradas menos despesas registradas"],
      ["Margem sobre receita", margemPercent === null ? "N/D" : margemPercent, "Resultado / receita × 100"],
      ["Resultado sobre despesas", resultadoSobreDespesasPercent === null ? "N/D" : resultadoSobreDespesasPercent, "Não equivale a ROI sobre capital investido"],
      ["Movimentações analisadas", movimentacoes.length, "View unificada, filtrada por user_id"],
      ["Linhas com valor inválido", invalidValueRows, "Excluídas das somas"],
      ["Linhas com tipo não reconhecido", unclassifiedRows, "Excluídas das somas classificadas"],
      ["Contas a pagar pendentes", centsToNumber(accountMetrics.pagarPendente), accountMetrics.pagarPendentesCount + " conta(s)"],
      ["Contas a pagar vencidas", centsToNumber(accountMetrics.pagarVencido), accountMetrics.pagarVencidasCount + " conta(s)"],
      ["Contas a receber pendentes", centsToNumber(accountMetrics.receberPendente), accountMetrics.receberPendentesCount + " conta(s)"],
      ["Contas a receber vencidas", centsToNumber(accountMetrics.receberVencido), accountMetrics.receberVencidasCount + " conta(s)"],
      ["Contas a pagar que vencem hoje", centsToNumber(accountMetrics.pagarHoje), "Data local America/Cuiaba"],
      ["Contas a receber que vencem hoje", centsToNumber(accountMetrics.receberHoje), "Data local America/Cuiaba"],
      ["EBITDA / EBIT", "N/D", "Faltam depreciação, amortização e classificação contábil"],
      ["Score π / Capital Score", "N/D", "Sem modelo validado e variáveis suficientes"],
      ["GMD médio informado", average(suppliedGmd) ?? "N/D", suppliedGmd.length + " de " + animals.length + " animal(is) com GMD informado"],
      ["Rebanho exportado", rebanhoAccess.allowed ? animals.length : "Não incluído", rebanhoAccess.allowed ? "Benefício Rebanho validado" : "Benefício Rebanho inativo"],
      ["Pastagens exportadas", pastagemAccess.allowed ? pastagens.length : "Não incluído", pastagemAccess.allowed ? "Benefício Pastagem validado" : "Benefício Pastagem inativo"],
      ["Piquetes exportados", pastagemAccess.allowed ? piquetes.length : "Não incluído", pastagemAccess.allowed ? "Benefício Pastagem validado" : "Benefício Pastagem inativo"],
      ["Lotes de engorda exportados", engordaAccess.allowed ? lotesEngorda.length : "Não incluído", engordaAccess.allowed ? "Benefício Engorda validado" : "Benefício Engorda inativo"],
      ["Conciliação receita x view", revenueDifferenceCents === null ? "N/D" : centsToNumber(revenueDifferenceCents), "Detalhe menos vw_financeiro_resumo"],
      ["Conciliação despesa x view", expenseDifferenceCents === null ? "N/D" : centsToNumber(expenseDifferenceCents), "Detalhe menos vw_financeiro_resumo"],
    ];
    const wsResumo = XLSX.utils.aoa_to_sheet(resumo);
    wsResumo["!cols"] = [{ wch: 36 }, { wch: 24 }, { wch: 68 }];
    [1, 2, 3, 9, 10, 11, 12, 13, 14, 19, 20].forEach((row) => {
      const cell = wsResumo[XLSX.utils.encode_cell({ r: row, c: 1 })];
      if (cell && typeof cell.v === "number") cell.z = CURRENCY_FORMAT;
    });
    ["B5", "B6"].forEach((address) => {
      const cell = wsResumo[address];
      if (cell && typeof cell.v === "number") cell.z = PERCENT_FORMAT;
    });
    XLSX.utils.book_append_sheet(workbook, wsResumo, "Resumo");

    // ABA 2 – DRE gerencial; não se apresenta como demonstração contábil completa.
    const dre = [
      ["DESCRIÇÃO", "VALOR (R$)", "CRITÉRIO"],
      ["Receitas registradas", receitaReal, "Soma de lançamentos classificados como receita"],
      ["(-) Despesas registradas", despesaReal, "Soma de lançamentos classificados como despesa"],
      ["(=) Resultado operacional registrado", resultadoReal, "Receitas menos despesas"],
      ["Margem sobre receita", margemPercent === null ? "N/D" : margemPercent, "Resultado / receita × 100"],
      ["EBITDA", "N/D", "Sem depreciação e amortização identificadas"],
      ["EBIT", "N/D", "Sem depreciação e resultado financeiro segregados"],
      ["Resultado líquido contábil", "N/D", "Exige classificação contábil e ajustes adicionais"],
    ];
    const wsDre = XLSX.utils.aoa_to_sheet(dre);
    wsDre["!cols"] = [{ wch: 40 }, { wch: 24 }, { wch: 65 }];
    [1, 2, 3].forEach((row) => {
      const cell = wsDre[XLSX.utils.encode_cell({ r: row, c: 1 })];
      if (cell && typeof cell.v === "number") cell.z = CURRENCY_FORMAT;
    });
    if (wsDre["B5"] && typeof wsDre["B5"].v === "number") wsDre["B5"].z = PERCENT_FORMAT;
    XLSX.utils.book_append_sheet(workbook, wsDre, "DRE");

    // ABA 3 – Fluxo mensal por data de lançamento.
    const monthlyRows: any[][] = [["MÊS", "RECEITAS (R$)", "DESPESAS (R$)", "RESULTADO (R$)", "ACUMULADO (R$)", "LANÇAMENTOS"]];
    let cumulativeCents = 0n;
    for (const [month, totals] of [...monthly.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      const monthResult = totals.receita - totals.despesa;
      cumulativeCents += monthResult;
      monthlyRows.push([month, centsToNumber(totals.receita), centsToNumber(totals.despesa),
        centsToNumber(monthResult), centsToNumber(cumulativeCents), totals.quantidade]);
    }
    if (monthlyRows.length === 1) monthlyRows.push(["Sem movimentações com data válida", null, null, null, null, 0]);
    const wsMonthly = XLSX.utils.aoa_to_sheet(monthlyRows);
    wsMonthly["!cols"] = [{ wch: 20 }, { wch: 19 }, { wch: 19 }, { wch: 19 }, { wch: 22 }, { wch: 16 }];
    [1, 2, 3, 4].forEach((column) => applyNumberFormat(wsMonthly, column, CURRENCY_FORMAT));
    XLSX.utils.book_append_sheet(workbook, wsMonthly, "Fluxo Mensal");

    // ABA 4 – Categorias por natureza.
    const categoryRows: any[][] = [["TIPO", "CATEGORIA", "TOTAL (R$)", "% DO TIPO", "LANÇAMENTOS"]];
    const categoryEntries = [...categories.values()].sort((a, b) => {
      if (a.tipo !== b.tipo) return a.tipo.localeCompare(b.tipo);
      return a.valor === b.valor ? 0 : a.valor > b.valor ? -1 : 1;
    });
    for (const item of categoryEntries) {
      const base = item.tipo === "receita" ? receitaCents : despesaCents;
      categoryRows.push([item.tipo, item.categoria, centsToNumber(item.valor),
        percentFromCents(item.valor, base), item.quantidade]);
    }
    if (categoryRows.length === 1) categoryRows.push(["Sem categorias classificadas", "—", null, null, 0]);
    const wsCategories = XLSX.utils.aoa_to_sheet(categoryRows);
    wsCategories["!cols"] = [{ wch: 16 }, { wch: 32 }, { wch: 20 }, { wch: 18 }, { wch: 16 }];
    applyNumberFormat(wsCategories, 2, CURRENCY_FORMAT);
    applyNumberFormat(wsCategories, 3, PERCENT_FORMAT);
    XLSX.utils.book_append_sheet(workbook, wsCategories, "Categorias");

    // ABA 5 – Metodologia e limitações.
    const methodology = [
      ["INDICADOR / REGRA", "METODOLOGIA"],
      ["Fonte financeira", "financeiro_movimentos_unificados_view, filtrada pelo user_id autenticado e paginada até o fim."],
      ["Precisão monetária", "Somas internas em centavos inteiros (BigInt); valores inválidos são excluídos e contabilizados."],
      ["Resultado operacional registrado", "Receitas classificadas menos despesas classificadas; não substitui lucro contábil."],
      ["Margem sobre receita", "Resultado operacional registrado dividido pela receita registrada, multiplicado por 100."],
      ["Resultado sobre despesas", "Resultado operacional dividido pelas despesas registradas. Não é ROI sobre capital investido."],
      ["Fluxo mensal", "Agrupamento pela data do lançamento; não é fluxo de caixa por data efetiva de liquidação."],
      ["Contas vencidas", "Contas pendentes com vencimento anterior à data local America/Cuiaba. Pagas e canceladas ficam fora do saldo pendente."],
      ["EBITDA / EBIT / lucro contábil", "Não calculados: faltam depreciação, amortização, juros segregados e plano de contas completo."],
      ["Score π / Capital Score", "Não calculados por esta exportação; exigem modelo validado, variáveis e critérios explícitos."],
      ["GMD", "Somente média dos GMDs já informados. Não inferido sem datas de pesagem confiáveis."],
      ["Peso atual", "Médias e totais consideram apenas registros com peso_atual preenchido; peso de entrada não substitui o atual."],
      ["Lotação real", "Não calculada: requer vínculo validado entre animais, UA, piquetes, área e ocupação na mesma data."],
      ["Pastagem", pastagemAccess.allowed ? "Dados consultados em public.pastagem, filtrados pelo user_id autenticado." : "Não incluído: benefício Pastagem não habilitado."],
      ["Piquetes", pastagemAccess.allowed ? "Dados consultados em public.piquetes, filtrados pelo user_id autenticado e relacionados pelo pastagem_id." : "Não incluído: benefício Pastagem não habilitado."],
      ["Engorda", engordaAccess.allowed ? "Dados consultados em public.engorda, filtrados pelo user_id autenticado." : "Não incluído: benefício Engorda não habilitado."],
      ["Tributação", "Este arquivo é gerencial. Não constitui apuração tributária, escrituração oficial, documento fiscal ou declaração transmitida ao governo."],
      ["Conciliação", "Diferença entre o detalhe e vw_financeiro_resumo; divergências precisam ser investigadas."],
    ];
    const wsMethodology = XLSX.utils.aoa_to_sheet(methodology);
    wsMethodology["!cols"] = [{ wch: 34 }, { wch: 110 }];
    XLSX.utils.book_append_sheet(workbook, wsMethodology, "Metodologia");

    // ABA 6 – Movimentações detalhadas.
    const mov = [
      ["DATA", "DESCRIÇÃO", "TIPO", "CATEGORIA", "ORIGEM", "VALOR (R$)"],
      ...movimentacoes.map((m: any) => {
        const amount = parseCents(m.valor);
        return [datePtBr(m.data), m.descricao || "—", m.tipo || "não classificado",
          m.categoria || "(Sem categoria)", m.origem || "—",
          amount === null ? null : centsToNumber(amount)];
      }),
    ];
    const wsMov = XLSX.utils.aoa_to_sheet(mov);
    wsMov["!cols"] = [{ wch: 15 }, { wch: 42 }, { wch: 17 }, { wch: 28 }, { wch: 25 }, { wch: 20 }];
    applyNumberFormat(wsMov, 5, CURRENCY_FORMAT);
    XLSX.utils.book_append_sheet(workbook, wsMov, "Movimentações");

    // ABA 7 – Contas a pagar.
    const pagar = contas.filter((c: any) => c.tipo === "pagar");
    const payableSheet = [
      ["VENCIMENTO", "DESCRIÇÃO", "VALOR (R$)", "FORNECEDOR", "STATUS", "SITUAÇÃO"],
      ...pagar.map((c: any) => {
        const value = parseCents(c.valor);
        return [datePtBr(c.vencimento), c.descricao || "—",
          value === null ? null : centsToNumber(value), c.fornecedor || "—",
          c.status || "pendente", accountSituation(c, today)];
      }),
    ];
    const wsPayable = XLSX.utils.aoa_to_sheet(payableSheet);
    wsPayable["!cols"] = [{ wch: 15 }, { wch: 40 }, { wch: 20 }, { wch: 30 }, { wch: 15 }, { wch: 24 }];
    applyNumberFormat(wsPayable, 2, CURRENCY_FORMAT);
    XLSX.utils.book_append_sheet(workbook, wsPayable, "Contas a Pagar");

    // ABA 8 – Contas a receber.
    const receber = contas.filter((c: any) => c.tipo === "receber");
    const receivableSheet = [
      ["VENCIMENTO", "DESCRIÇÃO", "VALOR (R$)", "CLIENTE", "STATUS", "SITUAÇÃO"],
      ...receber.map((c: any) => {
        const value = parseCents(c.valor);
        return [datePtBr(c.vencimento), c.descricao || "—",
          value === null ? null : centsToNumber(value), c.cliente || "—",
          c.status || "pendente", accountSituation(c, today)];
      }),
    ];
    const wsReceivable = XLSX.utils.aoa_to_sheet(receivableSheet);
    wsReceivable["!cols"] = [{ wch: 15 }, { wch: 40 }, { wch: 20 }, { wch: 30 }, { wch: 15 }, { wch: 24 }];
    applyNumberFormat(wsReceivable, 2, CURRENCY_FORMAT);
    XLSX.utils.book_append_sheet(workbook, wsReceivable, "Contas a Receber");

    // ABA 9 – Rebanho: fonte oficial public.animais.
    // Dados ausentes permanecem vazios; não substituir peso atual por peso de entrada.
    if (rebanhoAccess.allowed) {
      const reb = [
        ["BRINCO", "LOTE", "SEXO", "RAÇA", "PESO ENTRADA (KG)", "PESO ATUAL (KG)", "GMD INFORMADO (KG/DIA)", "DATA VACINA", "PIQUETE ATUAL"],
        ...rebanho.map((r: any) => [
          r.brinco || "—", r.lote || "—", r.sexo || "—", r.raca || "—",
          finiteMetric(r.peso_entrada), finiteMetric(r.peso_atual), finiteMetric(r.gmd, true),
          datePtBr(r.data_vacina), r.piquete_atual || "—",
        ]),
      ];
      const wsReb = XLSX.utils.aoa_to_sheet(reb);
      wsReb["!cols"] = [
        { wch: 16 }, { wch: 18 }, { wch: 12 }, { wch: 18 },
        { wch: 19 }, { wch: 19 }, { wch: 22 }, { wch: 15 }, { wch: 20 },
      ];
      [4, 5, 6].forEach((column) => applyNumberFormat(wsReb, column, NUMBER_FORMAT));
      XLSX.utils.book_append_sheet(workbook, wsReb, "Rebanho");

      // ABA 10 – Indicadores de rebanho e distribuição.
      const animalIndicators: any[][] = [
        ["INDICADOR", "VALOR", "COBERTURA / CRITÉRIO"],
        ["Animais cadastrados", animals.length, "Contagem da fonte oficial"],
        ["Animais com peso de entrada", entryWeights.length,
          (animals.length ? (entryWeights.length / animals.length * 100).toFixed(2) : "0.00") + "% da base"],
        ["Animais com peso atual", currentWeights.length,
          (animals.length ? (currentWeights.length / animals.length * 100).toFixed(2) : "0.00") + "% da base"],
        ["Peso atual total informado (kg)", currentWeights.reduce((total, value) => total + value, 0),
          "Soma dos pesos atuais preenchidos; sem extrapolação"],
        ["Peso atual médio (kg)", average(currentWeights) ?? "N/D", currentWeights.length + " registro(s)"],
        ["Peso de entrada médio (kg)", average(entryWeights) ?? "N/D", entryWeights.length + " registro(s)"],
        ["GMD médio informado (kg/dia)", average(suppliedGmd) ?? "N/D",
          suppliedGmd.length + " registro(s); não recalculado"],
        ["Cobertura de GMD", (animals.length ? (suppliedGmd.length / animals.length * 100).toFixed(2) : "0.00") + "%",
          "GMD ausente não é convertido em zero"],
        [],
        ["DIMENSÃO", "CATEGORIA", "ANIMAIS", "PESO ATUAL MÉDIO (KG)", "GMD MÉDIO INFORMADO (KG/DIA)"],
      ];

      for (const [field, label] of [["lote", "Lote"], ["raca", "Raça"], ["sexo", "Sexo"]] as const) {
        for (const [category, group] of buildAnimalGroups(field)) {
          animalIndicators.push([label, category, group.quantidade,
            average(group.pesos), average(group.gmds)]);
        }
      }

      const wsAnimalIndicators = XLSX.utils.aoa_to_sheet(animalIndicators);
      wsAnimalIndicators["!cols"] = [{ wch: 22 }, { wch: 28 }, { wch: 14 }, { wch: 23 }, { wch: 32 }];
      [3, 4].forEach((column) => applyNumberFormat(wsAnimalIndicators, column, NUMBER_FORMAT));
      XLSX.utils.book_append_sheet(workbook, wsAnimalIndicators, "Indicadores Rebanho");
    }

    // ABA 11 – Pastagens.
    if (pastagemAccess.allowed) {
      const pastureRows: any[][] = [
        ["PASTAGEM", "FORRAGEM", "ÁREA (HA)", "PLANTIO", "ÚLTIMA ADUBAÇÃO", "MANEJO", "IRRIGAÇÃO", "QUALIDADE DO SOLO", "NUTRIENTE", "PRODUTIVIDADE ESTIMADA", "ESPÉCIE", "CAPACIDADE DE SUPORTE", "OBSERVAÇÕES"],
        ...pastagens.map((item: any) => [
          item.nome || "—", item.tipo_forragem || "—", finiteMetric(item.area),
          datePtBr(item.data_plantio), datePtBr(item.data_ultima_adubacao),
          item.tipo_manejo || "—", item.irrigacao || "—", item.qualidade_solo || "—",
          item.nutriente_indicado || "—", finiteMetric(item.produtividade_estimada),
          item.especie_animal || "—", finiteMetric(item.capacidade_suporte),
          item.observacoes || "—",
        ]),
      ];
      if (pastureRows.length === 1) pastureRows.push(["Sem pastagens registradas"]);
      const wsPasture = XLSX.utils.aoa_to_sheet(pastureRows);
      wsPasture["!cols"] = [
        { wch: 26 }, { wch: 22 }, { wch: 14 }, { wch: 15 }, { wch: 18 },
        { wch: 20 }, { wch: 16 }, { wch: 20 }, { wch: 20 }, { wch: 24 },
        { wch: 18 }, { wch: 24 }, { wch: 45 },
      ];
      [2, 9, 11].forEach((column) => applyNumberFormat(wsPasture, column, NUMBER_FORMAT));
      XLSX.utils.book_append_sheet(workbook, wsPasture, "Pastagens");

      // ABA 12 – Piquetes relacionados à pastagem de origem.
      const pastureNameById = new Map(
        pastagens.map((item: any) => [String(item.id), String(item.nome || "—")])
      );
      const paddockRows: any[][] = [
        ["PASTAGEM", "NÚMERO", "PIQUETE", "ÁREA (HA)", "TIPO DE PASTO", "CAPACIDADE (UA)", "STATUS", "CRIADO EM", "ATUALIZADO EM"],
        ...piquetes.map((item: any) => [
          pastureNameById.get(String(item.pastagem_id)) || "Pastagem não identificada",
          finiteMetric(item.numero), item.nome || "—", finiteMetric(item.area_ha),
          item.tipo_pasto || "—", finiteMetric(item.capacidade_ua), item.status || "—",
          datePtBr(item.criado_em), datePtBr(item.atualizado_em),
        ]),
      ];
      if (paddockRows.length === 1) paddockRows.push(["Sem piquetes registrados"]);
      const wsPaddocks = XLSX.utils.aoa_to_sheet(paddockRows);
      wsPaddocks["!cols"] = [
        { wch: 26 }, { wch: 12 }, { wch: 24 }, { wch: 14 }, { wch: 22 },
        { wch: 18 }, { wch: 18 }, { wch: 15 }, { wch: 15 },
      ];
      [1, 3, 5].forEach((column) => applyNumberFormat(wsPaddocks, column, NUMBER_FORMAT));
      XLSX.utils.book_append_sheet(workbook, wsPaddocks, "Piquetes");

      const pastureArea = pastagens.reduce(
        (total: number, item: any) => total + (finiteMetric(item.area) ?? 0), 0
      );
      const paddockArea = piquetes.reduce(
        (total: number, item: any) => total + (finiteMetric(item.area_ha) ?? 0), 0
      );
      const pastureSummary = [
        ["INDICADOR", "VALOR", "CRITÉRIO"],
        ["Pastagens cadastradas", pastagens.length, "Tabela public.pastagem"],
        ["Área cadastrada de pastagens (ha)", pastureArea, "Soma de area preenchida em public.pastagem"],
        ["Piquetes cadastrados", piquetes.length, "Tabela public.piquetes"],
        ["Área cadastrada dos piquetes (ha)", paddockArea, "Soma de area_ha; não somada à área de pastagens"],
        ["Capacidade total informada (UA)", piquetes.reduce((total: number, item: any) => total + (finiteMetric(item.capacidade_ua) ?? 0), 0), "Soma de capacidades informadas; não equivale à lotação real atual"],
      ];
      const wsPastureSummary = XLSX.utils.aoa_to_sheet(pastureSummary);
      wsPastureSummary["!cols"] = [{ wch: 42 }, { wch: 24 }, { wch: 75 }];
      applyNumberFormat(wsPastureSummary, 1, NUMBER_FORMAT);
      XLSX.utils.book_append_sheet(workbook, wsPastureSummary, "Resumo Pastagem");
    }

    // ABA 13 – Engorda e custos alimentares.
    if (engordaAccess.allowed) {
      const engordaRows: any[][] = [
        ["LOTE", "PESO INICIAL (KG)", "PESO FINAL (KG)", "GMD INFORMADO (KG/DIA)", "DURAÇÃO (DIAS)", "INÍCIO", "FIM", "RAÇÃO", "SUPLEMENTO", "SILAGEM", "NUTRIENTE PRINCIPAL", "CONSUMO DIÁRIO", "EFICIÊNCIA DE CONVERSÃO", "CUSTO ALIMENTAR / DIA (R$)", "OBSERVAÇÕES NUTRICIONAIS"],
        ...lotesEngorda.map((item: any) => [
          item.lote || "—", finiteMetric(item.peso_inicial), finiteMetric(item.peso_final),
          finiteMetric(item.gmd, true), finiteMetric(item.duracao_dias),
          datePtBr(item.data_inicio), datePtBr(item.data_fim), item.tipo_racao || "—",
          item.suplemento || "—", item.silagem || "—", item.nutriente_principal || "—",
          finiteMetric(item.consumo_diario), finiteMetric(item.eficiencia_conversao),
          finiteMetric(item.custo_alimentar_dia), item.observacoes_nutricao || "—",
        ]),
      ];
      if (engordaRows.length === 1) engordaRows.push(["Sem lotes de engorda registrados"]);
      const wsEngorda = XLSX.utils.aoa_to_sheet(engordaRows);
      wsEngorda["!cols"] = [
        { wch: 22 }, { wch: 18 }, { wch: 18 }, { wch: 22 }, { wch: 16 },
        { wch: 15 }, { wch: 15 }, { wch: 22 }, { wch: 22 }, { wch: 22 },
        { wch: 22 }, { wch: 18 }, { wch: 24 }, { wch: 24 }, { wch: 48 },
      ];
      [1, 2, 3, 11, 12].forEach((column) => applyNumberFormat(wsEngorda, column, NUMBER_FORMAT));
      applyNumberFormat(wsEngorda, 13, CURRENCY_FORMAT);
      XLSX.utils.book_append_sheet(workbook, wsEngorda, "Engorda");

      const suppliedGmd = lotesEngorda
        .map((item: any) => finiteMetric(item.gmd, true))
        .filter((value: number | null): value is number => value !== null);
      const conversion = lotesEngorda
        .map((item: any) => finiteMetric(item.eficiencia_conversao))
        .filter((value: number | null): value is number => value !== null);
      const engordaSummary = [
        ["INDICADOR", "VALOR", "CRITÉRIO"],
        ["Lotes registrados", lotesEngorda.length, "Tabela public.engorda"],
        ["Lotes com GMD informado", suppliedGmd.length, "GMD não é inferido sem pesagens e datas válidas"],
        ["GMD médio informado (kg/dia)", average(suppliedGmd) ?? "N/D", "Média simples dos valores preenchidos"],
        ["Lotes com eficiência de conversão", conversion.length, "Somente valores registrados"],
        ["Eficiência de conversão média", average(conversion) ?? "N/D", "Média simples dos valores preenchidos"],
      ];
      const wsEngordaSummary = XLSX.utils.aoa_to_sheet(engordaSummary);
      wsEngordaSummary["!cols"] = [{ wch: 42 }, { wch: 24 }, { wch: 78 }];
      applyNumberFormat(wsEngordaSummary, 1, NUMBER_FORMAT);
      XLSX.utils.book_append_sheet(workbook, wsEngordaSummary, "Resumo Engorda");
    }

    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename=relatorio_completo_${new Date().toISOString().slice(0,10)}.xlsx`,
        "Cache-Control": "private, no-store, no-cache, must-revalidate",
      },
    });
  } catch (error: any) {
    console.error("[Relatório Completo] Erro:", error);
    return NextResponse.json({ error: error.message || "Erro ao gerar relatório" }, { status: 500 });
  }
}