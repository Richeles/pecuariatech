import "server-only";

import { createHmac } from "node:crypto";

import { createClient } from "@supabase/supabase-js";
import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";

type SourceStatus = "available" | "empty" | "partial" | "unavailable";

type CountMetric = {
  source: string;
  status: SourceStatus;
  records: number | null;
  analyzedRecords: number;
  complete: boolean;
  issue?: string;
  note: string;
};

type SubscriptionMetric = {
  source: "public.assinaturas";
  status: SourceStatus;
  totalRecords: number | null;
  analyzedRecords: number;
  complete: boolean;
  activeRecords: number | null;
  plans: Record<string, number> | null;
  byStatus: Record<string, number> | null;
  issue?: string;
  note: string;
};

type GatewayMetric = {
  source: "public.financeiro_logs";
  status: SourceStatus;
  totalEvents: number | null;
  analyzedEvents: number;
  validatedEvents: number | null;
  unvalidatedEvents: number | null;
  complete: boolean;
  issue?: string;
  note: string;
};

type TenantFinanceMetric = {
  source: "public.vw_financeiro_resumo";
  status: SourceStatus;
  holders: number | null;
  quantidadeReceitas: number | null;
  quantidadeDespesas: number | null;
  totalMovimentacoes: number | null;
  complete: boolean;
  issue?: string;
  note: string;
};

type AdminFinanceMetric = {
  source: "public.vw_financeiro_resumo";
  status: SourceStatus;
  receitaBruta: number | null;
  despesas: number | null;
  resultadoOperacional: number | null;
  volumeMovimentado: number | null;
  quantidadeReceitas: number | null;
  quantidadeDespesas: number | null;
  totalMovimentacoes: number | null;
  complete: boolean;
  issue?: string;
  note: string;
};

type ProducerAccountsMetric = {
  source: "public.animais";
  status: SourceStatus;
  accountsWithHerd: number | null;
  animals: number | null;
  unresolvedOwners: number | null;
  analyzedAnimals: number;
  complete: boolean;
  issue?: string;
  note: string;
};

type CheckoutLeadMetric = {
  source: "public.leads_checkout_abandonado";
  status: SourceStatus;
  total: number | null;
  recovered: number | null;
  pending: number | null;
  unknownStatus: number | null;
  analyzedRecords: number;
  complete: boolean;
  issue?: string;
  note: string;
};

type ApplicationMetric = {
  source: "vercel_runtime_environment";
  environment: string;
  host: string | null;
  branch: string | null;
  commit: string | null;
  nuraGatewayConfigured: boolean;
  note: string;
};

type PricingMetric = {
  source: "public.planos_precos";
  status: SourceStatus;
  complete: boolean;
  records: Array<{
    codigo: string;
    precoAtual: number | null;
    precoMensal: number | null;
  }> | null;
  issue?: string;
  note: string;
};


type AuditDataset = {
  source: string;
  status: SourceStatus;
  totalRecords: number | null;
  analyzedRecords: number;
  includedRecords: number;
  complete: boolean;
  records: Array<Record<string, unknown>>;
  issue?: string;
  note: string;
};

type NuraExecutiveAuditDetails = {
  financeiroLancamentosTitulares: AuditDataset;
  financeiroLancamentosAdmin: AuditDataset;
  movimentacoesTitulares: AuditDataset;
  movimentacoesAdmin: AuditDataset;
  assinaturas: AuditDataset;
  concessoesGratuitas: AuditDataset;
  cooperativas: AuditDataset;
  trials: AuditDataset;
  pagamentosGateway: AuditDataset;
  rebanho: AuditDataset;
  movimentacoesRebanho: AuditDataset;
  dadosSensores: AuditDataset;
  engorda: AuditDataset;
  associacoesEngorda: AuditDataset;
  pastagens: AuditDataset;
  piquetes: AuditDataset;
  itensNutricao: AuditDataset;
  aplicacoesNutricao: AuditDataset;
  colaboradoresRTV: AuditDataset;
  carteiraRTV: AuditDataset;
  atribuicoesRTV: AuditDataset;
  comissoesRTV: AuditDataset;
  indicacoesRTV: AuditDataset;
  atividadesRTV: AuditDataset;
  leadsCheckout: AuditDataset;
};

type LoadedAuditDataset = {
  dataset: AuditDataset;
  rows: any[];
  queryComplete: boolean;
};

export type NuraOperationalSnapshot =
  | {
      authorized: false;
      status: 401 | 403 | 500 | 503;
      reason: string;
    }
  | {
      authorized: true;
      generatedAt: string;
      scope: "aggregated_operational_snapshot";
      auditoriaDetalhada: NuraExecutiveAuditDetails;
      aplicacao: ApplicationMetric;
      assinaturas: SubscriptionMetric;
      modulos: Record<string, CountMetric>;
      perfis: CountMetric;
      pagamentosGateway: GatewayMetric;
      precosConfigurados: PricingMetric;
      financeiroTitulares: TenantFinanceMetric;
      financeiroAdmin: AdminFinanceMetric;
      produtores: ProducerAccountsMetric;
      leadsCheckout: CheckoutLeadMetric;
      rtv: {
        colaboradoresAtivos: CountMetric;
        carteira: CountMetric;
        atribuicoes: CountMetric;
        comissoes: CountMetric;
        indicacoes: CountMetric;
        atividades: CountMetric;
      };
      telemetria: {
        status: "partial" | "not_connected";
        applicationLogs: boolean;
        apiLatency: boolean;
        pageUsage: boolean;
        authFailureEvents: boolean;
        note: string;
      };
      alertas: string[];
    };

function toFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}


function auditRef(prefix: string, value: unknown): string | null {
  if ((typeof value !== "string" && typeof value !== "number") || String(value).trim() === "") {
    return null;
  }
  const secret = process.env.NURA_INTERNAL_TOKEN || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) return null;
  const digest = createHmac("sha256", secret)
    .update(String(value))
    .digest("hex")
    .slice(0, 12);
  return `${prefix}_${digest}`;
}

function auditText(value: unknown, maxLength = 180): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  return value.trim()
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[e-mail omitido]")
    .slice(0, maxLength);
}

function emptyAuditDataset(source: string, note: string): AuditDataset {
  return {
    source,
    status: "empty",
    totalRecords: 0,
    analyzedRecords: 0,
    includedRecords: 0,
    complete: true,
    records: [],
    note,
  };
}

function unavailableAuditDataset(source: string, note: string): AuditDataset {
  return {
    source,
    status: "unavailable",
    totalRecords: null,
    analyzedRecords: 0,
    includedRecords: 0,
    complete: false,
    records: [],
    issue: "source_unavailable",
    note,
  };
}

function markAuditDatasetPartial(dataset: AuditDataset, note: string): AuditDataset {
  return {
    ...dataset,
    status: dataset.status === "unavailable" ? "unavailable" : "partial",
    complete: false,
    note: `${dataset.note} ${note}`.trim(),
  };
}

async function readAuditDataset(
  db: any,
  source: string,
  note: string,
  query: () => Promise<any>,
  includeLimit: number,
  mapRow: (row: any) => Record<string, unknown>
): Promise<LoadedAuditDataset> {
  try {
    const { data, error, count } = await query();
    if (error) {
      console.error("[NURA_DIRETORIA][AUDIT]", source, error.code ?? "query_failed");
      return {
        dataset: unavailableAuditDataset(source, note),
        rows: [],
        queryComplete: false,
      };
    }

    const rows = Array.isArray(data) ? data : [];
    const includedRows = rows.slice(0, includeLimit);
    const mappedRecords = includedRows.map(mapRow);
    const totalRecords = typeof count === "number" ? count : null;
    const complete =
      totalRecords !== null &&
      totalRecords === rows.length &&
      includedRows.length === rows.length;
    const status: SourceStatus =
      totalRecords === 0 && complete
        ? "empty"
        : complete
          ? "available"
          : "partial";

    return {
      dataset: {
        source,
        status,
        totalRecords,
        analyzedRecords: rows.length,
        includedRecords: mappedRecords.length,
        complete,
        records: mappedRecords,
        note: complete
          ? note
          : `${note} Detalhamento parcial: registros recentes limitados a ${includeLimit}; totalRecords informa o total consultado quando disponível.`,
      },
      rows,
      queryComplete: totalRecords !== null && totalRecords === rows.length,
    };
  } catch {
    return {
      dataset: unavailableAuditDataset(source, note),
      rows: [],
      queryComplete: false,
    };
  }
}


