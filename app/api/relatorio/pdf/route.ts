import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
const PDFDocument: any = require("pdfkit");
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

const HEADERS = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate",
};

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

function money(value: unknown): string {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return "—";
  return parsed.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 2,
  });
}

function number(value: unknown, digits = 2): string {
  if (value === null || value === undefined || value === "") return "—";
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return "—";
  return parsed.toLocaleString("pt-BR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function datePtBr(value: unknown): string {
  if (!value) return "—";
  const raw = String(value).slice(0, 10);
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "—";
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
  const fraction = (match[3] || "").padEnd(3, "0");
  let cents = BigInt(match[2]) * 100n + BigInt(fraction.slice(0, 2) || "0");
  if (fraction.charAt(2) >= "5") cents += 1n;
  return cents * sign;
}

function centsToNumber(value: bigint): number {
  return Number(value) / 100;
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

function pdfResponse(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: HEADERS });
}

function addSection(doc: any, title: string) {
  if (doc.y > 700) doc.addPage();
  doc.moveDown(0.7);
  doc.font("Helvetica-Bold").fontSize(13).fillColor("#17452d").text(title);
  doc.moveTo(44, doc.y + 3).lineTo(551, doc.y + 3).strokeColor("#b7d8c4").stroke();
  doc.moveDown(0.55);
  doc.font("Helvetica").fontSize(8).fillColor("#26352c");
}

function addParagraph(doc: any, text: string, options: { muted?: boolean } = {}) {
  if (doc.y > 740) doc.addPage();
  doc.font("Helvetica").fontSize(8).fillColor(options.muted ? "#617367" : "#26352c")
    .text(text, { width: 505, lineGap: 2 });
  doc.moveDown(0.35);
}

function addMetricGrid(
  doc: any,
  metrics: Array<{ label: string; value: string; note: string }>
) {
  const left = 44;
  const gap = 10;
  const width = (507 - gap) / 2;
  const height = 48;

  for (let index = 0; index < metrics.length; index += 2) {
    if (doc.y + height > 742) doc.addPage();
    const y = doc.y;
    for (let col = 0; col < 2; col += 1) {
      const item = metrics[index + col];
      if (!item) continue;
      const x = left + col * (width + gap);
      doc.roundedRect(x, y, width, height, 6).fillAndStroke("#f1f7f2", "#d4e6d9");
      doc.font("Helvetica").fontSize(7).fillColor("#60776a")
        .text(item.label, x + 9, y + 7, { width: width - 18, height: 10, ellipsis: true });
      doc.font("Helvetica-Bold").fontSize(12).fillColor("#173c28")
        .text(item.value, x + 9, y + 19, { width: width - 18, height: 15, ellipsis: true });
      doc.font("Helvetica").fontSize(6).fillColor("#6c7c71")
        .text(item.note, x + 9, y + 36, { width: width - 18, height: 8, ellipsis: true });
    }
    doc.y = y + height + 7;
  }
}

function addSimpleTable(
  doc: any,
  headers: string[],
  rows: string[][],
  widths: number[]
) {
  const left = 44;
  const totalWidth = widths.reduce((sum, value) => sum + value, 0);
  const rowHeight = 17;

  const drawHeader = () => {
    if (doc.y + rowHeight > 742) doc.addPage();
    const y = doc.y;
    doc.rect(left, y, totalWidth, rowHeight).fill("#e7f1e9");
    let x = left;
    headers.forEach((header, index) => {
      doc.font("Helvetica-Bold").fontSize(6.5).fillColor("#234b33")
        .text(header, x + 3, y + 5, { width: widths[index] - 6, height: 8, ellipsis: true });
      x += widths[index];
    });
    doc.y = y + rowHeight;
  };

  drawHeader();
  for (const row of rows) {
    if (doc.y + rowHeight > 748) {
      doc.addPage();
      drawHeader();
    }
    const y = doc.y;
    if (Math.floor((y - 17) / rowHeight) % 2 === 0) {
      doc.rect(left, y, totalWidth, rowHeight).fill("#fbfdfb");
    }
    let x = left;
    row.forEach((value, index) => {
      doc.font("Helvetica").fontSize(6.5).fillColor("#28382e")
        .text(String(value ?? "—"), x + 3, y + 5, {
          width: widths[index] - 6,
          height: 8,
          ellipsis: true,
        });
      x += widths[index];
    });
    doc.y = y + rowHeight;
  }
  doc.moveDown(0.4);
}

