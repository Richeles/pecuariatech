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
      <main className="min-h-screen bg-[#e9f2e2] px-4 py-8 sm:px-6">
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
    <main className="min-h-screen bg-[#e9f2e2] px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-7xl space-y-8">

      <section className="overflow-hidden rounded-3xl border border-[#dbe7de] bg-[#f7faf2] shadow-sm">

        <div className="bg-gradient-to-r from-[#173222] via-[#204631] to-[#28553b] px-8 py-10 text-white">

          <div className="text-xs font-black uppercase tracking-[0.2em] text-green-100">
            NURA • Diretoria Executiva
          </div>

          <h1 className="mt-5 text-4xl font-black tracking-tight">
            Inteligência Empresarial 360°
          </h1>

          <p className="mt-4 max-w-3xl text-sm leading-relaxed text-green-100">
            Assessoria executiva do Admin Master para análise empresarial,
            controladoria, finanças e gestão agropecuária.
          </p>

          <div className="mt-7 flex flex-wrap gap-3 text-xs font-bold">
            <span className="rounded-full border border-white/20 bg-[#f7faf2]/10 px-4 py-2">
              ADMIN MASTER
            </span>

            <span className="rounded-full border border-white/20 bg-[#f7faf2]/10 px-4 py-2">
              SOMENTE LEITURA
            </span>
          </div>

        </div>
      </section>

      <section className="space-y-5">

        <div>
          <h2 className="text-xl font-black text-[#173222]">
            Governança SaaS — Assinaturas
          </h2>

          <p className="mt-2 text-sm text-[#557564]">
            Consulta direta e restrita à fonte administrativa validada.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-3">

          <article className="rounded-3xl border border-[#dbe7de] bg-[#f7faf2] p-7 shadow-sm">
            <p className="text-sm text-[#557564]">
              Registros na fonte
            </p>

            <p className="mt-3 text-3xl font-black text-[#173222]">
              {totalLabel}
            </p>
          </article>

          <article className="rounded-3xl border border-[#dbe7de] bg-[#f7faf2] p-7 shadow-sm">
            <p className="text-sm text-[#557564]">
              Assinaturas ativas
            </p>

            <p className="mt-3 text-3xl font-black text-[#173222]">
              {activeLabel}
            </p>
          </article>

          <article className="rounded-3xl border border-[#dbe7de] bg-[#f7faf2] p-7 shadow-sm">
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

        <div className="rounded-3xl border border-[#dbe7de] bg-[#f7faf2] p-7 shadow-sm">

          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-black text-[#173222]">
              Estado da fonte
            </h3>

            <span className="rounded-full bg-[#e8f1e2] px-4 py-2 text-xs font-bold text-[#28553b]">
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

          {planEntries.length > 0 && (
            <div className="mt-6 space-y-3">
              <h4 className="text-sm font-black text-[#173222]">
                Distribuição por plano
              </h4>

              {planEntries.map(([plan, total]) => (
                <div
                  key={plan}
                  className="flex items-center justify-between rounded-xl bg-[#e8f1e2] px-4 py-3 text-sm"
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

      <section className="space-y-5">
        <NuraLiveMonitor />
        <NuraFinancialLedger />

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-black text-[#173222]">Monitoramento operacional 360°</h2>
            <p className="mt-2 text-sm text-[#557564]">
              Snapshot somente leitura das fontes existentes. Gerado em {new Date(report.generatedAt).toLocaleString("pt-BR", { timeZone: "America/Cuiaba" })}.
            </p>
          </div>
          <a
            href="/dashboard/admin/nura"
            className="rounded-xl border border-[#dbe7de] px-4 py-2 text-xs font-bold text-[#28553b] hover:bg-[#e8f1e2]"
          >
            Atualizar leitura
          </a>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
          <article className="rounded-2xl border border-[#dbe7de] bg-[#f7faf2] p-5">
            <p className="text-xs font-bold uppercase tracking-wide text-[#668071]">Perfis registrados</p>
            <p className="mt-2 text-2xl font-black text-[#173222]">{countText(report.perfis.records)}</p>
            <p className="mt-1 text-xs text-[#668071]">{statusText(report.perfis.status)} · {report.perfis.source}</p>
          </article>
          <article className="rounded-2xl border border-[#dbe7de] bg-[#f7faf2] p-5">
            <p className="text-xs font-bold uppercase tracking-wide text-[#668071]">Eventos do gateway</p>
            <p className="mt-2 text-2xl font-black text-[#173222]">{countText(report.pagamentosGateway.totalEvents)}</p>
            <p className="mt-1 text-xs text-[#668071]">
              Validados: {countText(report.pagamentosGateway.validatedEvents)}
            </p>
          </article>
          <article className="rounded-2xl border border-[#dbe7de] bg-[#f7faf2] p-5">
            <p className="text-xs font-bold uppercase tracking-wide text-[#668071]">Fontes de módulos disponíveis</p>
            <p className="mt-2 text-2xl font-black text-[#173222]">
              {moduleEntries.filter(([, metric]) => metric.status === "available" || metric.status === "empty").length}/{moduleEntries.length}
            </p>
            <p className="mt-1 text-xs text-[#668071]">Fontes consultadas sem erro de leitura</p>
          </article>
          <article className="rounded-2xl border border-[#dbe7de] bg-[#f7faf2] p-5">
            <p className="text-xs font-bold uppercase tracking-wide text-[#668071]">Contas com rebanho</p>
            <p className="mt-2 text-2xl font-black text-[#173222]">{countText(report.produtores.accountsWithHerd)}</p>
            <p className="mt-1 text-xs text-[#668071]">{countText(report.produtores.animals)} animais · {statusText(report.produtores.status)}</p>
            {report.produtores.unresolvedOwners !== null && report.produtores.unresolvedOwners > 0 ? (
              <p className="mt-1 text-xs font-semibold text-amber-700">{report.produtores.unresolvedOwners} titular(es) sem perfil reconciliado</p>
            ) : null}
          </article>
          <article className="rounded-2xl border border-[#dbe7de] bg-[#f7faf2] p-5">
            <p className="text-xs font-bold uppercase tracking-wide text-[#668071]">Checkouts abandonados</p>
            <p className="mt-2 text-2xl font-black text-[#173222]">{countText(report.leadsCheckout.total)}</p>
            <p className="mt-1 text-xs text-[#668071]">
              Recuperados: {countText(report.leadsCheckout.recovered)} · Pendentes: {countText(report.leadsCheckout.pending)}
            </p>
            <p className="mt-1 text-xs text-[#668071]">{statusText(report.leadsCheckout.status)} · não equivale a todos os leads de marketing</p>
          </article>
          <article className="rounded-2xl border border-[#dbe7de] bg-[#f7faf2] p-5">
            <p className="text-xs font-bold uppercase tracking-wide text-[#668071]">Financeiro dos titulares</p>
            <p className="mt-2 text-2xl font-black text-[#173222]">{countText(report.financeiroTitulares.holders)}</p>
            <p className="mt-1 text-xs text-[#668071]">Propriedades/titulares · não é receita da PecuariaTech</p>
          </article>
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <article className="rounded-3xl border border-[#dbe7de] bg-[#f7faf2] p-6 shadow-sm">
            <h3 className="font-black text-[#173222]">Estado das fontes operacionais</h3>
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
            <article className="rounded-3xl border border-[#dbe7de] bg-[#f7faf2] p-6 shadow-sm">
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

            <article className="rounded-3xl border border-[#dbe7de] bg-[#f7faf2] p-6 shadow-sm">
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

            <article className="rounded-3xl border border-[#dbe7de] bg-[#f7faf2] p-6 shadow-sm">
              <h3 className="font-black text-[#173222]">Finanças agregadas dos titulares</h3>
              <p className="mt-1 text-xs text-[#668071]">{report.financeiroTitulares.source}</p>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xs text-[#668071]">Receitas declaradas</p>
                  <p className="mt-1 text-sm font-black text-[#173222]">{moneyText(report.financeiroTitulares.totalReceitas)}</p>
                </div>
                <div>
                  <p className="text-xs text-[#668071]">Despesas declaradas</p>
                  <p className="mt-1 text-sm font-black text-[#173222]">{moneyText(report.financeiroTitulares.totalDespesas)}</p>
                </div>
                <div>
                  <p className="text-xs text-[#668071]">Resultado informado</p>
                  <p className="mt-1 text-sm font-black text-[#173222]">{moneyText(report.financeiroTitulares.resultado)}</p>
                </div>
                <div>
                  <p className="text-xs text-[#668071]">Leitura</p>
                  <p className="mt-1 text-sm font-black text-[#173222]">{statusText(report.financeiroTitulares.status)}</p>
                </div>
                <div>
                  <p className="text-xs text-[#668071]">Volume movimentado (entradas + saídas)</p>
                  <p className="mt-1 text-sm font-black text-[#173222]">{moneyText(report.financeiroTitulares.volumeMovimentado)}</p>
                </div>
                <div>
                  <p className="text-xs text-[#668071]">Lançamentos analisados</p>
                  <p className="mt-1 text-sm font-black text-[#173222]">{countText(report.financeiroTitulares.totalMovimentacoes)}</p>
                </div>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-[#668071]">{report.financeiroTitulares.note} Receita e despesas são registros agregados dos titulares; não representam receita da PecuariaTech. O resultado não equivale a lucro líquido contábil.</p>
            </article>

            <article className="rounded-3xl border border-[#dbe7de] bg-[#f7faf2] p-6 shadow-sm">
              <h3 className="font-black text-[#173222]">RTV</h3>
              <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                <p>Colaboradores ativos: <strong>{countText(report.rtv.colaboradoresAtivos.records)}</strong></p>
                <p>Carteira: <strong>{countText(report.rtv.carteira.records)}</strong></p>
                <p>Atribuições: <strong>{countText(report.rtv.atribuicoes.records)}</strong></p>
                <p>Comissões: <strong>{countText(report.rtv.comissoes.records)}</strong></p>
              </div>
            </article>
          </div>
        </div>

        <article className="rounded-3xl border border-[#dbe7de] bg-[#f7faf2] p-6 shadow-sm">
          <h3 className="font-black text-[#173222]">Auditoria detalhada das fontes</h3>
          <p className="mt-2 text-sm text-[#668071]">
            Cada origem conserva o próprio estado: disponível, sem registros, parcial ou indisponível. A amostra não substitui o total informado pela fonte.
          </p>
          <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {auditEntries.map(([key, dataset]) => (
              <details key={key} className="rounded-2xl border border-[#dbe7de] bg-[#f0f6e9] p-4">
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
                      <div key={`${key}-${index}`} className="rounded-xl bg-[#f7faf2] p-3">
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

        <article className="rounded-3xl border border-[#dbe7de] bg-[#f7faf2] p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-black text-[#173222]">Versão da aplicação que atendeu esta consulta</h3>
            <span className="rounded-full bg-[#e8f1e2] px-3 py-1 text-xs font-bold text-[#28553b]">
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

      <section className="grid gap-5 lg:grid-cols-2">

        <article className="rounded-3xl border border-[#dbe7de] bg-[#f7faf2] p-7 shadow-sm">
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

        <article className="rounded-3xl border border-[#dbe7de] bg-[#f7faf2] p-7 shadow-sm">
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

      <NuraDirectorChat />

      <section className="rounded-3xl border border-[#dbe7de] bg-[#f7faf2] p-8">

        <h2 className="text-xl font-black text-[#173222]">
          Protocolo de autoridade
        </h2>

        <div className="mt-5 grid gap-4 md:grid-cols-3">

          <div className="rounded-2xl bg-[#e8f1e2] p-5">
            <strong className="text-[#173222]">NURA</strong>
            <p className="mt-2 text-sm text-[#557564]">
              Observa, analisa, diagnostica e recomenda.
            </p>
          </div>

          <div className="rounded-2xl bg-[#e8f1e2] p-5">
            <strong className="text-[#173222]">CEO</strong>
            <p className="mt-2 text-sm text-[#557564]">
              Decide e autoriza as operações sujeitas à aprovação.
            </p>
          </div>

          <div className="rounded-2xl bg-[#e8f1e2] p-5">
            <strong className="text-[#173222]">Servidor</strong>
            <p className="mt-2 text-sm text-[#557564]">
              Valida identidade, autorização e escopo antes de executar.
            </p>
          </div>

        </div>
      </section>

      <Link
        href="/dashboard/admin"
        className="inline-flex rounded-xl border border-[#dbe7de] px-5 py-3 text-sm font-bold text-[#173222] hover:bg-[#e8f1e2]"
      >
        Voltar ao Admin Master
      </Link>

      </div>
    </main>
  );
}