function compactExecutiveAuditDetails(
  details: NuraExecutiveAuditDetails,
  maxCharacters = 45000
): NuraExecutiveAuditDetails {
  const compacted = { ...details };
  const keys = Object.keys(compacted) as Array<keyof NuraExecutiveAuditDetails>;
  let currentSize = JSON.stringify(compacted).length;

  while (currentSize > maxCharacters) {
    let reduced = false;

    for (const key of keys) {
      const dataset = compacted[key];
      if (dataset.records.length <= 5) continue;

      const previousCount = dataset.records.length;
      const nextCount = Math.max(5, Math.floor(previousCount * 0.75));
      compacted[key] = {
        ...dataset,
        status: dataset.status === "unavailable" ? "unavailable" : "partial",
        complete: false,
        includedRecords: nextCount,
        records: dataset.records.slice(0, nextCount),
        note: `${dataset.note} Amostra compactada para respeitar o limite do contexto da NURA (${previousCount} para ${nextCount} registros incluídos).`,
      };
      reduced = true;
    }

    if (!reduced) break;
    currentSize = JSON.stringify(compacted).length;
  }

  return compacted;
}

function unavailableExecutiveAuditDetails(): NuraExecutiveAuditDetails {
  const note = "Detalhamento indisponível porque a conexão server-side do Supabase não foi configurada.";
  return {
    financeiroLancamentosTitulares: unavailableAuditDataset("public.financeiro_lancamentos", note),
    financeiroLancamentosAdmin: unavailableAuditDataset("public.financeiro_lancamentos", note),
    movimentacoesTitulares: unavailableAuditDataset("public.movimentacoes", note),
    movimentacoesAdmin: unavailableAuditDataset("public.movimentacoes", note),
    assinaturas: unavailableAuditDataset("public.assinaturas", note),
    concessoesGratuitas: unavailableAuditDataset("public.promocoes_concessoes", note),
    cooperativas: unavailableAuditDataset("public.cooperativa_pacotes", note),
    trials: unavailableAuditDataset("public.assinaturas_trial", note),
    pagamentosGateway: unavailableAuditDataset("public.financeiro_logs", note),
    rebanho: unavailableAuditDataset("public.animais", note),
    movimentacoesRebanho: unavailableAuditDataset("public.animal_movimentacoes", note),
    dadosSensores: unavailableAuditDataset("public.animal_dados", note),
    engorda: unavailableAuditDataset("public.engorda", note),
    associacoesEngorda: unavailableAuditDataset("public.engorda_animais", note),
    pastagens: unavailableAuditDataset("public.pastagens", note),
    piquetes: unavailableAuditDataset("public.piquetes", note),
    itensNutricao: unavailableAuditDataset("public.nutricao_itens", note),
    aplicacoesNutricao: unavailableAuditDataset("public.nutricao_aplicacoes", note),
    colaboradoresRTV: unavailableAuditDataset("public.rtv_colaboradores", note),
    carteiraRTV: unavailableAuditDataset("public.rtv_carteira", note),
    atribuicoesRTV: unavailableAuditDataset("public.rtv_atribuicoes_vendas", note),
    comissoesRTV: unavailableAuditDataset("public.rtv_comissoes", note),
    indicacoesRTV: unavailableAuditDataset("public.rtv_indicacoes", note),
    atividadesRTV: unavailableAuditDataset("public.rtv_atividades", note),
    leadsCheckout: unavailableAuditDataset("public.leads_checkout_abandonado", note),
  };
}