function addMonthlyChart(
  doc: any,
  rows: Array<{ month: string; revenue: number; expenses: number }>
) {
  if (rows.length === 0) {
    addParagraph(doc, "Sem movimentações com data válida para construir o gráfico.");
    return;
  }

  if (doc.y + 160 > 740) doc.addPage();
  const x = 54;
  const y = doc.y + 10;
  const chartWidth = 480;
  const chartHeight = 125;
  const maxValue = Math.max(1, ...rows.flatMap((row) => [row.revenue, row.expenses]));
  const groupWidth = chartWidth / rows.length;

  doc.font("Helvetica").fontSize(7).fillColor("#607367").text("Entradas e saídas registradas por mês (R$)", x, doc.y);
  const baseY = y + chartHeight - 18;

  doc.moveTo(x, baseY).lineTo(x + chartWidth, baseY).strokeColor("#aabbb0").stroke();

  rows.slice(-12).forEach((row, index) => {
    const center = x + groupWidth * index + groupWidth / 2;
    const barMax = Math.max(8, Math.min(72, groupWidth * 0.28));
    const revenueHeight = (row.revenue / maxValue) * (chartHeight - 35);
    const expenseHeight = (row.expenses / maxValue) * (chartHeight - 35);

    doc.rect(center - barMax - 2, baseY - revenueHeight, barMax, revenueHeight).fill("#16845b");
    doc.rect(center + 2, baseY - expenseHeight, barMax, expenseHeight).fill("#d4a23b");
    doc.font("Helvetica").fontSize(6).fillColor("#58685d")
      .text(row.month, center - groupWidth / 2, baseY + 4, {
        width: groupWidth,
        align: "center",
        height: 9,
        ellipsis: true,
      });
  });

  doc.y = baseY + 22;
  doc.font("Helvetica").fontSize(7).fillColor("#16845b").text("■ Entradas", x, doc.y);
  doc.font("Helvetica").fillColor("#b18425").text("■ Saídas", x + 75, doc.y);
  doc.y += 12;
}

