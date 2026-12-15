import Link from "next/link";
import NuraDirectorChat from "./NuraDirectorChat";
import NuraLiveMonitor from "./NuraLiveMonitor";
import NuraFinancialLedger from "./NuraFinancialLedger";

import {
  getNuraDirectorOperationalSnapshot,
} from "@/app/services/admin/nura/getNuraDirectorOperationalSnapshot";

export const dynamic = "force-dynamic";

export default async function NuraDirectorPage() {
  const report = await getNuraDirectorOperationalSnapshot();

  if ("status" in report) {
    const authorizationFailure =
      report.status === 401 || report.status === 403;

    return (
      <main className="min-h-screen bg-[#e3ece4] px-4 py-8 sm:px-6">
        <div className="mx-auto max-w-4xl">
        <section className="rounded-3xl border border-red-200 bg-red-50 p-8">
          <h1 className="text-2xl font-black text-red-700">
            {authorizationFailure
              ? "Acesso restrito"
              : "Autorização indisponível"}
          </h1>

          <p className="mt-3 text-sm text-red-600">
            A Diretoria exige validação central do Admin Master.
            Nenhuma consulta administrativa foi executada.
          </p>
        </section>
        </div>
      </main>
    );
  }

  const assinatura = report.assinaturas;

  const totalLabel =
    assinatura.totalRecords === null
      ? "Indisponível"
      : assinatura.totalRecords.toLocaleString("pt-BR");

  const activeLabel =
    assinatura.activeRecords === null
      ? "Não consolidado"
      : assinatura.activeRecords.toLocaleString("pt-BR");

  const planEntries = assinatura.plans
    ? Object.entries(assinatura.plans)
    : [];

  const moduleLabels: Record<string, string> = {
    rebanho: "Rebanho",
    engorda: "Engorda",
    lotesEngorda: "Lotes de engorda",
    pastagens: "Pastagens",
    piquetes: "Piquetes",
    itensNutricao: "Itens de nutrição",
    aplicacoesNutricao: "Aplicações de nutrição",
    movimentacoesTitulares: "Movimentações dos titulares",
  };
  const moduleEntries = Object.entries(report.modulos);
  const auditLabels: Record<string, string> = {
    financeiroLancamentosTitulares: "Lançamentos financeiros dos titulares",
    financeiroLancamentosAdmin: "Lançamentos do Admin Master",
    movimentacoesTitulares: "Movimentações dos titulares",
    movimentacoesAdmin: "Movimentações do Admin Master",
    assinaturas: "Assinaturas pagas",
    concessoesGratuitas: "Concessões e gratuidades",
    trials: "Trials temporários",
    pagamentosGateway: "Eventos do Mercado Pago",
    rebanho: "Animais e titulares",
    movimentacoesRebanho: "Movimentações dos animais",
    dadosSensores: "Leituras de sensores",
    engorda: "Lotes de engorda",
    associacoesEngorda: "Vínculos animal–lote",
    pastagens: "Pastagens",
    piquetes: "Piquetes",
    itensNutricao: "Insumos nutricionais",
    aplicacoesNutricao: "Aplicações nutricionais",
    colaboradoresRTV: "Colaboradores RTV",
    carteiraRTV: "Carteiras RTV",
    atribuicoesRTV: "Atribuições comerciais RTV",
    comissoesRTV: "Comissões RTV",
    indicacoesRTV: "Indicações e origem RTV",
    atividadesRTV: "Atividades comerciais RTV",
    leadsCheckout: "Checkouts abandonados",
  };
  const auditEntries = Object.entries(report.auditoriaDetalhada);
  const auditValue = (value: unknown) => {
    if (value === null || value === undefined || value === "") return "—";
    if (typeof value === "boolean") return value ? "Sim" : "Não";
    if (typeof value === "object") return JSON.stringify(value);
    return String(value);
  };
  const countText = (value: number | null) =>
    value === null ? "Indisponível" : value.toLocaleString("pt-BR");
  const moneyText = (value: number | null) =>
    value === null
      ? "Indisponível"
      : value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const statusText = (status: string) =>
    ({
      available: "Disponível",
      empty: "Sem registros",
      partial: "Parcial",
      unavailable: "Indisponível",
    })[status] ?? "Não classificado";

  const sourceStatus = {
    available: "Consulta concluída",
    empty: "Fonte consultada — sem registros",
    partial: "Consulta parcial — não consolidada",
    unavailable: "Fonte indisponível",
  }[assinatura.status];

  return (
    <main className="min-h-screen bg-[#e3ece4] px-3 py-4 sm:px-5 lg:px-8">
      <div className="mx-auto grid max-w-[1720px] grid-cols-1 items-start gap-5 xl:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="hidden xl:sticky xl:top-5 xl:block">
          <div className="overflow-hidden rounded-[28px] border border-[#284b39] bg-[#102c20] p-5 text-white shadow-2xl">
            <p className="text-[9px] font-black uppercase tracking-[0.24em] text-emerald-300">PecuariaTech · Executive Office</p>
            <div className="mt-5 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-emerald-200/20 bg-emerald-300/10 text-lg font-black text-emerald-200">N</div>
              <div>
                <h2 className="text-xl font-black tracking-tight">NURA</h2>
                <p className="text-[11px] text-emerald-100/65">Diretoria Executiva 360°</p>
              </div>
            </div>
            <div className="mt-5 rounded-2xl border border-emerald-100/10 bg-white/5 p-3">
              <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-emerald-200/70">Contexto atual</p>
              <p className="mt-1 text-sm font-bold">Admin Master</p>
              <p className="mt-1 text-[10px] text-emerald-100/60">Visão administrativa · leitura controlada</p>
            </div>
            <nav aria-label="Navegação da Diretoria NURA" className="mt-6 space-y-1">
              <a href="#overview" className="block rounded-xl bg-emerald-300/10 px-3 py-2.5 text-sm font-bold text-emerald-100">Visão executiva</a>
              <a href="#cadastros" className="block rounded-xl px-3 py-2.5 text-sm text-emerald-50/75 transition hover:bg-white/8 hover:text-white">Base própria · cadastros</a>
              <a href="#governance" className="block rounded-xl px-3 py-2.5 text-sm text-emerald-50/75 transition hover:bg-white/8 hover:text-white">Governança SaaS</a>
              <a href="#live-monitor" className="block rounded-xl px-3 py-2.5 text-sm text-emerald-50/75 transition hover:bg-white/8 hover:text-white">Observabilidade 360°</a>
              <a href="#financial-ledger" className="block rounded-xl px-3 py-2.5 text-sm text-emerald-50/75 transition hover:bg-white/8 hover:text-white">Controladoria financeira</a>
              <a href="#operations" className="block rounded-xl px-3 py-2.5 text-sm text-emerald-50/75 transition hover:bg-white/8 hover:text-white">Operação da plataforma</a>
              <a href="#sources-audit" className="block rounded-xl px-3 py-2.5 text-sm text-emerald-50/75 transition hover:bg-white/8 hover:text-white">Auditoria das fontes</a>
              <a href="#nura-chat" className="block rounded-xl px-3 py-2.5 text-sm text-emerald-50/75 transition hover:bg-white/8 hover:text-white">Consultoria NURA</a>
              <a href="#authority" className="block rounded-xl px-3 py-2.5 text-sm text-emerald-50/75 transition hover:bg-white/8 hover:text-white">Protocolo de autoridade</a>
            </nav>
            <div className="mt-6 border-t border-white/10 pt-5">
              <p className="text-[9px] font-black uppercase tracking-[0.18em] text-emerald-200/70">Acesso rápido</p>
              <div className="mt-3 grid gap-2">
                <Link href="/dashboard/rebanho/novo" className="rounded-xl bg-emerald-300 px-3 py-2.5 text-center text-xs font-black text-[#102c20] transition hover:bg-emerald-200">+ Registrar animal</Link>
                <Link href="/dashboard/engorda/novo" className="rounded-xl border border-white/15 px-3 py-2.5 text-center text-xs font-bold text-emerald-50 transition hover:bg-white/8">+ Registrar lote</Link>
                <Link href="/dashboard/engorda/novo#adicionar-arquivo" className="rounded-xl border border-white/15 px-3 py-2.5 text-center text-xs font-bold text-emerald-50 transition hover:bg-white/8">Adicionar arquivo de lotes</Link>
                <Link href="/dashboard/pastagem/novo" className="rounded-xl border border-white/15 px-3 py-2.5 text-center text-xs font-bold text-emerald-50 transition hover:bg-white/8">+ Registrar pastagem</Link>
                <Link href="/dashboard/pastagem/piquetes/novo" className="rounded-xl border border-white/15 px-3 py-2.5 text-center text-xs font-bold text-emerald-50 transition hover:bg-white/8">+ Registrar piquete</Link>
              </div>
            </div>
            <p className="mt-5 text-[10px] leading-relaxed text-emerald-100/45">Dados próprios são vinculados à sessão autenticada. Dados de produtores permanecem segregados por titular.</p>
          </div>
        </aside>

        <div className="min-w-0 space-y-6">
          <nav aria-label="Atalhos executivos" className="flex gap-2 overflow-x-auto rounded-2xl border border-[#d6e3d5] bg-[#e9f1e9] p-2 shadow-sm xl:hidden">
            <a href="#overview" className="shrink-0 rounded-xl bg-[#153b2a] px-3 py-2 text-xs font-bold text-white">Visão geral</a>
            <a href="#cadastros" className="shrink-0 rounded-xl px-3 py-2 text-xs font-bold text-[#315b45] hover:bg-[#d5e2d5]">Cadastros</a>
            <a href="#live-monitor" className="shrink-0 rounded-xl px-3 py-2 text-xs font-bold text-[#315b45] hover:bg-[#d5e2d5]">Observabilidade</a>
            <a href="#financial-ledger" className="shrink-0 rounded-xl px-3 py-2 text-xs font-bold text-[#315b45] hover:bg-[#d5e2d5]">Financeiro</a>
            <a href="#operations" className="shrink-0 rounded-xl px-3 py-2 text-xs font-bold text-[#315b45] hover:bg-[#d5e2d5]">Operação</a>
            <a href="#nura-chat" className="shrink-0 rounded-xl px-3 py-2 text-xs font-bold text-[#315b45] hover:bg-[#d5e2d5]">NURA</a>
          </nav>

      <section id="overview" className="scroll-mt-6 overflow-hidden rounded-[28px] border border-[#d3e1d3] bg-[#eff5ef] shadow-[0_18px_55px_-35px_rgba(16,44,32,0.45)]">

        <div className="relative overflow-hidden bg-[radial-gradient(circle_at_85%_15%,rgba(73,145,101,0.45),transparent_34%),linear-gradient(120deg,#102b20_0%,#18452f_55%,#24583d_100%)] px-6 py-8 text-white sm:px-9 sm:py-10">

          <div className="text-xs font-black uppercase tracking-[0.2em] text-green-100">
            NURA • Diretoria Executiva
          </div>

          <h1 className="mt-4 text-3xl font-black tracking-tight sm:text-4xl lg:text-[2.7rem]">
            Inteligência Empresarial 360°
          </h1>

          <p className="mt-4 max-w-3xl text-sm leading-relaxed text-green-100">
            Assessoria executiva do Admin Master para análise empresarial,
            controladoria, finanças e gestão agropecuária.
          </p>

          <div className="mt-7 flex flex-wrap gap-3 text-xs font-bold">
            <span className="rounded-full border border-white/20 bg-[#dce7dc]/10 px-4 py-2">
              ADMIN MASTER
            </span>

            <span className="rounded-full border border-white/20 bg-[#dce7dc]/10 px-4 py-2">
              SOMENTE LEITURA
            </span>
          </div>

        </div>
      </section>

      <section id="cadastros" className="scroll-mt-6 overflow-hidden rounded-[28px] border border-[#d5e2d3] bg-[#dce7dc] p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#68836f]">Base própria · Admin Master</p>
            <h2 className="mt-1 text-xl font-black tracking-tight text-[#163a29]">Cadastros pecuários e tecnológicos</h2>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#637968]">A base própria começa vazia e permanece pronta para receber seus registros. Ao cadastrar, a aplicação utiliza sua sessão Admin Master como titular; os dados dos pecuaristas continuam separados.</p>
          </div>
          <span className="rounded-full border border-[#d5e4d5] bg-[#e6efe7] px-3 py-1.5 text-[10px] font-bold text-[#315b45]">Estrutura preservada · pronta para uso</span>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
          <Link href="/dashboard/rebanho/novo" className="group rounded-2xl border border-[#dce7da] bg-[#eef4ee] p-4 transition hover:-translate-y-0.5 hover:border-[#8bb99a] hover:shadow-md">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#dce9de] text-lg">🐄</span>
            <span className="mt-3 block text-sm font-black text-[#183c2b]">Registrar animal</span>
            <span className="mt-1 block text-xs leading-relaxed text-[#6a806f]">Identificação, raça, peso e rastreabilidade.</span>
            <span className="mt-3 inline-flex text-xs font-black text-[#2e6947]">Abrir cadastro →</span>
          </Link>
          <div className="rounded-2xl border border-[#dce7da] bg-[#eef4ee] p-4 transition hover:border-[#8bb99a] hover:shadow-md">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#dce9de] text-lg">⚖️</span>
            <span className="mt-3 block text-sm font-black text-[#183c2b]">Registrar lote de engorda</span>
            <span className="mt-1 block text-xs leading-relaxed text-[#6a806f]">Pesos, ciclo, alimentação e desempenho.</span>
            <div className="mt-3 flex flex-wrap gap-3 text-xs font-black text-[#2e6947]">
              <Link href="/dashboard/engorda/novo" className="hover:underline">Abrir cadastro →</Link>
              <Link href="/dashboard/engorda/novo#adicionar-arquivo" className="hover:underline">Adicionar arquivo de lotes →</Link>
            </div>
          </div>
          <Link href="/dashboard/pastagem/novo" className="group rounded-2xl border border-[#dce7da] bg-[#eef4ee] p-4 transition hover:-translate-y-0.5 hover:border-[#8bb99a] hover:shadow-md">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#dce9de] text-lg">🌱</span>
            <span className="mt-3 block text-sm font-black text-[#183c2b]">Registrar pastagem</span>
            <span className="mt-1 block text-xs leading-relaxed text-[#6a806f]">Área, forragem, manejo e capacidade de suporte.</span>
            <span className="mt-3 inline-flex text-xs font-black text-[#2e6947]">Abrir cadastro →</span>
          </Link>
          <Link href="/dashboard/pastagem/piquetes/novo" className="group rounded-2xl border border-[#dce7da] bg-[#eef4ee] p-4 transition hover:-translate-y-0.5 hover:border-[#8bb99a] hover:shadow-md">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#dce9de] text-lg">📍</span>
            <span className="mt-3 block text-sm font-black text-[#183c2b]">Registrar piquete</span>
            <span className="mt-1 block text-xs leading-relaxed text-[#6a806f]">Divisão de área, capacidade e situação.</span>
            <span className="mt-3 inline-flex text-xs font-black text-[#2e6947]">Abrir cadastro →</span>
          </Link>
        </div>
      </section>

      <section id="governance" className="scroll-mt-6 space-y-5">

        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#668071]">Governança · Receita recorrente</p>
          <h2 className="mt-1 text-xl font-black text-[#173222]">
            Governança SaaS — Assinaturas
          </h2>

          <p className="mt-2 text-sm text-[#557564]">
            Consulta direta e restrita à fonte administrativa validada.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-3">

          <article className="rounded-3xl border border-[#dbe7de] bg-[#dce7dc] p-7 shadow-sm">
            <p className="text-sm text-[#557564]">
              Registros na fonte
            </p>

            <p className="mt-3 text-3xl font-black text-[#173222]">
              {totalLabel}
            </p>
          </article>

          <article className="rounded-3xl border border-[#dbe7de] bg-[#dce7dc] p-7 shadow-sm">
            <p className="text-sm text-[#557564]">
              Assinaturas ativas
            </p>

            <p className="mt-3 text-3xl font-black text-[#173222]">
              {activeLabel}
            </p>
          </article>

          <article className="rounded-3xl border border-[#dbe7de] bg-[#dce7dc] p-7 shadow-sm">
            <p className="text-sm text-[#557564]">
              Planos identificados
            </p>

            <p className="mt-3 text-3xl font-black text-[#173222]">
              {assinatura.plans === null
                ? "Indisponível"
                : planEntries.length.toLocaleString("pt-BR")}
            </p>
          </article>

        </div>

        <div className="rounded-3xl border border-[#dbe7de] bg-[#dce7dc] p-7 shadow-sm">

          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-black text-[#173222]">
              Estado da fonte
            </h3>

            <span className="rounded-full bg-[#cfddcf] px-4 py-2 text-xs font-bold text-[#28553b]">
              {sourceStatus}
            </span>
          </div>

          <p className="mt-4 text-sm text-[#557564]">
            Origem: {assinatura.source}
          </p>

          <p className="mt-2 text-sm text-[#557564]">
            Registros analisados: {assinatura.analyzedRecords}
          </p>

          <p className="mt-2 text-sm text-[#557564]">
            Consulta completa: {assinatura.complete ? "Sim" : "Não"}
          </p>

          {assinatura.issue && (
            <p className="mt-3 text-sm font-semibold text-red-700">
              Fonte indisponível: {assinatura.issue}
            </p>
          )}

          {assinatura.status === "empty" && (
            <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
              A consulta foi realizada, mas a tabela não possui registros.
              Isso não comprova ausência de pagamentos nem receita SaaS zero.
            </p>
          )}

          {assinatura.status === "partial" && (
            <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
              A consulta atingiu o limite de leitura. Os totais de status
              e distribuição de planos não serão apresentados como consolidados.
            </p>
          )}

          <p className="mt-4 border-t border-[#dbe7de] pt-4 text-xs leading-relaxed text-[#557564]">
            {assinatura.note}
          </p>

          {assinatura.byStatus && Object.keys(assinatura.byStatus).length > 0 && (
            <div className="mt-6 space-y-3">
              <h4 className="text-sm font-black text-[#173222]">Registros por situação</h4>
              {Object.entries(assinatura.byStatus).map(([status, total]) => (
                <div key={status} className="flex items-center justify-between rounded-xl bg-[#cfddcf] px-4 py-3 text-sm">
                  <span className="font-semibold capitalize text-[#173222]">{status}</span>
                  <span className="font-black text-[#28553b]">{total.toLocaleString("pt-BR")}</span>
                </div>
              ))}
              <p className="text-xs leading-relaxed text-[#557564]">São estados registrados na fonte atual. Não representam, isoladamente, o histórico completo de novas vendas ou cancelamentos.</p>
            </div>
          )}

          {planEntries.length > 0 && (
            <div className="mt-6 space-y-3">
              <h4 className="text-sm font-black text-[#173222]">
                Distribuição por plano
              </h4>

              {planEntries.map(([plan, total]) => (
                <div
                  key={plan}
                  className="flex items-center justify-between rounded-xl bg-[#cfddcf] px-4 py-3 text-sm"
                >
                  <span className="font-semibold text-[#173222]">
                    {plan}
                  </span>

                  <span className="font-black text-[#28553b]">
                    {total.toLocaleString("pt-BR")}
                  </span>
                </div>
              ))}
            </div>
          )}

        </div>
      </section>

      <section id="operations" className="scroll-mt-6 space-y-5">
        <div id="live-monitor" className="scroll-mt-6"><NuraLiveMonitor /></div>
        <div id="financial-ledger" className="scroll-mt-6"><NuraFinancialLedger /></div>

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-black text-[#173222]">Monitoramento operacional 360°</h2>
            <p className="mt-2 text-sm text-[#557564]">
              Snapshot somente leitura das fontes existentes. Gerado em {new Date(report.generatedAt).toLocaleString("pt-BR", { timeZone: "America/Cuiaba" })}.
            </p>
          </div>
          <a
            href="/dashboard/admin/nura"
            className="rounded-xl border border-[#dbe7de] px-4 py-2 text-xs font-bold text-[#28553b] hover:bg-[#cfddcf]"
          >
            Atualizar leitura
          </a>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
          <article className="rounded-2xl border border-[#dbe7de] bg-[#dce7dc] p-5">
            <p className="text-xs font-bold uppercase tracking-wide text-[#668071]">Perfis registrados</p>
            <p className="mt-2 text-2xl font-black text-[#173222]">{countText(report.perfis.records)}</p>
            <p className="mt-1 text-xs text-[#668071]">{statusText(report.perfis.status)} · {report.perfis.source}</p>
          </article>
          <article className="rounded-2xl border border-[#dbe7de] bg-[#dce7dc] p-5">
            <p className="text-xs font-bold uppercase tracking-wide text-[#668071]">Eventos do gateway</p>
            <p className="mt-2 text-2xl font-black text-[#173222]">{countText(report.pagamentosGateway.totalEvents)}</p>
            <p className="mt-1 text-xs text-[#668071]">
              Validados: {countText(report.pagamentosGateway.validatedEvents)}
            </p>
          </article>
          <article className="rounded-2xl border border-[#dbe7de] bg-[#dce7dc] p-5">
            <p className="text-xs font-bold uppercase tracking-wide text-[#668071]">Fontes de módulos disponíveis</p>
            <p className="mt-2 text-2xl font-black text-[#173222]">
              {moduleEntries.filter(([, metric]) => metric.status === "available" || metric.status === "empty").length}/{moduleEntries.length}
            </p>
            <p className="mt-1 text-xs text-[#668071]">Fontes consultadas sem erro de leitura</p>
          </article>
          <article className="rounded-2xl border border-[#dbe7de] bg-[#dce7dc] p-5">
            <p className="text-xs font-bold uppercase tracking-wide text-[#668071]">Contas produtoras com rebanho</p>
            <p className="mt-2 text-2xl font-black text-[#173222]">{countText(report.produtores.accountsWithHerd)}</p>
            <p className="mt-1 text-xs text-[#668071]">{countText(report.produtores.animals)} animais · {statusText(report.produtores.status)}</p>
            {report.produtores.unresolvedOwners !== null && report.produtores.unresolvedOwners > 0 ? (
              <p className="mt-1 text-xs font-semibold text-amber-700">{report.produtores.unresolvedOwners} titular(es) sem perfil reconciliado</p>
            ) : null}
          </article>
          <article className="rounded-2xl border border-[#dbe7de] bg-[#dce7dc] p-5">
            <p className="text-xs font-bold uppercase tracking-wide text-[#668071]">Checkouts abandonados</p>
            <p className="mt-2 text-2xl font-black text-[#173222]">{countText(report.leadsCheckout.total)}</p>
            <p className="mt-1 text-xs text-[#668071]">
              Recuperados: {countText(report.leadsCheckout.recovered)} · Pendentes: {countText(report.leadsCheckout.pending)}
            </p>
            <p className="mt-1 text-xs text-[#668071]">{statusText(report.leadsCheckout.status)} · não equivale a todos os leads de marketing</p>
          </article>
          <article className="rounded-2xl border border-[#dbe7de] bg-[#dce7dc] p-5">
            <p className="text-xs font-bold uppercase tracking-wide text-[#668071]">Produtores com atividade financeira</p>
            <p className="mt-2 text-2xl font-black text-[#173222]">{countText(report.financeiroTitulares.holders)}</p>
            <p className="mt-1 text-xs text-[#668071]">{countText(report.financeiroTitulares.totalMovimentacoes)} registros · somente contagem, sem valores</p>
          </article>
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <article className="rounded-3xl border border-[#dbe7de] bg-[#dce7dc] p-6 shadow-sm">
            <h3 className="font-black text-[#173222]">Estado das fontes da plataforma</h3>
            <p className="mt-1 text-xs text-[#668071]">Indicadores consolidados por titular. Não representam a base própria do Admin Master.</p>
            <div className="mt-4 space-y-3">
              {moduleEntries.map(([key, metric]) => (
                <div key={key} className="flex items-center justify-between gap-4 border-b border-[#edf2ee] pb-3 last:border-0">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#173222]">{moduleLabels[key] ?? key}</p>
                    <p className="mt-1 text-xs text-[#668071]">{metric.source}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-black text-[#173222]">{countText(metric.records)}</p>
                    <p className="text-xs text-[#668071]">{statusText(metric.status)}</p>
                  </div>
                </div>
              ))}
            </div>
          </article>

          <div className="space-y-5">
            <article className="rounded-3xl border border-[#dbe7de] bg-[#dce7dc] p-6 shadow-sm">
              <h3 className="font-black text-[#173222]">Preços configurados nos planos</h3>
              <p className="mt-1 text-xs text-[#668071]">{report.precosConfigurados.source} · preço de tabela, não recebimento</p>
              {report.precosConfigurados.records === null ? (
                <p className="mt-4 text-sm text-[#668071]">Fonte indisponível ou leitura parcial.</p>
              ) : report.precosConfigurados.records.length === 0 ? (
                <p className="mt-4 text-sm text-[#668071]">Nenhum preço ativo encontrado.</p>
              ) : (
                <div className="mt-4 space-y-2">
                  {report.precosConfigurados.records.map((price) => (
                    <div key={price.codigo} className="flex items-center justify-between gap-3 text-sm">
                      <span className="font-semibold text-[#173222]">{price.codigo}</span>
                      <span className="text-right font-bold text-[#28553b]">{moneyText(price.precoMensal ?? price.precoAtual)}</span>
                    </div>
                  ))}
                </div>
              )}
            </article>

            <article className="rounded-3xl border border-[#dbe7de] bg-[#dce7dc] p-6 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-black text-[#173222]">Financeiro da conta Admin Master</h3>
                <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">
                  {statusText(report.financeiroAdmin.status)}
                </span>
              </div>
              {report.financeiroAdmin.status === "available" ? (
                <>
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <div>
                      <p className="text-xs text-[#668071]">Receita bruta registrada</p>
                      <p className="mt-1 text-sm font-black text-[#173222]">{moneyText(report.financeiroAdmin.receitaBruta)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-[#668071]">Despesas registradas</p>
                      <p className="mt-1 text-sm font-black text-[#173222]">{moneyText(report.financeiroAdmin.despesas)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-[#668071]">Resultado operacional</p>
                      <p className="mt-1 text-sm font-black text-[#173222]">{moneyText(report.financeiroAdmin.resultadoOperacional)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-[#668071]">Volume lançado (receitas + despesas)</p>
                      <p className="mt-1 text-sm font-black text-[#173222]">{moneyText(report.financeiroAdmin.volumeMovimentado)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-[#668071]">Movimentações</p>
                      <p className="mt-1 text-sm font-black text-[#173222]">{countText(report.financeiroAdmin.totalMovimentacoes)}</p>
                    </div>
                  </div>
                </>
              ) : report.financeiroAdmin.status === "empty" ? (
                <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
                  A view financeira foi consultada para a identidade Admin Master e não encontrou lançamentos. Isso não comprova faturamento, caixa ou resultado corporativo zero fora desta fonte.
                </p>
              ) : (
                <p className="mt-4 text-sm text-[#668071]">
                  Fonte indisponível ou parcial. Indicadores não foram substituídos por zero.
                </p>
              )}
              <p className="mt-3 text-xs leading-relaxed text-[#668071]">{report.financeiroAdmin.note}</p>
            </article>

            <article className="rounded-3xl border border-[#b9cdbb] bg-[#dce7dc] p-6 shadow-sm">
              <h3 className="font-black text-[#173222]">Atividade financeira agregada dos produtores</h3>
              <p className="mt-1 text-xs text-[#557564]">{report.financeiroTitulares.source} · nenhum valor ou lançamento individual é disponibilizado.</p>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <p className="text-xs text-[#668071]">Titulares</p>
                  <p className="mt-1 text-xl font-black text-[#173222]">{countText(report.financeiroTitulares.holders)}</p>
                </div>
                <div>
                  <p className="text-xs text-[#668071]">Entradas registradas</p>
                  <p className="mt-1 text-xl font-black text-[#173222]">{countText(report.financeiroTitulares.quantidadeReceitas)}</p>
                </div>
                <div>
                  <p className="text-xs text-[#668071]">Saídas registradas</p>
                  <p className="mt-1 text-xl font-black text-[#173222]">{countText(report.financeiroTitulares.quantidadeDespesas)}</p>
                </div>
                <div>
                  <p className="text-xs text-[#668071]">Total de registros</p>
                  <p className="mt-1 text-xl font-black text-[#173222]">{countText(report.financeiroTitulares.totalMovimentacoes)}</p>
                </div>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-[#557564]">A Diretoria acompanha atividade e volume de registros para avaliar a utilização do sistema. Valores, descrições, custos, preços de animais e extratos permanecem restritos à propriedade.</p>
            </article>

            <article className="rounded-3xl border border-[#dbe7de] bg-[#dce7dc] p-6 shadow-sm">
              <h3 className="font-black text-[#173222]">RTV</h3>
              <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                <p>Colaboradores ativos: <strong>{countText(report.rtv.colaboradoresAtivos.records)}</strong></p>
                <p>Carteira: <strong>{countText(report.rtv.carteira.records)}</strong></p>
                <p>Atribuições: <strong>{countText(report.rtv.atribuicoes.records)}</strong></p>
                <p>Comissões: <strong>{countText(report.rtv.comissoes.records)}</strong></p>
                <p>Indicações: <strong>{countText(report.rtv.indicacoes.records)}</strong></p>
                <p>Atividades: <strong>{countText(report.rtv.atividades.records)}</strong></p>
              </div>
            </article>
          </div>
        </div>

        <article id="sources-audit" className="scroll-mt-6 rounded-3xl border border-[#dbe7de] bg-[#dce7dc] p-6 shadow-sm">
          <h3 className="font-black text-[#173222]">Auditoria detalhada das fontes</h3>
          <p className="mt-2 text-sm text-[#668071]">
            Cada origem conserva o próprio estado: disponível, sem registros, parcial ou indisponível. A amostra não substitui o total informado pela fonte.
          </p>
          <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {auditEntries.map(([key, dataset]) => (
              <details key={key} className="rounded-2xl border border-[#dbe7de] bg-[#d2e0d3] p-4">
                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[#173222]">{auditLabels[key] ?? key}</span>
                  <span className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wide ${dataset.status === "available" ? "bg-emerald-100 text-emerald-800" : dataset.status === "empty" ? "bg-slate-100 text-slate-700" : dataset.status === "partial" ? "bg-amber-100 text-amber-800" : "bg-rose-100 text-rose-800"}`}>
                    {statusText(dataset.status)}
                  </span>
                </summary>
                <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                  <div><span className="text-[#668071]">Total</span><strong className="mt-1 block text-[#173222]">{countText(dataset.totalRecords)}</strong></div>
                  <div><span className="text-[#668071]">Lidos</span><strong className="mt-1 block text-[#173222]">{dataset.analyzedRecords.toLocaleString("pt-BR")}</strong></div>
                  <div><span className="text-[#668071]">Incluídos</span><strong className="mt-1 block text-[#173222]">{dataset.includedRecords.toLocaleString("pt-BR")}</strong></div>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-[#668071]">{dataset.note}</p>
                {dataset.issue ? <p className="mt-2 text-xs font-semibold text-rose-700">Código: {dataset.issue}</p> : null}
                {dataset.records.length > 0 ? (
                  <div className="mt-3 space-y-2 border-t border-[#e5eee7] pt-3">
                    {dataset.records.slice(0, 4).map((record, index) => (
                      <div key={`${key}-${index}`} className="rounded-xl bg-[#dce7dc] p-3">
                        <p className="mb-2 text-[10px] font-black uppercase tracking-wide text-[#668071]">Registro {index + 1}</p>
                        <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
                          {Object.entries(record).slice(0, 8).map(([field, value]) => (
                            <div key={field} className="min-w-0">
                              <dt className="truncate text-[10px] text-[#879a8d]">{field}</dt>
                              <dd className="break-words text-xs font-semibold text-[#173222]">{auditValue(value)}</dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    ))}
                    {dataset.includedRecords > 4 ? <p className="text-[10px] text-[#668071]">Exibidos 4 de {dataset.includedRecords} registros incluídos no snapshot.</p> : null}
                  </div>
                ) : null}
              </details>
            ))}
          </div>
        </article>

        <article className="rounded-3xl border border-[#dbe7de] bg-[#dce7dc] p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-black text-[#173222]">Versão da aplicação que atendeu esta consulta</h3>
            <span className="rounded-full bg-[#cfddcf] px-3 py-1 text-xs font-bold text-[#28553b]">
              {report.aplicacao.environment}
            </span>
          </div>
          <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <p><span className="text-[#668071]">Host:</span> <strong>{report.aplicacao.host ?? "Não informado"}</strong></p>
            <p><span className="text-[#668071]">Branch:</span> <strong>{report.aplicacao.branch ?? "Não informada"}</strong></p>
            <p><span className="text-[#668071]">Commit:</span> <strong>{report.aplicacao.commit?.slice(0, 7) ?? "Não informado"}</strong></p>
            <p><span className="text-[#668071]">Gateway NURA:</span> <strong>{report.aplicacao.nuraGatewayConfigured ? "Configuração presente" : "Configuração incompleta"}</strong></p>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-[#668071]">{report.aplicacao.note}</p>
        </article>

        <article className="rounded-3xl border border-amber-200 bg-amber-50 p-6">
          <h3 className="font-black text-amber-950">Limites atuais de telemetria</h3>
          <p className="mt-2 text-sm leading-relaxed text-amber-900">
            {report.telemetria.note} O painel acompanha as fontes e os registros consultados, mas não substitui monitoramento contínuo de erros, latência, navegação ou falhas de autenticação.
          </p>
        </article>
      </section>

      <section id="knowledge-runtime" className="scroll-mt-6 grid gap-5 lg:grid-cols-2">

        <article className="rounded-3xl border border-[#dbe7de] bg-[#dce7dc] p-7 shadow-sm">
          <h2 className="text-lg font-black text-[#173222]">
            Notion — Conhecimento institucional
          </h2>

          <p className="mt-3 text-sm leading-relaxed text-[#557564]">
            Biblioteca documental para políticas, procedimentos,
            critérios gerenciais e conhecimento institucional.
          </p>

          <p className="mt-4 text-xs font-semibold text-amber-700">
            Conector de leitura instalado no runtime dedicado. A conexão é confirmada por consulta e depende da credencial interna Notion e do compartilhamento destas páginas com a integração.
          </p>
        </article>

        <article className="rounded-3xl border border-[#dbe7de] bg-[#dce7dc] p-7 shadow-sm">
          <h2 className="text-lg font-black text-[#173222]">
            Runtime cognitivo
          </h2>

          <p className="mt-3 text-sm leading-relaxed text-[#557564]">
            Camada independente para interpretação, diagnóstico
            e elaboração de relatórios executivos.
          </p>

          <p className="mt-4 text-xs font-semibold text-amber-700">
            Serviço dedicado da NURA Diretoria no Render. A disponibilidade funcional é confirmada na execução de cada consulta.
          </p>
        </article>

      </section>

      <div id="nura-chat" className="scroll-mt-6"><NuraDirectorChat /></div>

      <section id="authority" className="scroll-mt-6 rounded-3xl border border-[#dbe7de] bg-[#dce7dc] p-8">

        <h2 className="text-xl font-black text-[#173222]">
          Protocolo de autoridade
        </h2>

        <div className="mt-5 grid gap-4 md:grid-cols-3">

          <div className="rounded-2xl bg-[#cfddcf] p-5">
            <strong className="text-[#173222]">NURA</strong>
            <p className="mt-2 text-sm text-[#557564]">
              Observa, analisa, diagnostica e recomenda.
            </p>
          </div>

          <div className="rounded-2xl bg-[#cfddcf] p-5">
            <strong className="text-[#173222]">CEO</strong>
            <p className="mt-2 text-sm text-[#557564]">
              Decide e autoriza as operações sujeitas à aprovação.
            </p>
          </div>

          <div className="rounded-2xl bg-[#cfddcf] p-5">
            <strong className="text-[#173222]">Servidor</strong>
            <p className="mt-2 text-sm text-[#557564]">
              Valida identidade, autorização e escopo antes de executar.
            </p>
          </div>

        </div>
      </section>

      <Link
        href="/dashboard/admin"
        className="inline-flex rounded-xl border border-[#dbe7de] px-5 py-3 text-sm font-bold text-[#173222] hover:bg-[#cfddcf]"
      >
        Voltar ao Admin Master
      </Link>

        </div>
      </div>
    </main>
  );
}