async function readExecutiveAuditDetails(db: any, adminUserId: string): Promise<NuraExecutiveAuditDetails> {
  const [financeiroLancamentosTitulares, financeiroLancamentosAdmin,
    movimentacoesTitulares, movimentacoesAdmin, assinaturas, concessoesGratuitas, cooperativas, trials,
    pagamentosGateway, rebanho, engorda, pastagens, piquetes, itensNutricao, aplicacoesNutricao,
    colaboradoresRTV, carteiraRTV, atribuicoesRTV, comissoesRTV, indicacoesRTV, atividadesRTV, leadsCheckout] = await Promise.all([
    readAuditDataset(
      db, "public.financeiro_lancamentos (titulares)",
      "Lançamentos financeiros exclusivamente das contas de produtores, excluída a conta Admin Master; não representam escrituração corporativa.",
      () => db.from("financeiro_lancamentos")
        .select("id", { count: "exact" })
        .neq("user_id", adminUserId)
        .order("data", { ascending: false }).limit(30),
      30,
      row => ({
        registro_ref: auditRef("lancamento", row.id),
        titular_ref: auditRef("titular", row.user_id),
        data: row.data ?? null,
        tipo: row.tipo ?? null,
        valor: toFiniteNumber(row.valor),
        categoria: auditText(row.categoria, 100),
        descricao: auditText(row.descricao, 180),
        criado_em: row.criado_em ?? null,
      })
    ),
    readAuditDataset(
      db, "public.financeiro_lancamentos (admin_master)",
      "Lançamentos da conta Admin Master, separados dos lançamentos dos produtores. Só constituem escrituração corporativa após validação semântica da origem e finalidade de cada lançamento.",
      () => db.from("financeiro_lancamentos")
        .select("id", { count: "exact" })
        .eq("user_id", adminUserId)
        .order("data", { ascending: false }).limit(30),
      30,
      row => ({
        registro_ref: auditRef("lancamento_admin", row.id),
        escopo: "admin_master",
        data: row.data ?? null,
        tipo: row.tipo ?? null,
        valor: toFiniteNumber(row.valor),
        categoria: auditText(row.categoria, 100),
        descricao: auditText(row.descricao, 180),
        criado_em: row.criado_em ?? null,
      })
    ),
    readAuditDataset(
      db, "public.movimentacoes (titulares)",
      "Movimentações exclusivamente das contas dos produtores, excluída a conta Admin Master; não equivalem a conciliação bancária.",
      () => db.from("movimentacoes")
        .select("id", { count: "exact" })
        .neq("user_id", adminUserId)
        .order("data_lancamento", { ascending: false }).limit(100),
      100,
      row => ({
        movimentacao_ref: auditRef("movimentacao", row.id),
        titular_ref: auditRef("titular", row.user_id),
        data: row.data_lancamento ?? null,
        tipo: row.tipo ?? null,
        valor: toFiniteNumber(row.valor),
        categoria: auditText(row.categoria, 100),
        descricao: auditText(row.descricao, 180),
        criado_em: row.criado_em ?? null,
      })
    ),
    readAuditDataset(
      db, "public.movimentacoes (admin_master)",
      "Movimentações exclusivamente da conta Admin Master, separadas das propriedades clientes; natureza corporativa não é inferida apenas pela titularidade.",
      () => db.from("movimentacoes")
        .select("id", { count: "exact" })
        .eq("user_id", adminUserId)
        .order("data_lancamento", { ascending: false }).limit(100),
      100,
      row => ({
        movimentacao_ref: auditRef("movimentacao_admin", row.id),
        escopo: "admin_master",
        data: row.data_lancamento ?? null,
        tipo: row.tipo ?? null,
        valor: toFiniteNumber(row.valor),
        categoria: auditText(row.categoria, 100),
        descricao: auditText(row.descricao, 180),
        criado_em: row.criado_em ?? null,
      })
    ),
    readAuditDataset(
      db, "public.assinaturas",
      "Registros de assinatura e valor_pago armazenado; não substituem histórico de pagamentos nem conciliação.",
      () => db.from("assinaturas")
        .select("id,user_id,plano,status,valor_pago,data_inicio,data_fim,criado_em,atualizado_em", { count: "exact" })
        .order("criado_em", { ascending: false }).limit(40),
      40,
      row => ({
        assinatura_ref: auditRef("assinatura", row.id),
        titular_ref: auditRef("titular", row.user_id),
        plano: row.plano ?? null,
        status: row.status ?? null,
        valor_pago_registrado: toFiniteNumber(row.valor_pago),
        data_inicio: row.data_inicio ?? null,
        data_fim: row.data_fim ?? null,
        criado_em: row.criado_em ?? null,
        atualizado_em: row.atualizado_em ?? null,
      })
    ),
    readAuditDataset(
      db, "public.promocoes_concessoes",
      "Concessões e gratuidades individuais; não representam pagamentos nem receita. Identificadores são pseudonimizados.",
      () => db.from("promocoes_concessoes")
        .select("id,user_id,concedido_por,tipo,plano,desconto,data_inicio,data_fim,ativo,criado_em", { count: "exact" })
        .order("criado_em", { ascending: false }).limit(50),
      50,
      row => ({
        concessao_ref: auditRef("concessao", row.id),
        titular_ref: auditRef("titular", row.user_id),
        concedido_por_ref: auditRef("admin", row.concedido_por),
        tipo: row.tipo ?? null,
        plano: row.plano ?? null,
        desconto_percentual: toFiniteNumber(row.desconto),
        data_inicio: row.data_inicio ?? null,
        data_fim: row.data_fim ?? null,
        ativo: row.ativo ?? null,
        criado_em: row.criado_em ?? null,
      })
    ),
    readAuditDataset(
      db, "public.cooperativa_pacotes",
      "Pacotes institucionais; gratuidade não é receita e vagas não equivalem a assinantes.",
      () => db.from("cooperativa_pacotes")
        .select("id,operador_id,vagas,meses,desconto,total_centavos,pago_em,gratuidade_liberada_em,expira_em,suspenso_em,criado_em", { count: "exact" })
        .order("criado_em", { ascending: false }).limit(50),
      50,
      row => ({
        pacote_ref: auditRef("cooperativa", row.id),
        titular_ref: auditRef("titular", row.operador_id),
        vagas: toFiniteNumber(row.vagas),
        meses: toFiniteNumber(row.meses),
        desconto_percentual: toFiniteNumber(row.desconto),
        total_contratado_centavos: toFiniteNumber(row.total_centavos),
        pago_em: row.pago_em ?? null,
        gratuidade_liberada_em: row.gratuidade_liberada_em ?? null,
        expira_em: row.expira_em ?? null,
        suspenso_em: row.suspenso_em ?? null,
      })
    ),
    readAuditDataset(
      db, "public.assinaturas_trial",
      "Trials temporários; são distintos de assinaturas pagas e de concessões administrativas.",
      () => db.from("assinaturas_trial")
        .select("id,user_id,status,started_at,expires_at,created_at", { count: "exact" })
        .order("created_at", { ascending: false }).limit(50),
      50,
      row => ({
        trial_ref: auditRef("trial", row.id),
        titular_ref: auditRef("titular", row.user_id),
        status: row.status ?? null,
        iniciado_em: row.started_at ?? null,
        expira_em: row.expires_at ?? null,
        criado_em: row.created_at ?? null,
      })
    ),
    readAuditDataset(
      db, "public.financeiro_logs",
      "Eventos do gateway. O marcador validado não comprova sozinho liquidação, conciliação ou receita contábil.",
      () => db.from("financeiro_logs")
        .select("id,validado", { count: "exact" })
        .order("criado_em", { ascending: false }).limit(40),
      40,
      row => ({
        evento_ref: auditRef("gateway", row.id),
        titular_ref: auditRef("titular", row.user_id),
        plano: row.plano ?? null,
        periodo: row.periodo ?? null,
        valor_registrado: toFiniteNumber(row.valor),
        moeda: row.moeda ?? null,
        origem: row.origem ?? null,
        evento: row.evento ?? null,
        criado_em: row.criado_em ?? null,
        validado: row.validado ?? null,
        motivo_invalidacao: auditText(row.motivo_invalidacao, 160),
      })
    ),
    readAuditDataset(
      db, "public.animais",
      "Registros de animais; referências de titular e animal são pseudonimizadas para manter o vínculo entre fontes sem expor UUIDs.",
      () => db.from("animais")
        .select("id", { count: "exact" })
        .order("criado_em", { ascending: false }).limit(5000),
      40,
      row => ({
        animal_ref: auditRef("animal", row.id),
        titular_ref: auditRef("titular", row.user_id),
        brinco: auditText(row.brinco, 80),
        lote: auditText(row.lote, 100),
        sexo: row.sexo ?? null,
        raca: auditText(row.raca, 100),
        peso_entrada_kg: toFiniteNumber(row.peso_entrada),
        peso_atual_kg: toFiniteNumber(row.peso_atual),
        gmd_kg_dia: toFiniteNumber(row.gmd),
        data_vacina: row.data_vacina ?? null,
        piquete_atual: auditText(row.piquete_atual, 100),
        criado_em: row.criado_em ?? null,
      })
    ),
    readAuditDataset(
      db, "public.engorda",
      "Lotes de Engorda com indicadores apenas quando registrados nas fontes.",
      () => db.from("engorda")
        .select("id", { count: "exact" })
        .order("criado_em", { ascending: false }).limit(5000),
      50,
      row => ({
        lote_ref: auditRef("lote", row.id),
        titular_ref: auditRef("titular", row.user_id),
        lote: auditText(row.lote, 100),
        peso_inicial_kg: toFiniteNumber(row.peso_inicial),
        peso_final_kg: toFiniteNumber(row.peso_final),
        gmd_kg_dia: toFiniteNumber(row.gmd),
        duracao_dias: toFiniteNumber(row.duracao_dias),
        data_inicio: row.data_inicio ?? null,
        data_fim: row.data_fim ?? null,
        tipo_racao: auditText(row.tipo_racao, 100),
        suplemento: auditText(row.suplemento, 100),
        silagem: auditText(row.silagem, 100),
        nutriente_principal: auditText(row.nutriente_principal, 100),
        consumo_diario: toFiniteNumber(row.consumo_diario),
        eficiencia_conversao: toFiniteNumber(row.eficiencia_conversao),
        custo_alimentar_dia: toFiniteNumber(row.custo_alimentar_dia),
        observacoes_nutricao: auditText(row.observacoes_nutricao, 180),
        criado_em: row.criado_em ?? null,
      })
    ),
    readAuditDataset(
      db, "public.pastagens",
      "Registros de pastagem por titular.",
      () => db.from("pastagens")
        .select("id", { count: "exact" })
        .order("criado_em", { ascending: false }).limit(40),
      40,
      row => ({
        pastagem_ref: auditRef("pastagem", row.id),
        titular_ref: auditRef("titular", row.user_id),
        piquete: auditText(row.piquete, 100),
        area_ha: toFiniteNumber(row.area_ha),
        lotacao_ua: toFiniteNumber(row.lotacao_ua),
        forragem: toFiniteNumber(row.forragem),
        ultimo_manejo: row.ultimo_manejo ?? null,
        criado_em: row.criado_em ?? null,
      })
    ),
    readAuditDataset(
      db, "public.piquetes",
      "Piquetes e relação com a pastagem de origem.",
      () => db.from("piquetes")
        .select("id", { count: "exact" })
        .order("criado_em", { ascending: false }).limit(40),
      40,
      row => ({
        piquete_ref: auditRef("piquete", row.id),
        titular_ref: auditRef("titular", row.user_id),
        pastagem_ref: auditRef("pastagem", row.pastagem_id),
        nome: auditText(row.nome, 100),
        numero: row.numero ?? null,
        area_ha: toFiniteNumber(row.area_ha),
        tipo_pasto: auditText(row.tipo_pasto, 100),
        capacidade_ua: toFiniteNumber(row.capacidade_ua),
        status: row.status ?? null,
        criado_em: row.criado_em ?? null,
        atualizado_em: row.atualizado_em ?? null,
      })
    ),
    readAuditDataset(
      db, "public.nutricao_itens",
      "Catálogo de insumos nutricionais cadastrados; composição e custo são informados, não inferidos.",
      () => db.from("nutricao_itens")
        .select("id", { count: "exact" })
        .order("criado_em", { ascending: false }).limit(40),
      40,
      row => ({
        item_ref: auditRef("insumo", row.id),
        titular_ref: auditRef("titular", row.owner_id),
        nome: auditText(row.nome, 120),
        tipo: row.tipo ?? null,
        marca: auditText(row.marca, 80),
        unidade_medida: row.unidade_medida ?? null,
        custo_unitario_rs: toFiniteNumber(row.custo_unitario_rs),
        pb_percent: toFiniteNumber(row.pb_percent),
        ndt_percent: toFiniteNumber(row.ndt_percent),
        energia_mcal_kg: toFiniteNumber(row.energia_mcal_kg),
        observacao: auditText(row.observacao, 160),
        ativo: row.ativo ?? null,
        criado_em: row.criado_em ?? null,
        atualizado_em: row.atualizado_em ?? null,
      })
    ),
    readAuditDataset(
      db, "public.nutricao_aplicacoes",
      "Aplicações nutricionais cadastradas; registro não comprova fornecimento físico do insumo.",
      () => db.from("nutricao_aplicacoes")
        .select("id,owner_id,item_id,animal_id,piquete_id,dose_dia,unidade_dose,data_inicio,data_fim,observacao,ativo,criado_em,atualizado_em", { count: "exact" })
        .order("criado_em", { ascending: false }).limit(40),
      40,
      row => ({
        aplicacao_ref: auditRef("aplicacao", row.id),
        titular_ref: auditRef("titular", row.owner_id),
        item_ref: auditRef("insumo", row.item_id),
        animal_ref: auditRef("animal", row.animal_id),
        piquete_ref: auditRef("piquete", row.piquete_id),
        dose_dia: toFiniteNumber(row.dose_dia),
        unidade_dose: row.unidade_dose ?? null,
        data_inicio: row.data_inicio ?? null,
        data_fim: row.data_fim ?? null,
        observacao: auditText(row.observacao, 160),
        ativo: row.ativo ?? null,
        criado_em: row.criado_em ?? null,
        atualizado_em: row.atualizado_em ?? null,
      })
    ),
    readAuditDataset(
      db, "public.rtv_colaboradores",
      "Cadastro de colaboradores RTV; e-mails foram omitidos do contexto enviado à IA.",
      () => db.from("rtv_colaboradores")
        .select("id,user_id,nome,ativo,criado_em,atualizado_em", { count: "exact" })
        .order("criado_em", { ascending: false }).limit(30),
      30,
      row => ({
        colaborador_ref: auditRef("rtv", row.id),
        titular_ref: auditRef("titular", row.user_id),
        nome: auditText(row.nome, 120),
        ativo: row.ativo ?? null,
        criado_em: row.criado_em ?? null,
        atualizado_em: row.atualizado_em ?? null,
      })
    ),
    readAuditDataset(
      db, "public.rtv_carteira",
      "Vínculos de carteira RTV e titular, com chaves pseudonimizadas.",
      () => db.from("rtv_carteira")
        .select("id,rtv_id,produtor_user_id,status,data_atribuicao,data_encerramento,motivo_encerramento,criado_em", { count: "exact" })
        .order("data_atribuicao", { ascending: false }).limit(30),
      30,
      row => ({
        vinculo_ref: auditRef("carteira", row.id),
        rtv_ref: auditRef("rtv", row.rtv_id),
        titular_ref: auditRef("titular", row.produtor_user_id),
        status: row.status ?? null,
        data_atribuicao: row.data_atribuicao ?? null,
        data_encerramento: row.data_encerramento ?? null,
        motivo_encerramento: auditText(row.motivo_encerramento, 160),
        criado_em: row.criado_em ?? null,
      })
    ),
    readAuditDataset(
      db, "public.rtv_atribuicoes_vendas",
      "Vínculos comerciais registrados entre RTV, produtor e assinatura; a atribuição isolada não comprova pagamento.",
      () => db.from("rtv_atribuicoes_vendas")
        .select("id,rtv_id,produtor_user_id,assinatura_id,atribuido_por,atribuido_em,percentual_comissao,observacao", { count: "exact" })
        .order("atribuido_em", { ascending: false }).limit(50),
      50,
      row => ({
        atribuicao_ref: auditRef("atribuicao", row.id),
        rtv_ref: auditRef("rtv", row.rtv_id),
        titular_ref: auditRef("titular", row.produtor_user_id),
        assinatura_ref: auditRef("assinatura", row.assinatura_id),
        atribuido_por_ref: auditRef("admin", row.atribuido_por),
        atribuido_em: row.atribuido_em ?? null,
        percentual_comissao: toFiniteNumber(row.percentual_comissao),
        observacao: auditText(row.observacao, 180),
      })
    ),
    readAuditDataset(
      db, "public.rtv_comissoes",
      "Comissões e situação de repasse registradas; identificadores de pagamento foram omitidos.",
      () => db.from("rtv_comissoes")
        .select("id,rtv_id,produtor_user_id,assinatura_id,valor_base,percentual,valor_comissao,status,pago_em,ocorrido_em,limite_comissao_em,situacao_repasse,liberado_em,observacao_pagamento,criado_em,atualizado_em", { count: "exact" })
        .order("ocorrido_em", { ascending: false }).limit(30),
      30,
      row => ({
        comissao_ref: auditRef("comissao", row.id),
        rtv_ref: auditRef("rtv", row.rtv_id),
        titular_ref: auditRef("titular", row.produtor_user_id),
        assinatura_ref: auditRef("assinatura", row.assinatura_id),
        valor_base: toFiniteNumber(row.valor_base),
        percentual: toFiniteNumber(row.percentual),
        valor_comissao: toFiniteNumber(row.valor_comissao),
        status: row.status ?? null,
        pago_em: row.pago_em ?? null,
        ocorrido_em: row.ocorrido_em ?? null,
        limite_comissao_em: row.limite_comissao_em ?? null,
        situacao_repasse: row.situacao_repasse ?? null,
        liberado_em: row.liberado_em ?? null,
        observacao_pagamento: auditText(row.observacao_pagamento, 160),
        criado_em: row.criado_em ?? null,
        atualizado_em: row.atualizado_em ?? null,
      })
    ),
    readAuditDataset(
      db, "public.rtv_indicacoes",
      "Indicações de produtores, origem do cadastro, estado do vínculo e etapa comercial. Identidades são pseudonimizadas; UTMs registram parâmetros informados no link e não comprovam investimento publicitário.",
      () => db.from("rtv_indicacoes")
        .select("id,produtor_user_id,rtv_id,codigo_indicacao,origem,vinculo_status,etapa_funil,utm_source,utm_medium,utm_campaign,criado_em", { count: "exact" })
        .order("criado_em", { ascending: false }).limit(60),
      60,
      row => ({
        indicacao_ref: auditRef("indicacao_rtv", row.id),
        rtv_ref: auditRef("rtv", row.rtv_id),
        titular_ref: auditRef("titular", row.produtor_user_id),
        codigo_indicacao: auditText(row.codigo_indicacao, 40),
        origem: row.origem ?? null,
        vinculo_status: row.vinculo_status ?? null,
        etapa_funil: row.etapa_funil ?? null,
        utm_source: auditText(row.utm_source, 80),
        utm_medium: auditText(row.utm_medium, 80),
        utm_campaign: auditText(row.utm_campaign, 120),
        criado_em: row.criado_em ?? null,
      })
    ),
    readAuditDataset(
      db, "public.rtv_atividades",
      "Histórico de atividades comerciais registradas pelos RTVs, com produtor e colaborador pseudonimizados. A amostra não substitui o histórico completo.",
      () => db.from("rtv_atividades")
        .select("id,rtv_id,produtor_user_id,tipo,titulo,descricao,proxima_acao,status,criado_em", { count: "exact" })
        .order("criado_em", { ascending: false }).limit(60),
      60,
      row => ({
        atividade_ref: auditRef("atividade_rtv", row.id),
        rtv_ref: auditRef("rtv", row.rtv_id),
        titular_ref: auditRef("titular", row.produtor_user_id),
        tipo: row.tipo ?? null,
        titulo: auditText(row.titulo, 120),
        descricao: auditText(row.descricao, 220),
        proxima_acao: row.proxima_acao ?? null,
        status: row.status ?? null,
        criado_em: row.criado_em ?? null,
      })
    ),
    readAuditDataset(
      db, "public.leads_checkout_abandonado",
      "Registros de checkout sem e-mail ou outro contato pessoal; não representam todos os leads comerciais.",
      () => db.from("leads_checkout_abandonado")
        .select("id", { count: "exact" })
        .order("criado_em", { ascending: false }).limit(30),
      30,
      row => ({
        lead_ref: auditRef("lead", row.id),
        titular_ref: auditRef("titular", row.user_id),
        plano: row.plano ?? null,
        periodo: row.periodo ?? null,
        criado_em: row.criado_em ?? null,
        recuperado: row.recuperado ?? null,
      })
    ),
  ]);

  const animalIds = rebanho.rows.map(row => row.id).filter(Boolean);
  const animalById = new Map<string, any>(
    rebanho.rows.map(row => [String(row.id), row])
  );
  const engordaIds = engorda.rows.map(row => row.id).filter(Boolean);

  const [movimentacoesRebanho, dadosSensores, associacoesEngorda] = await Promise.all([
    rebanho.dataset.status === "unavailable"
      ? Promise.resolve({ dataset: unavailableAuditDataset("public.animal_movimentacoes", "A fonte de animais está indisponível; não foi possível validar os vínculos das movimentações."), rows: [], queryComplete: false })
      : animalIds.length === 0
        ? Promise.resolve({ dataset: emptyAuditDataset("public.animal_movimentacoes", "Não há animais cadastrados para consultar movimentações."), rows: [], queryComplete: true })
        : readAuditDataset(
            db, "public.animal_movimentacoes",
            "Movimentações dos animais vinculados à base autorizada; a listagem é limitada aos eventos mais recentes.",
            () => db.from("animal_movimentacoes")
              .select("id", { count: "exact" })
              .in("animal_id", animalIds)
              .order("criado_em", { ascending: false }).limit(50),
            50,
            row => {
              const animal = animalById.get(String(row.animal_id));
              return {
                movimentacao_ref: auditRef("mov_animal", row.id),
                animal_ref: auditRef("animal", row.animal_id),
                titular_ref: auditRef("titular", animal?.user_id),
                brinco: auditText(animal?.brinco, 80),
                tipo: row.tipo ?? null,
                local: auditText(row.local, 120),
                data_entrada: row.data_entrada ?? null,
                data_saida: row.data_saida ?? null,
                criado_em: row.criado_em ?? null,
                observacao: auditText(row.observacao, 160),
              };
            }
          ),
    rebanho.dataset.status === "unavailable"
      ? Promise.resolve({ dataset: unavailableAuditDataset("public.animal_dados", "A fonte de animais está indisponível; não foi possível validar os vínculos das leituras."), rows: [], queryComplete: false })
      : animalIds.length === 0
        ? Promise.resolve({ dataset: emptyAuditDataset("public.animal_dados", "Não há animais cadastrados para consultar leituras eletrônicas."), rows: [], queryComplete: true })
        : readAuditDataset(
            db, "public.animal_dados",
            "Leituras de sensores vinculadas aos animais consultados; não inferir medições ausentes.",
            () => db.from("animal_dados")
              .select("id", { count: "exact" })
              .in("animal_id", animalIds)
              .order("leitura_em", { ascending: false }).limit(40),
            40,
            row => {
              const animal = animalById.get(String(row.animal_id));
              return {
                leitura_ref: auditRef("leitura", row.id),
                animal_ref: auditRef("animal", row.animal_id),
                titular_ref: auditRef("titular", animal?.user_id),
                brinco: auditText(animal?.brinco, 80),
                tipo: row.tipo ?? null,
                valor_texto: auditText(row.valor_texto, 120),
                valor_numero: toFiniteNumber(row.valor_numero),
                valor_data: row.valor_data ?? null,
                unidade: row.unidade ?? null,
                sensor_id: auditText(row.sensor_id, 80),
                leitura_em: row.leitura_em ?? null,
                qualidade_dado: toFiniteNumber(row.qualidade_dado),
                criado_em: row.criado_em ?? null,
              };
            }
          ),
    engorda.dataset.status === "unavailable"
      ? Promise.resolve({ dataset: unavailableAuditDataset("public.engorda_animais", "A fonte Engorda está indisponível; não foi possível validar os vínculos animal–lote."), rows: [], queryComplete: false })
      : engordaIds.length === 0
        ? Promise.resolve({ dataset: emptyAuditDataset("public.engorda_animais", "Não há lotes consultados para verificar associações animal–lote."), rows: [], queryComplete: true })
        : readAuditDataset(
            db, "public.engorda_animais",
            "Associações temporais entre animais e lotes; vínculos são apresentados apenas quando registrados.",
            () => db.from("engorda_animais")
              .select("id", { count: "exact" })
              .in("engorda_id", engordaIds)
              .order("created_at", { ascending: false }).limit(50),
            50,
            row => {
              const animal = animalById.get(String(row.animal_id));
              return {
                associacao_ref: auditRef("engorda_animal", row.id),
                titular_ref: auditRef("titular", row.user_id),
                lote_ref: auditRef("lote", row.engorda_id),
                animal_ref: auditRef("animal", row.animal_id),
                brinco: auditText(animal?.brinco, 80),
                data_entrada: row.data_entrada ?? null,
                data_saida: row.data_saida ?? null,
                peso_entrada_kg: toFiniteNumber(row.peso_entrada_kg),
                peso_saida_kg: toFiniteNumber(row.peso_saida_kg),
                observacoes: auditText(row.observacoes, 160),
                created_at: row.created_at ?? null,
                updated_at: row.updated_at ?? null,
              };
            }
          ),
  ]);

  const partialAnimalScope = !rebanho.queryComplete;
  const partialEngordaScope = !engorda.queryComplete;

  const aggregateOnly = (dataset: AuditDataset): AuditDataset => ({
    ...dataset,
    records: [],
    includedRecords: 0,
    note: `${dataset.note} A Diretoria recebe somente contagens, estado e evidências de integridade; registros individuais de produtores não são disponibilizados.`,
  });

  // Resumos comerciais sem identificadores pessoais; não extrapolar amostras.
  const resumoComercial = (loaded: LoadedAuditDataset, campos: string[]): AuditDataset => {
    const base = aggregateOnly(loaded.dataset);
    if (!loaded.queryComplete || loaded.dataset.status === "unavailable") return base;
    const grupos = new Map<string, Record<string, unknown>>();
    for (const row of loaded.dataset.records) {
      const grupo = Object.fromEntries(campos.map(c => [c, row[c] ?? null]));
      const chave = JSON.stringify(grupo);
      const anterior = grupos.get(chave);
      grupos.set(chave, { ...grupo, quantidade: Number(anterior?.quantidade ?? 0) + 1 });
    }
    if (!loaded.dataset.complete) return base;
    return { ...base, records: [...grupos.values()], includedRecords: grupos.size,
      note: base.note + " Grupos comerciais agregados, sem identificação individual." };
  };

  // Auditoria determinística de leitura, sem transferir identificadores ao modelo.
  const agora = Date.now();
  const vencido = (value: unknown) => typeof value === "string" &&
    Number.isFinite(Date.parse(value)) && Date.parse(value) < agora;
  const auditar = (loaded: LoadedAuditDataset, regras: Record<string, (row: Record<string, unknown>) => boolean>): AuditDataset => {
    const base = aggregateOnly(loaded.dataset);
    if (loaded.dataset.status === "unavailable") return base;
    const records = Object.entries(regras).map(([regra, verificar]) => ({
      regra, ocorrencias_na_amostra: loaded.dataset.records.filter(verificar).length,
      registros_na_amostra: loaded.dataset.records.length,
      cobertura_integral: loaded.dataset.complete && loaded.dataset.records.length === loaded.dataset.totalRecords,
      exige_validacao_ceo: true,
    }));
    return { ...base, records, includedRecords: records.length };
  };
  const details: NuraExecutiveAuditDetails = {
    financeiroLancamentosTitulares: aggregateOnly(financeiroLancamentosTitulares.dataset),
    financeiroLancamentosAdmin: financeiroLancamentosAdmin.dataset,
    movimentacoesTitulares: aggregateOnly(movimentacoesTitulares.dataset),
    movimentacoesAdmin: movimentacoesAdmin.dataset,
    assinaturas: resumoComercial(assinaturas, ["plano","status","data_fim"]),
    concessoesGratuitas: resumoComercial(concessoesGratuitas, ["tipo","plano","desconto_percentual","ativo","data_fim"]),
    cooperativas: resumoComercial(cooperativas, ["desconto_percentual","vagas","expira_em","pago_em","gratuidade_liberada_em","suspenso_em"]),
    trials: auditar(trials, { trial_ativo_vencido: row => ["ativo","active"].includes(String(row.status).toLowerCase()) && vencido(row.expira_em) }),
    pagamentosGateway: auditar(pagamentosGateway, { evento_invalidado: row => row.validado === false }),
    rebanho: aggregateOnly(rebanho.dataset),
    movimentacoesRebanho: partialAnimalScope
      ? markAuditDatasetPartial(aggregateOnly(movimentacoesRebanho.dataset), "A amostra depende da lista de animais consultada, que não está completa.")
      : aggregateOnly(movimentacoesRebanho.dataset),
    dadosSensores: partialAnimalScope
      ? markAuditDatasetPartial(aggregateOnly(dadosSensores.dataset), "A amostra depende da lista de animais consultada, que não está completa.")
      : aggregateOnly(dadosSensores.dataset),
    engorda: aggregateOnly(engorda.dataset),
    associacoesEngorda: partialEngordaScope
      ? markAuditDatasetPartial(aggregateOnly(associacoesEngorda.dataset), "A amostra depende da lista de lotes consultada, que não está completa.")
      : aggregateOnly(associacoesEngorda.dataset),
    pastagens: aggregateOnly(pastagens.dataset),
    piquetes: aggregateOnly(piquetes.dataset),
    itensNutricao: aggregateOnly(itensNutricao.dataset),
    aplicacoesNutricao: aggregateOnly(aplicacoesNutricao.dataset),
    colaboradoresRTV: resumoComercial(colaboradoresRTV, ["ativo"]),
    carteiraRTV: aggregateOnly(carteiraRTV.dataset),
    atribuicoesRTV: aggregateOnly(atribuicoesRTV.dataset),
    comissoesRTV: auditar(comissoesRTV, {
      comissao_divergente: row => {
        const base = toFiniteNumber(row.valor_base);
        const taxa = toFiniteNumber(row.percentual);
        const valor = toFiniteNumber(row.valor_comissao);
        return base !== null && taxa !== null && valor !== null &&
          Math.abs(Math.round(base * taxa) / 100 - valor) > 0.011;
      },
    }),
    indicacoesRTV: indicacoesRTV.dataset,
    atividadesRTV: atividadesRTV.dataset,
    leadsCheckout: aggregateOnly(leadsCheckout.dataset),
  };

  return compactExecutiveAuditDetails(details);
}