function createPdfBuffer(
  data: {
    userId: string;
    financeiro: any;
    movimentacoes: any[];
    contas: any[];
    rebanho: any[];
    pastagens: any[];
    piquetes: any[];
    lotesEngorda: any[];
    includeRebanho: boolean;
    includePastagem: boolean;
    includeEngorda: boolean;
  }
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margins: { top: 42, bottom: 42, left: 44, right: 44 },
      info: {
        Title: "Relatório Operacional 360° — PecuariaTech",
        Author: "PecuariaTech",
        Subject: "Relatório gerencial financeiro e agropecuário",
      },
    });
    const chunks: Buffer[] = [];

    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("error", reject);
    doc.on("end", () => resolve(Buffer.concat(chunks)));

    let revenueCents = 0n;
    let expenseCents = 0n;
    const monthlyMap = new Map<string, { revenue: bigint; expenses: bigint }>();

    for (const row of data.movimentacoes) {
      const amount = parseCents(row.valor);
      if (amount === null) continue;

      const type = String(row.tipo).toLowerCase();
      if (type !== "receita" && type !== "despesa") continue;

      if (type === "receita") revenueCents += amount;
      if (type === "despesa") expenseCents += amount;

      const date = String(row.data ?? "").slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(date)) continue;
      const item = monthlyMap.get(date) ?? { revenue: 0n, expenses: 0n };
      if (type === "receita") item.revenue += amount;
      if (type === "despesa") item.expenses += amount;
      monthlyMap.set(date, item);
    }

    const revenue = centsToNumber(revenueCents);
    const expenses = centsToNumber(expenseCents);
    const result = centsToNumber(revenueCents - expenseCents);
    const margin = revenueCents !== 0n
      ? Number(((revenueCents - expenseCents) * 10000n / revenueCents)) / 100
      : null;
    const summaryRevenueCents = parseCents(data.financeiro?.total_receitas);
    const reconciliationDifference = summaryRevenueCents === null
      ? null
      : centsToNumber(revenueCents - summaryRevenueCents);

    const monthly = [...monthlyMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-12)
      .map(([month, value]) => ({
        month: new Intl.DateTimeFormat("pt-BR", { month: "short", year: "2-digit", timeZone: "America/Cuiaba" })
          .format(new Date(`${month}-01T12:00:00-04:00`)),
        revenue: centsToNumber(value.revenue),
        expenses: centsToNumber(value.expenses),
      }));

    const today = todayInCuiaba();
    const pendingPayables = data.contas.filter((item) =>
      item.tipo === "pagar" && String(item.status || "pendente").toLowerCase() === "pendente"
    );
    const pendingReceivables = data.contas.filter((item) =>
      item.tipo === "receber" && String(item.status || "pendente").toLowerCase() === "pendente"
    );
    const sumAccounts = (rows: any[]) => centsToNumber(rows.reduce(
      (sum, row) => sum + (parseCents(row.valor) ?? 0n),
      0n
    ));

    doc.font("Helvetica-Bold").fontSize(9).fillColor("#16845b").text("PECUARIATECH • CENTRO OPERACIONAL 360°");
    doc.moveDown(0.5);
    doc.font("Helvetica-Bold").fontSize(22).fillColor("#143b27").text("Relatório Operacional Inteligente");
    doc.moveDown(0.3);
    doc.font("Helvetica").fontSize(8).fillColor("#617367")
      .text(`Emitido em ${datePtBr(today)} • Conta autenticada • Somente dados disponíveis nas fontes oficiais`);
    doc.moveDown(1);

    addSection(doc, "Resumo executivo");
    addMetricGrid(doc, [
      { label: "Receita registrada", value: money(revenue), note: "Lançamentos classificados como receita" },
      { label: "Despesas registradas", value: money(expenses), note: "Lançamentos classificados como despesa" },
      { label: "Resultado operacional registrado", value: money(result), note: "Receitas menos despesas registradas" },
      { label: "Margem sobre receita", value: margin === null ? "N/D" : `${number(margin)}%`, note: "Não equivale a lucro líquido contábil" },
      { label: "Movimentações analisadas", value: String(data.movimentacoes.length), note: "View financeira unificada" },
      { label: "Contas a pagar pendentes", value: money(sumAccounts(pendingPayables)), note: `${pendingPayables.length} conta(s) pendentes` },
      { label: "Contas a receber pendentes", value: money(sumAccounts(pendingReceivables)), note: `${pendingReceivables.length} conta(s) pendentes` },
      { label: "Animais cadastrados", value: data.includeRebanho ? String(data.rebanho.length) : "Não incluído", note: "Benefício Rebanho" },
    ]);

    addSection(doc, "DRE gerencial simplificada");
    addSimpleTable(
      doc,
      ["Indicador", "Valor", "Critério"],
      [
        ["Receitas registradas", money(revenue), "Soma das receitas classificadas"],
        ["Despesas registradas", money(expenses), "Soma das despesas classificadas"],
        ["Resultado operacional", money(result), "Receitas menos despesas"],
        ["Margem sobre receita", margin === null ? "N/D" : `${number(margin)}%`, "Resultado / receita"],
        ["EBITDA / EBIT / lucro contábil", "N/D", "Exigem plano de contas e ajustes contábeis"],
        ["Conciliação detalhe x resumo", reconciliationDifference === null ? "N/D" : money(reconciliationDifference), "Detalhe menos vw_financeiro_resumo; diferenças exigem análise"],
      ],
      [150, 112, 245]
    );

    addSection(doc, "Movimentação financeira por competência");
    addMonthlyChart(doc, monthly);

    const categoryTotals = new Map<string, bigint>();
    for (const row of data.movimentacoes) {
      const type = String(row.tipo || "").toLowerCase();
      if (type !== "receita" && type !== "despesa") continue;
      const amount = parseCents(row.valor);
      if (amount === null) continue;
      const category = String(row.categoria || "(Sem categoria)");
      const key = `${type} • ${category}`;
      categoryTotals.set(key, (categoryTotals.get(key) ?? 0n) + amount);
    }
    const categoryRows = [...categoryTotals.entries()]
      .sort((a, b) => {
        const absA = a[1] < 0n ? -a[1] : a[1];
        const absB = b[1] < 0n ? -b[1] : b[1];
        return absA === absB ? 0 : absA > absB ? -1 : 1;
      })
      .slice(0, 15)
      .map(([name, value]) => [name, money(centsToNumber(value))]);
    addSection(doc, "Principais categorias financeiras");
    addSimpleTable(doc, ["Natureza • categoria", "Total registrado"], categoryRows.length ? categoryRows : [["Sem categorias classificadas", "—"]], [350, 157]);

    if (data.includeRebanho) {
      const validWeights = data.rebanho
        .map((row) => Number(row.peso_atual))
        .filter((value) => Number.isFinite(value) && value > 0);
      const averageWeight = validWeights.length
        ? validWeights.reduce((sum, value) => sum + value, 0) / validWeights.length
        : null;

      addSection(doc, "Rebanho e rastreabilidade");
      addMetricGrid(doc, [
        { label: "Animais cadastrados", value: String(data.rebanho.length), note: "Fonte public.animais" },
        { label: "Peso atual médio", value: averageWeight === null ? "N/D" : `${number(averageWeight)} kg`, note: `${validWeights.length} registro(s) com peso atual válido` },
      ]);
      addSimpleTable(
        doc,
        ["Brinco", "Lote", "Raça", "Peso atual", "Piquete"],
        data.rebanho.slice(0, 35).map((row) => [
          String(row.brinco || "—"),
          String(row.lote || "—"),
          String(row.raca || "—"),
          row.peso_atual === null ? "—" : `${number(row.peso_atual)} kg`,
          String(row.piquete_atual || "—"),
        ]),
        [75, 95, 110, 95, 132]
      );
      if (data.rebanho.length > 35) addParagraph(doc, `O PDF apresenta os primeiros 35 animais; o Excel contém a listagem completa.`, { muted: true });
    }

    if (data.includePastagem) {
      addSection(doc, "Pastagens e piquetes");
      const area = data.pastagens.reduce((sum, row) => sum + (Number(row.area) || 0), 0);
      const paddockArea = data.piquetes.reduce((sum, row) => sum + (Number(row.area_ha) || 0), 0);
      addMetricGrid(doc, [
        { label: "Pastagens", value: String(data.pastagens.length), note: "Registros da tabela public.pastagem" },
        { label: "Área cadastrada", value: `${number(area)} ha`, note: "Soma das áreas de pastagem" },
        { label: "Piquetes", value: String(data.piquetes.length), note: "Registros da tabela public.piquetes" },
        { label: "Área dos piquetes", value: `${number(paddockArea)} ha`, note: "Exibida separadamente, sem duplicar área" },
      ]);
      addSimpleTable(
        doc,
        ["Pastagem", "Forragem", "Área (ha)", "Manejo"],
        data.pastagens.slice(0, 25).map((row) => [
          String(row.nome || "—"),
          String(row.tipo_forragem || "—"),
          number(row.area),
          String(row.tipo_manejo || "—"),
        ]),
        [165, 125, 80, 137]
      );
      addSimpleTable(
        doc,
        ["Piquete", "Pastagem ID", "Área (ha)", "Capacidade UA", "Status"],
        data.piquetes.slice(0, 30).map((row) => [
          String(row.nome || row.numero || "—"),
          String(row.pastagem_id || "—").slice(0, 18),
          number(row.area_ha),
          number(row.capacidade_ua),
          String(row.status || "—"),
        ]),
        [105, 145, 80, 90, 87]
      );
    }

    if (data.includeEngorda) {
      addSection(doc, "Engorda e desempenho zootécnico");
      const gmdValues = data.lotesEngorda
        .map((row) => Number(row.gmd))
        .filter((value) => Number.isFinite(value));
      const averageGmd = gmdValues.length
        ? gmdValues.reduce((sum, value) => sum + value, 0) / gmdValues.length
        : null;
      addMetricGrid(doc, [
        { label: "Lotes registrados", value: String(data.lotesEngorda.length), note: "Fonte public.engorda" },
        { label: "GMD médio informado", value: averageGmd === null ? "N/D" : `${number(averageGmd, 3)} kg/dia`, note: `${gmdValues.length} lote(s) com GMD informado` },
      ]);
      addSimpleTable(
        doc,
        ["Lote", "Peso inicial", "Peso final", "GMD", "Duração"],
        data.lotesEngorda.slice(0, 30).map((row) => [
          String(row.lote || "—"),
          row.peso_inicial == null ? "—" : `${number(row.peso_inicial)} kg`,
          row.peso_final == null ? "—" : `${number(row.peso_final)} kg`,
          row.gmd == null ? "—" : `${number(row.gmd, 3)}`,
          row.duracao_dias == null ? "—" : String(row.duracao_dias),
        ]),
        [145, 95, 95, 75, 97]
      );
    }

    addSection(doc, "Metodologia e limites de interpretação");
    [
      "Os valores financeiros são derivados de lançamentos registrados e classificados. A data utilizada é a data do lançamento, não a data de liquidação bancária.",
      "Resultado operacional e margem gerencial não substituem demonstrações contábeis, lucro líquido ou conciliação bancária.",
      "Pesos, GMD, capacidade de suporte, consumo e eficiência são apresentados conforme registrados. Valores ausentes não são estimados.",
      "Áreas de pastagens e de piquetes são exibidas separadamente para evitar dupla contagem.",
      "Este documento é um relatório gerencial. Não é nota fiscal, escrituração oficial, apuração tributária, declaração fiscal ou comprovante de transmissão ao governo.",
      "A inclusão de cada módulo respeita os benefícios ativos do plano contratado.",
    ].forEach((line) => addParagraph(doc, `• ${line}`, { muted: true }));

    doc.end();
  });
}