function emptyCount(source: string, status: SourceStatus = "unavailable", issue?: string): CountMetric {
  return {
    source,
    status,
    records: null,
    analyzedRecords: 0,
    complete: false,
    ...(issue ? { issue } : {}),
    note: "A fonte não foi consolidada. Ausência de dados não foi convertida em zero.",
  };
}

async function countRows(
  db: any,
  table: string,
  filters: Record<string, string | boolean> = {}
): Promise<CountMetric> {
  try {
    let query = db.from(table).select("id", { count: "exact", head: true });
    for (const [column, value] of Object.entries(filters)) {
      query = query.eq(column, value);
    }

    const { count, error } = await query;
    if (error || typeof count !== "number") {
      console.error("[NURA_DIRETORIA][COUNT]", table, error?.code ?? "count_unavailable");
      return emptyCount(`public.${table}`, "unavailable", "count_query_failed");
    }

    return {
      source: `public.${table}`,
      status: count === 0 ? "empty" : "available",
      records: count,
      analyzedRecords: count,
      complete: true,
      note: "Contagem agregada somente para leitura.",
    };
  } catch {
    return emptyCount(`public.${table}`, "unavailable", "count_runtime_error");
  }
}

async function readSubscriptions(db: any): Promise<SubscriptionMetric> {
  try {
    const { data, error, count } = await db
      .from("assinaturas")
      .select("status, plano", { count: "exact" })
      .limit(5000);

    if (error) {
      console.error("[NURA_DIRETORIA][ASSINATURAS]", error.code ?? "query_failed");
      return {
        source: "public.assinaturas", status: "unavailable", totalRecords: null,
        analyzedRecords: 0, complete: false, activeRecords: null, plans: null,
        byStatus: null, issue: "subscriptions_query_failed",
        note: "A fonte não pôde ser consultada; não representa receita nem pagamentos.",
      };
    }

    const rows = (data ?? []) as Array<{ status?: string | null; plano?: string | null }>;
    const complete = typeof count === "number" && count === rows.length;
    const plans: Record<string, number> = {};
    const byStatus: Record<string, number> = {};

    for (const row of rows) {
      const plan = row.plano?.trim() || "sem_plano";
      const status = row.status?.trim().toLowerCase() || "sem_status";
      plans[plan] = (plans[plan] ?? 0) + 1;
      byStatus[status] = (byStatus[status] ?? 0) + 1;
    }

    const totalRecords = typeof count === "number" ? count : null;
    return {
      source: "public.assinaturas",
      status: totalRecords === 0 && complete ? "empty" : complete ? "available" : "partial",
      totalRecords,
      analyzedRecords: rows.length,
      complete,
      activeRecords: complete ? rows.filter((row) => row.status?.toLowerCase() === "ativo").length : null,
      plans: complete ? plans : null,
      byStatus: complete ? byStatus : null,
      note: "Estado atual da fonte de assinaturas. Não representa histórico de pagamentos nem receita reconhecida.",
    };
  } catch {
    return {
      source: "public.assinaturas", status: "unavailable", totalRecords: null,
      analyzedRecords: 0, complete: false, activeRecords: null, plans: null,
      byStatus: null, issue: "subscriptions_runtime_error",
      note: "Falha de execução ao consultar assinaturas.",
    };
  }
}

async function readGatewayEvents(db: any): Promise<GatewayMetric> {
  try {
    const { data, error, count } = await db
      .from("financeiro_logs")
      .select("validado", { count: "exact" })
      .limit(5000);

    if (error) {
      console.error("[NURA_DIRETORIA][GATEWAY]", error.code ?? "query_failed");
      return {
        source: "public.financeiro_logs", status: "unavailable", totalEvents: null,
        analyzedEvents: 0, validatedEvents: null, unvalidatedEvents: null,
        complete: false, issue: "gateway_logs_query_failed",
        note: "Logs de pagamento indisponíveis; nenhum valor foi reconhecido como receita.",
      };
    }

    const rows = (data ?? []) as Array<{ validado?: boolean | null }>;
    const complete = typeof count === "number" && count === rows.length;
    const validated = rows.filter((row) => row.validado === true).length;
    const total = typeof count === "number" ? count : null;

    return {
      source: "public.financeiro_logs",
      status: total === 0 && complete ? "empty" : complete ? "available" : "partial",
      totalEvents: total,
      analyzedEvents: rows.length,
      validatedEvents: complete ? validated : null,
      unvalidatedEvents: complete && total !== null ? total - validated : null,
      complete,
      note: "O campo validado é um marcador do log. Não equivale, isoladamente, a receita contábil reconhecida ou conciliação bancária.",
    };
  } catch {
    return {
      source: "public.financeiro_logs", status: "unavailable", totalEvents: null,
      analyzedEvents: 0, validatedEvents: null, unvalidatedEvents: null,
      complete: false, issue: "gateway_logs_runtime_error",
      note: "Falha de execução ao consultar logs de pagamento.",
    };
  }
}