export async function GET(req: NextRequest) {
  try {
    const operationalAccess = await requireNonRtvOperationalAccess();
    if (operationalAccess.allowed === false) {
      return pdfResponse(operationalAccess.reason, operationalAccess.status);
    }

    const financeAccess = await requireBenefitSSR("financeiro_profissional", req);
    if (!financeAccess.allowed) {
      return pdfResponse(financeAccess.reason, financeAccess.httpStatus);
    }

    const userId = operationalAccess.userId;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!url || !serviceKey) {
      return pdfResponse("Serviço de relatórios indisponível.", 503);
    }

    const supabase = createClient(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });

    const [{ data: financeiro, error: financeError }, movementResult, accountResult] = await Promise.all([
      supabase.from("vw_financeiro_resumo").select("*").eq("user_id", userId).maybeSingle(),
      fetchAllPages<any>((from, to) =>
        supabase
          .from("financeiro_movimentos_unificados_view")
          .select("*")
          .eq("user_id", userId)
          .order("data", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to)
      ),
      fetchAllPages<any>((from, to) =>
        supabase
          .from("contas")
          .select("*")
          .eq("user_id", userId)
          .order("vencimento", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to)
      ),
    ]);

    if (financeError || movementResult.error || accountResult.error) {
      console.error("[RELATORIO_PDF][FINANCE]", {
        finance: financeError?.code,
        movement: movementResult.error?.code,
        account: accountResult.error?.code,
      });
      return pdfResponse("Não foi possível consultar todas as fontes financeiras.", 500);
    }

    const [rebanhoGate, pastureGate, engordaGate] = await Promise.all([
      requireBenefitSSR("rebanho", req),
      requireBenefitSSR("pastagem", req),
      requireBenefitSSR("engorda_base", req),
    ]);

    for (const gate of [rebanhoGate, pastureGate, engordaGate]) {
      if (!gate.allowed && gate.httpStatus !== 403) {
        return pdfResponse(gate.reason, gate.httpStatus);
      }
    }

    let rebanho: any[] = [];
    let pastagens: any[] = [];
    let piquetes: any[] = [];
    let lotesEngorda: any[] = [];

    const optionalQueries: Array<Promise<void>> = [];

    if (rebanhoGate.allowed) {
      optionalQueries.push((async () => {
        const result = await fetchAllPages<any>((from, to) =>
          supabase
            .from("animais")
            .select("id,user_id,brinco,lote,sexo,raca,peso_entrada,peso_atual,gmd,data_vacina,piquete_atual,criado_em")
            .eq("user_id", userId)
            .order("criado_em", { ascending: false })
            .order("id", { ascending: true })
            .range(from, to)
        );
        if (result.error) throw new Error("rebanho_query_failed");
        rebanho = result.data;
      })());
    }

    if (pastureGate.allowed) {
      optionalQueries.push((async () => {
        const [pastures, paddocks] = await Promise.all([
          fetchAllPages<any>((from, to) =>
            supabase
              .from("pastagem")
              .select("id,user_id,nome,tipo_forragem,area,data_plantio,data_ultima_adubacao,tipo_manejo,irrigacao,qualidade_solo,nutriente_indicado,produtividade_estimada,especie_animal,capacidade_suporte,observacoes,criado_em")
              .eq("user_id", userId)
              .order("criado_em", { ascending: false })
              .order("id", { ascending: true })
              .range(from, to)
          ),
          fetchAllPages<any>((from, to) =>
            supabase
              .from("piquetes")
              .select("id,user_id,pastagem_id,numero,nome,area_ha,tipo_pasto,capacidade_ua,status,criado_em,atualizado_em")
              .eq("user_id", userId)
              .order("numero", { ascending: true })
              .order("id", { ascending: true })
              .range(from, to)
          ),
        ]);
        if (pastures.error || paddocks.error) throw new Error("pasture_query_failed");
        pastagens = pastures.data;
        piquetes = paddocks.data;
      })());
    }

    if (engordaGate.allowed) {
      optionalQueries.push((async () => {
        const result = await fetchAllPages<any>((from, to) =>
          supabase
            .from("engorda")
            .select("id,user_id,lote,peso_inicial,peso_final,gmd,duracao_dias,data_inicio,data_fim,tipo_racao,suplemento,silagem,nutriente_principal,consumo_diario,observacoes_nutricao,eficiencia_conversao,custo_alimentar_dia,criado_em")
            .eq("user_id", userId)
            .order("data_inicio", { ascending: false })
            .order("id", { ascending: true })
            .range(from, to)
        );
        if (result.error) throw new Error("engorda_query_failed");
        lotesEngorda = result.data;
      })());
    }

    try {
      await Promise.all(optionalQueries);
    } catch (error) {
      console.error("[RELATORIO_PDF][OPERATIONAL]", error);
      return pdfResponse("Não foi possível consultar todas as fontes operacionais habilitadas.", 500);
    }

    const buffer = await createPdfBuffer({
      userId,
      financeiro,
      movimentacoes: movementResult.data,
      contas: accountResult.data,
      rebanho,
      pastagens,
      piquetes,
      lotesEngorda,
      includeRebanho: rebanhoGate.allowed,
      includePastagem: pastureGate.allowed,
      includeEngorda: engordaGate.allowed,
    });

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        ...HEADERS,
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="relatorio_operacional_360_${todayInCuiaba()}.pdf"`,
      },
    });
  } catch (error) {
    console.error("[RELATORIO_PDF][UNHANDLED]", error);
    return pdfResponse("Não foi possível gerar o relatório PDF.", 500);
  }
}