async function readCheckoutLeads(db: any): Promise<CheckoutLeadMetric> {
  try {
    // Somente contagens agregadas. Nunca ler nem enviar e-mails ou dados pessoais à NURA.
    const { data, error, count } = await db
      .from("leads_checkout_abandonado")
      .select("recuperado", { count: "exact" })
      .limit(5000);

    if (error) {
      console.error("[NURA_DIRETORIA][CHECKOUT_LEADS]", error.code ?? "query_failed");
      return {
        source: "public.leads_checkout_abandonado",
        status: "unavailable",
        total: null,
        recovered: null,
        pending: null,
        unknownStatus: null,
        analyzedRecords: 0,
        complete: false,
        issue: "checkout_leads_query_failed",
        note: "Contagem de checkouts abandonados indisponível.",
      };
    }

    const rows = (data ?? []) as Array<{ recuperado?: boolean | null }>;
    const complete = typeof count === "number" && count === rows.length;
    const recovered = rows.filter((row) => row.recuperado === true).length;
    const pending = rows.filter((row) => row.recuperado === false).length;
    const unknownStatus = rows.filter((row) => row.recuperado == null).length;

    return {
      source: "public.leads_checkout_abandonado",
      status: !complete ? "partial" : rows.length === 0 ? "empty" : "available",
      total: complete ? count : null,
      recovered: complete ? recovered : null,
      pending: complete ? pending : null,
      unknownStatus: complete ? unknownStatus : null,
      analyzedRecords: rows.length,
      complete,
      note: "Registros de checkout abandonado, não representam todos os leads, prospects, vendas ou conversões de marketing. Somente contagens agregadas; dados pessoais não são enviados à NURA.",
    };
  } catch {
    return {
      source: "public.leads_checkout_abandonado",
      status: "unavailable",
      total: null,
      recovered: null,
      pending: null,
      unknownStatus: null,
      analyzedRecords: 0,
      complete: false,
      issue: "checkout_leads_runtime_error",
      note: "Falha ao contar checkouts abandonados.",
    };
  }
}

async function readProducerAccounts(db: any): Promise<ProducerAccountsMetric> {
  try {
    const { data, error, count } = await db
      .from("animais")
      .select("user_id", { count: "exact" })
      .not("user_id", "is", null)
      .limit(5000);

    if (error) {
      console.error("[NURA_DIRETORIA][PRODUTORES]", error.code ?? "query_failed");
      return {
        source: "public.animais",
        status: "unavailable",
        accountsWithHerd: null,
        animals: null,
        unresolvedOwners: null,
        analyzedAnimals: 0,
        complete: false,
        issue: "producer_accounts_query_failed",
        note: "Não foi possível consultar os titulares do rebanho.",
      };
    }

    const rows = (data ?? []) as Array<{ user_id?: string | null }>;
    const completeAnimals = typeof count === "number" && count === rows.length;
    const distinctOwners = Array.from(new Set(
      rows.map((row) => row.user_id).filter((value): value is string => Boolean(value))
    ));

    if (distinctOwners.length === 0) {
      return {
        source: "public.animais",
        status: completeAnimals ? "empty" : "partial",
        accountsWithHerd: 0,
        animals: completeAnimals ? rows.length : null,
        unresolvedOwners: 0,
        analyzedAnimals: rows.length,
        complete: completeAnimals,
        note: "A fonte foi consultada; não há titulares com animais cadastrados.",
      };
    }

    const { data: profiles, error: profileError } = await db
      .from("profiles")
      .select("id")
      .in("id", distinctOwners);

    if (profileError) {
      return {
        source: "public.animais",
        status: "partial",
        accountsWithHerd: null,
        animals: completeAnimals ? rows.length : null,
        unresolvedOwners: null,
        analyzedAnimals: rows.length,
        complete: false,
        issue: "producer_profile_validation_failed",
        note: "Animais foram contados, mas não foi possível validar os titulares contra public.profiles.",
      };
    }

    const knownOwners = new Set((profiles ?? []).map((row: { id: string }) => row.id));
    const unresolvedOwners = distinctOwners.filter((owner) => !knownOwners.has(owner)).length;
    const verifiedOwners = distinctOwners.length - unresolvedOwners;

    return {
      source: "public.animais",
      status: !completeAnimals ? "partial" : unresolvedOwners > 0 ? "partial" : rows.length === 0 ? "empty" : "available",
      accountsWithHerd: completeAnimals ? verifiedOwners : null,
      animals: completeAnimals ? rows.length : null,
      unresolvedOwners: completeAnimals ? unresolvedOwners : null,
      analyzedAnimals: rows.length,
      complete: completeAnimals && unresolvedOwners === 0,
      issue: unresolvedOwners > 0 ? "animal_owner_profile_unresolved" : undefined,
      note: unresolvedOwners > 0
        ? `${unresolvedOwners} titular(es) com animais não possuem perfil público correspondente; os registros não foram atribuídos a outra conta.`
        : "Contas com rebanho contam apenas titulares encontrados em public.profiles; total de animais reflete a fonte public.animais.",
    };
  } catch {
    return {
      source: "public.animais",
      status: "unavailable",
      accountsWithHerd: null,
      animals: null,
      unresolvedOwners: null,
      analyzedAnimals: 0,
      complete: false,
      issue: "producer_accounts_runtime_error",
      note: "Falha de execução ao validar titulares com rebanho.",
    };
  }
}

async function readAdminFinance(
  db: any,
  adminUserId: string
): Promise<AdminFinanceMetric> {
  try {
    // Mesma view financeira oficial do CFO, limitada à identidade Admin Master autenticada.
    const { data, error, count } = await db
      .from("vw_financeiro_resumo")
      .select(
        "total_receitas, total_despesas, lucro, qtde_receitas, qtde_despesas",
        { count: "exact" }
      )
      .eq("user_id", adminUserId)
      .maybeSingle();

    if (error) {
      console.error("[NURA_DIRETORIA][FINANCEIRO_ADMIN]", error.code ?? "query_failed");
      return {
        source: "public.vw_financeiro_resumo",
        status: "unavailable",
        receitaBruta: null,
        despesas: null,
        resultadoOperacional: null,
        volumeMovimentado: null,
        quantidadeReceitas: null,
        quantidadeDespesas: null,
        totalMovimentacoes: null,
        complete: false,
        issue: "admin_finance_query_failed",
        note: "Financeiro da conta Admin Master indisponível.",
      };
    }

    if (!data) {
      return {
        source: "public.vw_financeiro_resumo",
        status: count === 0 ? "empty" : "unavailable",
        receitaBruta: null,
        despesas: null,
        resultadoOperacional: null,
        volumeMovimentado: null,
        quantidadeReceitas: null,
        quantidadeDespesas: null,
        totalMovimentacoes: null,
        complete: count === 0,
        ...(count === 0 ? {} : { issue: "admin_finance_count_unavailable" }),
        note: "A view foi consultada para a identidade Admin Master e não encontrou lançamentos. Isso não prova receita corporativa zero fora desta fonte.",
      };
    }

    const row = data as Record<string, unknown>;
    const receitaBruta = toFiniteNumber(row.total_receitas);
    const despesas = toFiniteNumber(row.total_despesas);
    const resultadoOperacional = toFiniteNumber(row.lucro);
    const volumeMovimentado =
      receitaBruta !== null && despesas !== null
        ? Number((receitaBruta + despesas).toFixed(2))
        : null;
    const quantidadeReceitas = toFiniteNumber(row.qtde_receitas);
    const quantidadeDespesas = toFiniteNumber(row.qtde_despesas);
    const complete = [
      receitaBruta,
      despesas,
      resultadoOperacional,
      volumeMovimentado,
      quantidadeReceitas,
      quantidadeDespesas,
    ].every((value) => value !== null);

    return {
      source: "public.vw_financeiro_resumo",
      status: complete ? "available" : "partial",
      receitaBruta,
      despesas,
      resultadoOperacional,
      volumeMovimentado,
      quantidadeReceitas,
      quantidadeDespesas,
      totalMovimentacoes:
        complete ? (quantidadeReceitas ?? 0) + (quantidadeDespesas ?? 0) : null,
      complete,
      ...(complete ? {} : { issue: "admin_finance_partial" }),
      note: "Indicadores da conta vinculada à identidade Admin Master. O volume lançado soma receitas e despesas, não é fluxo de caixa liquidado. Só representa escrituração corporativa se os lançamentos forem destinados à própria PecuariaTech; não misturar com finanças dos titulares.",
    };
  } catch {
    return {
      source: "public.vw_financeiro_resumo",
      status: "unavailable",
      receitaBruta: null,
      despesas: null,
      resultadoOperacional: null,
      volumeMovimentado: null,
      quantidadeReceitas: null,
      quantidadeDespesas: null,
      totalMovimentacoes: null,
      complete: false,
      issue: "admin_finance_runtime_error",
      note: "Falha ao consultar o financeiro da conta Admin Master.",
    };
  }
}

async function readTenantFinance(
  db: any,
  excludedAdminUserId: string
): Promise<TenantFinanceMetric> {
  try {
    // A Diretoria consulta somente quantidades; valores financeiros de produtores não são necessários.
    const { data, error, count } = await db
      .from("vw_financeiro_resumo")
      .select("user_id,qtde_receitas,qtde_despesas", { count: "exact" })
      .neq("user_id", excludedAdminUserId)
      .limit(5000);

    if (error) {
      console.error("[NURA_DIRETORIA][FINANCEIRO_TITULARES]", error.code ?? "query_failed");
      return {
        source: "public.vw_financeiro_resumo", status: "unavailable",
        holders: null, quantidadeReceitas: null, quantidadeDespesas: null,
        totalMovimentacoes: null, complete: false,
        issue: "tenant_activity_count_query_failed",
        note: "Contagem agregada da atividade financeira dos produtores indisponível.",
      };
    }

    const rows = (data ?? []) as Array<Record<string, unknown>>;
    const complete = typeof count === "number" && count === rows.length;
    const sumCount = (key: string): number => rows.reduce((total, row) => total + (toFiniteNumber(row[key]) ?? 0), 0);
    const holders = new Set(rows.map(row => row.user_id).filter(Boolean)).size;
    const quantidadeReceitas = complete ? sumCount("qtde_receitas") : null;
    const quantidadeDespesas = complete ? sumCount("qtde_despesas") : null;

    return {
      source: "public.vw_financeiro_resumo",
      status: count === 0 && complete ? "empty" : complete ? "available" : "partial",
      holders: complete ? holders : null,
      quantidadeReceitas,
      quantidadeDespesas,
      totalMovimentacoes:
        quantidadeReceitas !== null && quantidadeDespesas !== null
          ? quantidadeReceitas + quantidadeDespesas
          : null,
      complete,
      note: "Atividade agregada dos produtores, sem valores monetários, descrições ou lançamentos individuais. Exibe somente quantidade de receitas e despesas registradas.",
    };
  } catch {
    return {
      source: "public.vw_financeiro_resumo", status: "unavailable",
      holders: null, quantidadeReceitas: null, quantidadeDespesas: null,
      totalMovimentacoes: null, complete: false,
      issue: "tenant_activity_count_runtime_error",
      note: "Falha de execução ao consultar contagens agregadas dos produtores.",
    };
  }
}

async function readConfiguredPrices(db: any): Promise<PricingMetric> {
  try {
    const { data, error, count } = await db
      .from("planos_precos")
      .select("plano_codigo, preco_atual, preco_mensal", { count: "exact" })
      .eq("ativo", true)
      .limit(100);

    if (error) {
      console.error("[NURA_DIRETORIA][PRECOS]", error.code ?? "query_failed");
      return {
        source: "public.planos_precos", status: "unavailable", complete: false,
        records: null, issue: "pricing_query_failed",
        note: "Preços configurados indisponíveis.",
      };
    }

    const rows = (data ?? []) as Array<Record<string, unknown>>;
    const complete = typeof count === "number" && count === rows.length;
    return {
      source: "public.planos_precos",
      status: count === 0 && complete ? "empty" : complete ? "available" : "partial",
      complete,
      records: complete ? rows.map((row) => ({
        codigo: typeof row.plano_codigo === "string" ? row.plano_codigo : "plano_sem_codigo",
        precoAtual: toFiniteNumber(row.preco_atual),
        precoMensal: toFiniteNumber(row.preco_mensal),
      })) : null,
      note: "Tabela de preços configurados. Preço de tabela não é pagamento recebido nem faturamento reconhecido.",
    };
  } catch {
    return {
      source: "public.planos_precos", status: "unavailable", complete: false,
      records: null, issue: "pricing_runtime_error",
      note: "Falha de execução ao consultar preços configurados.",
    };
  }
}

function getApplicationMetric(): ApplicationMetric {
  const nuraGatewayConfigured = Boolean(
    process.env.NURA_PYTHON_URL?.trim() &&
    process.env.NURA_INTERNAL_TOKEN?.trim()
  );

  return {
    source: "vercel_runtime_environment",
    environment: process.env.VERCEL_ENV || process.env.NODE_ENV || "unknown",
    host: process.env.VERCEL_URL || null,
    branch: process.env.VERCEL_GIT_COMMIT_REF || null,
    commit: process.env.VERCEL_GIT_COMMIT_SHA || null,
    nuraGatewayConfigured,
    note: "Metadados do deployment que atende esta consulta. Identificam o artefato web atual; não comprovam disponibilidade ponta a ponta, histórico de deploy ou conexão funcional de serviços externos. A presença das configurações do gateway não substitui um teste de execução.",
  };
}

export async function getNuraDirectorOperationalSnapshot(): Promise<NuraOperationalSnapshot> {
  const authorization = await requireAdminMaster();
  if (authorization.status !== 200) {
    return {
      authorized: false,
      status: authorization.status,
      reason: "admin_master_authorization_required",
    };
  }

  const generatedAt = new Date().toISOString();
  const unavailable = (source: string): CountMetric => emptyCount(source, "unavailable", "supabase_server_config_missing");
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    return {
      authorized: true,
      generatedAt,
      scope: "aggregated_operational_snapshot",
      auditoriaDetalhada: unavailableExecutiveAuditDetails(),
      aplicacao: getApplicationMetric(),
      assinaturas: {
        source: "public.assinaturas", status: "unavailable", totalRecords: null,
        analyzedRecords: 0, complete: false, activeRecords: null, plans: null,
        byStatus: null, issue: "supabase_server_config_missing",
        note: "Configuração server-side do Supabase ausente.",
      },
      modulos: {
        rebanho: unavailable("public.animais"), engorda: unavailable("public.engorda"),
        lotesEngorda: unavailable("public.lotes_engorda"), pastagens: unavailable("public.pastagens"),
        piquetes: unavailable("public.piquetes"), itensNutricao: unavailable("public.nutricao_itens"),
        aplicacoesNutricao: unavailable("public.nutricao_aplicacoes"),
        movimentacoesTitulares: unavailable("public.movimentacoes"),
      },
      perfis: unavailable("public.profiles"),
      pagamentosGateway: {
        source: "public.financeiro_logs", status: "unavailable", totalEvents: null,
        analyzedEvents: 0, validatedEvents: null, unvalidatedEvents: null,
        complete: false, issue: "supabase_server_config_missing",
        note: "Logs de pagamento indisponíveis.",
      },
      precosConfigurados: {
        source: "public.planos_precos", status: "unavailable", complete: false,
        records: null, issue: "supabase_server_config_missing",
        note: "Preços configurados indisponíveis.",
      },
      financeiroTitulares: {
        source: "public.vw_financeiro_resumo", status: "unavailable", holders: null,
        quantidadeReceitas: null, quantidadeDespesas: null, totalMovimentacoes: null,
        complete: false,
        issue: "supabase_server_config_missing",
        note: "Contagem agregada da atividade dos produtores indisponível.",
      },
      financeiroAdmin: {
        source: "public.vw_financeiro_resumo", status: "unavailable",
        receitaBruta: null, despesas: null, resultadoOperacional: null,
        volumeMovimentado: null,
        quantidadeReceitas: null, quantidadeDespesas: null, totalMovimentacoes: null,
        complete: false, issue: "supabase_server_config_missing",
        note: "Financeiro da conta Admin Master indisponível.",
      },
      produtores: {
        source: "public.animais", status: "unavailable", accountsWithHerd: null,
        animals: null, unresolvedOwners: null, analyzedAnimals: 0, complete: false,
        issue: "supabase_server_config_missing",
        note: "Base de titulares com rebanho indisponível.",
      },
      leadsCheckout: {
        source: "public.leads_checkout_abandonado", status: "unavailable",
        total: null, recovered: null, pending: null, unknownStatus: null,
        analyzedRecords: 0, complete: false,
        issue: "supabase_server_config_missing",
        note: "Contagem de checkouts abandonados indisponível.",
      },
      rtv: {
        colaboradoresAtivos: unavailable("public.rtv_colaboradores"),
        carteira: unavailable("public.rtv_carteira"),
        atribuicoes: unavailable("public.rtv_atribuicoes_vendas"),
        comissoes: unavailable("public.rtv_comissoes"),
        indicacoes: unavailable("public.rtv_indicacoes"),
        atividades: unavailable("public.rtv_atividades"),
      },
      telemetria: {
        status: "partial",
        applicationLogs: true,
        apiLatency: false,
        pageUsage: false,
        authFailureEvents: false,
        note: "O SDK Sentry está instalado para captura de exceções, mas o feed de eventos Sentry não está conectado à Diretoria. function_performance_logs está sem registros; latência real de APIs ainda não foi instrumentada.",
      },
      alertas: ["Supabase server-side não configurado; o relatório operacional está incompleto."],
    };
  }

  try {
    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const db = supabase as any;

    const auditoriaDetalhada = await readExecutiveAuditDetails(db, authorization.userId);

    const moduleSources = [
      ["rebanho", "animais"],
      ["engorda", "engorda"],
      ["lotesEngorda", "lotes_engorda"],
      ["pastagens", "pastagens"],
      ["piquetes", "piquetes"],
      ["itensNutricao", "nutricao_itens"],
      ["aplicacoesNutricao", "nutricao_aplicacoes"],
      ["movimentacoesTitulares", "movimentacoes"],
    ] as const;

    const [
      assinaturas,
      pagamentosGateway,
      financeiroTitulares,
      financeiroAdmin,
      produtores,
      leadsCheckout,
      precosConfigurados,
      perfis,
      moduleResults,
      colaboradoresAtivos,
      carteira,
      atribuicoes,
      comissoes,
      indicacoes,
      atividades,
    ] = await Promise.all([
      readSubscriptions(db),
      readGatewayEvents(db),
      readTenantFinance(db, authorization.userId),
      readAdminFinance(db, authorization.userId),
      readProducerAccounts(db),
      readCheckoutLeads(db),
      readConfiguredPrices(db),
      countRows(db, "profiles"),
      Promise.all(moduleSources.map(async ([key, table]) => [key, await countRows(db, table)] as const)),
      countRows(db, "rtv_colaboradores", { ativo: true }),
      countRows(db, "rtv_carteira"),
      countRows(db, "rtv_atribuicoes_vendas"),
      countRows(db, "rtv_comissoes"),
      countRows(db, "rtv_indicacoes"),
      countRows(db, "rtv_atividades"),
    ]);

    const modulos = Object.fromEntries(moduleResults) as Record<string, CountMetric>;
    const alertas: string[] = [];

    if (assinaturas.status === "empty") {
      alertas.push("A tabela de assinaturas não possui registros atuais; isso não comprova ausência de usuários ou de pagamentos fora dessa fonte.");
    }
    if (pagamentosGateway.status === "empty" || pagamentosGateway.validatedEvents === 0) {
      alertas.push("Não há eventos de pagamento marcados como validados na fonte consultada.");
    }
    if (leadsCheckout.status === "empty") {
      alertas.push("A fonte de checkouts abandonados foi consultada e não possui registros; não há base para estimar leads ou taxa de recuperação de campanhas.");
    }
    if (precosConfigurados.status === "empty") {
      alertas.push("Nenhum preço ativo foi encontrado em planos_precos.");
    }
    for (const [moduleName, metric] of Object.entries(modulos)) {
      if (metric.status === "unavailable" || metric.status === "partial") {
        alertas.push(`Fonte do módulo ${moduleName} indisponível ou parcial; não interpretar como zero.`);
      }
    }
    if (financeiroTitulares.status === "available") {
      alertas.push("Os totais financeiros disponíveis pertencem aos titulares/propriedades clientes, não à contabilidade da PecuariaTech.");
    }
    alertas.push("Monitoramento de eventos Sentry, latência de APIs, navegação, sessões e falhas de autenticação ainda está parcialmente conectado; consulte o Monitoramento ao vivo.");
    if (Object.values(auditoriaDetalhada).some(source => source.status === "partial" || source.status === "unavailable")) {
      alertas.push("A auditoria detalhada contém fontes parciais ou indisponíveis; consulte status, totalRecords, includedRecords e note antes de concluir a análise.");
    }

    return {
      authorized: true,
      generatedAt,
      scope: "aggregated_operational_snapshot",
      auditoriaDetalhada,
      aplicacao: getApplicationMetric(),
      assinaturas,
      modulos,
      perfis,
      pagamentosGateway,
      precosConfigurados,
      financeiroTitulares,
      financeiroAdmin,
      produtores,
      leadsCheckout,
      rtv: { colaboradoresAtivos, carteira, atribuicoes, comissoes, indicacoes, atividades },
      telemetria: {
        status: "partial",
        applicationLogs: true,
        apiLatency: false,
        pageUsage: false,
        authFailureEvents: false,
        note: "O SDK Sentry está instalado para captura de exceções, mas o feed de eventos Sentry não está conectado à Diretoria. function_performance_logs está sem registros; latência real de APIs ainda não foi instrumentada.",
      },
      alertas,
    };
  } catch (error) {
    console.error("[NURA_DIRETORIA][OVERVIEW]", error instanceof Error ? error.name : "unknown_error");
    return {
      authorized: false,
      status: 500,
      reason: "nura_operational_snapshot_runtime_error",
    };
  }
}