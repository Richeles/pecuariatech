"use client";

import { useCallback, useEffect, useState } from "react";
import type { ReceitaComercial } from "@/app/services/admin/nura/getReceitaComercial";
import dynamic from "next/dynamic";

const UploadPlanilha = dynamic(() => import("../../components/UploadPlanilha"));

type Scope = "all" | "admin_master" | "other_tenants" | "legacy";
type Status = "available" | "empty" | "partial" | "unavailable";

type Movement = {
  recordRef: string | null;
  holderRef: string | null;
  scope: "admin_master" | "other_tenants";
  date: string | null;
  type: string | null;
  value: number | null;
  category: string | null;
  description: string | null;
  origin: string;
  createdAt: string | null;
};

type SourceAudit = {
  source: string;
  status: Status;
  totalRecords: number | null;
  includedRecords: number;
  note: string;
};

type Report = {
  receitaComercial?: ReceitaComercial;
  cooperativeCheckout?: { totalCentavos: string | null; confirmedPackages: number | null };
  competencia?: { mes: string; receitas: number | null; despesas: number | null; resultado: number | null };
  authorized: true;
  generatedAt: string;
  scope: Scope;
  complete: boolean;
  period: { firstDate: string | null; lastDate: string | null };
  page: { current: number; pageSize: number; totalPages: number; totalRecords: number };
  officialLedger: {
    source: string;
    status: Status;
    totalRecords: number | null;
    pageRecords: number;
    complete: boolean;
    records: Movement[];
    note: string;
  };
  summary: {
    adminMaster: {
      records: number;
      receipts: number;
      expenses: number;
      result: number;
      receiptsCount: number;
      expensesCount: number;
    };
    otherTenants: {
      records: number;
      holders: number;
      receiptsCount: number;
      expensesCount: number;
    };
    combinedPlatform: { records: number };
  };
  legacy: {
    status: Status;
    totalRecords: number;
    records: unknown[];
    sources: SourceAudit[];
    note: string;
  };
  gateway: {
    status: Status;
    totalEvents: number | null;
    validatedEvents: number | null;
    unvalidatedEvents: number | null;
    records: unknown[];
    note: string;
  };
  notes: string[];
};

const money = (value: number | null | undefined) =>
  value === null || value === undefined
    ? "Não consolidado"
    : value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const moneyCentavos = (value: string | number | null | undefined) => {
  if (value == null || !/^\d+$/.test(String(value))) return "Não consolidado";
  const centavos = BigInt(value);
  return "R$ " + (centavos / 100n).toLocaleString("pt-BR") + "," + String(centavos % 100n).padStart(2, "0");
};

const dateText = (value: string | null | undefined) =>
  value
    ? new Date(value.slice(0, 10) + "T12:00:00").toLocaleDateString("pt-BR")
    : "Sem data";

const countText = (value: number | null | undefined) =>
  value === null || value === undefined ? "Indisponível" : value.toLocaleString("pt-BR");

const statusText: Record<Status, string> = {
  available: "Consulta concluída",
  empty: "Sem registros",
  partial: "Parcial",
  unavailable: "Indisponível",
};

const statusClass: Record<Status, string> = {
  available: "bg-emerald-100 text-emerald-900",
  empty: "bg-stone-100 text-stone-700",
  partial: "bg-amber-100 text-amber-900",
  unavailable: "bg-rose-100 text-rose-900",
};

const scopeLabel: Record<Scope, string> = {
  all: "Plataforma · resumo agregado",
  admin_master: "Movimentações próprias do Admin Master",
  other_tenants: "Atividade agregada dos produtores",
  legacy: "Contagem de fontes históricas não conciliadas",
};

export default function NuraFinancialLedger() {
  const [scope, setScope] = useState<Scope>("all");
  const [page, setPage] = useState(1);
  const [competencia, setCompetencia] = useState("");
  const [revisao, setRevisao] = useState(0);
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const query = new URLSearchParams({
        mode: "finance",
        page: String(page),
        pageSize: "50",
        scope,
      });
      if (competencia && (scope === "admin_master" || scope === "all")) query.set("competencia", competencia);
      const response = await fetch("/api/admin/nura?" + query.toString(), {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok) {
        throw new Error(payload?.error || "Não foi possível consultar o razão financeiro.");
      }
      setReport(payload as Report);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao consultar o razão financeiro.");
      setReport(null);
    } finally {
      setLoading(false);
    }
  }, [page, scope, competencia]);

  useEffect(() => {
    void load();
  }, [load, revisao]);

  const totalRecords =
    scope === "legacy"
      ? report?.legacy.totalRecords ?? 0
      : report?.page.totalRecords ?? 0;
  const totalPages = report?.page.totalPages ?? 1;
  const admin = report?.summary.adminMaster;
  const producers = report?.summary.otherTenants;
  const combinedEntries = (admin?.receiptsCount ?? 0) + (producers?.receiptsCount ?? 0);
  const combinedExits = (admin?.expensesCount ?? 0) + (producers?.expensesCount ?? 0);

  const showAdminRows = scope === "all" || scope === "admin_master";

  return (
    <section className="overflow-hidden rounded-3xl border border-[#b8cbb8] bg-[#dce7dc] shadow-sm">
      <header className="bg-gradient-to-r from-[#cdddcf] via-[#d9e5d9] to-[#c6d8c8] px-6 py-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.22em] text-[#466b4e]">
              Controladoria · atividade financeira
            </p>
            <h2 className="mt-2 text-2xl font-black text-[#173b27]">
              Movimentações e atividade da plataforma
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#405d48]">
              Os lançamentos detalhados são exclusivos do Admin Master. A atividade dos
              produtores é exibida somente por contagens agregadas, sem valores, descrições
              ou extratos individuais.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="rounded-xl border border-[#abc2ad] bg-[#dce7dc] px-4 py-2 text-xs font-bold text-[#214b2f] hover:bg-[#cfddcf] disabled:opacity-50"
          >
            {loading ? "Atualizando…" : "Atualizar leitura"}
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-[#486a50]">
          <span
            className={
              "rounded-full px-3 py-1 font-bold " +
              (report?.officialLedger.complete
                ? "bg-emerald-100 text-emerald-900"
                : "bg-amber-100 text-amber-900")
            }
          >
            {report?.officialLedger.complete
              ? "Razão próprio do Admin Master integralmente consultado"
              : "Consulta parcial ou em andamento"}
          </span>
          {report?.legacy.status === "partial" ? (
            <span className="rounded-full bg-amber-100 px-3 py-1 font-bold text-amber-900">
              Fontes históricas aguardam conciliação
            </span>
          ) : null}
          <span>
            {report?.period.firstDate && report?.period.lastDate
              ? "Período Admin Master: " +
                dateText(report.period.firstDate) +
                " a " +
                dateText(report.period.lastDate)
              : "Período próprio não consolidado"}
          </span>
          {report ? (
            <span>
              Leitura:{" "}
              {new Date(report.generatedAt).toLocaleString("pt-BR", {
                timeZone: "America/Cuiaba",
              })}
            </span>
          ) : null}
        </div>
      </header>

      <div className="space-y-3 border-b border-[#b8cbb8] p-5">
        <h3 className="font-bold text-[#173b27]">Importar financeiro do Admin Master</h3>
        <p className="text-sm text-[#405d48]">Use as datas originais das movimentações. Depois da importação, selecione a competência para revisar o mês.</p>
        <UploadPlanilha tipo="financeiro" formatosNura onSuccess={() => {
          setScope("admin_master");
          setPage(1);
          setRevisao(valor => valor + 1);
        }} />
      </div>

      {error ? (
        <div className="m-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900" role="alert">
          {error}
        </div>
      ) : null}

      {report ? (
        <div className="space-y-6 p-5 sm:p-6">
          <div className="grid gap-3 md:grid-cols-3">
            <SummaryCard
              title="Conta Admin Master"
              amount={report.summary.adminMaster.result}
              detail={
                report.summary.adminMaster.records +
                " movimentos próprios · " +
                money(report.summary.adminMaster.receipts) +
                " entradas · " +
                money(report.summary.adminMaster.expenses) +
                " saídas"
              }
            />

            <article className="rounded-2xl border border-[#b8cbb8] bg-[#d2e0d3] p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-[#526d56]">
                Atividade dos produtores
              </p>
              <p className="mt-2 text-2xl font-black text-[#173b27]">
                {countText(producers?.records)} registros
              </p>
              <p className="mt-1 text-xs text-[#526d56]">
                {countText(producers?.holders)} titulares · {countText(producers?.receiptsCount)} entradas ·{" "}
                {countText(producers?.expensesCount)} saídas
              </p>
              <p className="mt-1 text-[11px] font-semibold text-[#526d56]">
                Somente contagens. Nenhum valor ou detalhe individual.
              </p>
            </article>

            <article className="rounded-2xl border border-[#b8cbb8] bg-[#d2e0d3] p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-[#526d56]">
                Total de operações oficiais
              </p>
              <p className="mt-2 text-2xl font-black text-[#173b27]">
                {report.summary.combinedPlatform.records.toLocaleString("pt-BR")} registros
              </p>
              <p className="mt-1 text-xs text-[#526d56]">
                {combinedEntries.toLocaleString("pt-BR")} entradas · {combinedExits.toLocaleString("pt-BR")} saídas
              </p>
              <p className="mt-1 text-[11px] font-semibold text-[#526d56]">
                Quantidades agregadas; não representa faturamento ou caixa.
              </p>
            </article>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 className="text-lg font-black text-[#173b27]">{scopeLabel[scope]}</h3>
              <p className="mt-1 text-xs text-[#526d56]">
                {scope === "other_tenants"
                  ? "Apenas quantidade de titulares, entradas e saídas."
                  : scope === "legacy"
                    ? "Contagens por fonte; valores e descrições não são exibidos."
                    : scope === "all"
                      ? "Resumo combinado acima; a tabela abaixo contém somente lançamentos próprios do Admin Master."
                      : totalRecords.toLocaleString("pt-BR") + " registro(s) próprios na fonte filtrada."}
              </p>
            </div>
            {showAdminRows && (
              <label className="flex flex-col gap-1 text-xs font-bold text-[#405d48]">
                Mês de referência
                <input type="month" value={competencia}
                  className="rounded-xl border border-[#b8cbb8] bg-[#e6eee5] px-3 py-2 text-sm text-[#173b27]"
                  onChange={event => { setCompetencia(event.target.value); setPage(1); }} />
              </label>
            )}
            <label className="flex flex-col gap-1 text-xs font-bold text-[#405d48]">
              Escopo da consulta
              <select
                value={scope}
                onChange={(event) => {
                  setScope(event.target.value as Scope);
                  setPage(1);
                }}
                className="rounded-xl border border-[#b8cbb8] bg-[#e6eee5] px-3 py-2 text-sm text-[#173b27]"
              >
                <option value="all">Resumo da plataforma</option>
                <option value="admin_master">Movimentações do Admin Master</option>
                <option value="other_tenants">Atividade agregada dos produtores</option>
                <option value="legacy">Fontes históricas legadas</option>
              </select>
            </label>
          </div>

          {report.receitaComercial && showAdminRows && (
            <section className="space-y-3 rounded-2xl border border-[#b8cbb8] bg-[#e3ece2] p-5">
              <h4 className="font-black text-[#173b27]">Receita comercial · {report.competencia?.mes}</h4>
              <div className="grid gap-3 sm:grid-cols-2">
                <Metric label="Assinaturas validadas · bruto" value={moneyCentavos(report.receitaComercial.assinaturas?.centavos)} />
                <Metric label="Migrações validadas · diferença paga" value={moneyCentavos(report.receitaComercial.migracoes?.centavos)} />
                <Metric label="Convênios via checkout · bruto" value={moneyCentavos(report.cooperativeCheckout?.totalCentavos)} />
                <Metric label="Convênios · recebimentos diretos confirmados" value={moneyCentavos(report.receitaComercial.direto?.centavos)} />
                <Metric label="Gratuidades liberadas · sem cobrança" value={countText(report.receitaComercial.gratuidades)} />
                <Metric label="Aprovações pendentes de validação" value={countText(report.receitaComercial.emRevisao)} />
              </div>
              <p className="text-xs text-[#405d48]">
                Assinaturas e migrações usam a data do registro no gateway. Convênios usam a confirmação registrada no pacote.
                Os valores comerciais ficam separados do razão importado. O líquido do checkout aguarda dados de liquidação, taxas e estornos.
              </p>
            </section>
          )}

          {report.competencia && showAdminRows && (
            <div className="grid gap-3 sm:grid-cols-3">
              <Metric label="Receitas da competência" value={money(report.competencia.receitas)} />
              <Metric label="Despesas da competência" value={money(report.competencia.despesas)} />
              <Metric label="Resultado da competência" value={money(report.competencia.resultado)} />
            </div>
          )}

          {scope === "other_tenants" ? (
            <section className="rounded-2xl border border-[#b8cbb8] bg-[#e3ece2] p-5">
              <h4 className="font-black text-[#173b27]">Privacidade financeira dos produtores</h4>
              <p className="mt-2 text-sm leading-relaxed text-[#405d48]">
                A Diretoria acompanha somente a quantidade de registros financeiros e a
                quantidade de titulares. Valores, descrições, preços por animal, custos,
                nomes de propriedades e extratos individuais não são retornados pela API.
              </p>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <Metric label="Titulares" value={countText(producers?.holders)} />
                <Metric label="Entradas registradas" value={countText(producers?.receiptsCount)} />
                <Metric label="Saídas registradas" value={countText(producers?.expensesCount)} />
              </div>
            </section>
          ) : scope === "legacy" ? (
            <section className="rounded-2xl border border-amber-300 bg-[#e8e2c9] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-black text-amber-950">Fontes históricas legadas</h4>
                <StatusPill status={report.legacy.status} />
              </div>
              <p className="mt-2 text-sm leading-relaxed text-amber-950">{report.legacy.note}</p>
              <p className="mt-3 text-sm font-black text-amber-950">
                {report.legacy.totalRecords.toLocaleString("pt-BR")} registro(s) em fontes não conciliadas
              </p>
              <div className="mt-3 space-y-2">
                {report.legacy.sources.map((source) => (
                  <div
                    key={source.source}
                    className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-300 pt-2 text-[11px] text-amber-950"
                  >
                    <span>{source.source}</span>
                    <span>
                      {source.totalRecords ?? "n/d"} · {statusText[source.status]}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ) : showAdminRows ? (
            <div className="overflow-x-auto rounded-2xl border border-[#b8cbb8]">
              <table className="min-w-full border-collapse text-left text-xs">
                <thead className="bg-[#cbdccb] text-[#294a32]">
                  <tr>
                    <th className="px-3 py-3 font-black">Data</th>
                    <th className="px-3 py-3 font-black">Movimentação própria</th>
                    <th className="px-3 py-3 font-black">Conta</th>
                    <th className="px-3 py-3 font-black">Origem</th>
                    <th className="px-3 py-3 text-right font-black">Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {report.officialLedger.records.map((row, index) => (
                    <tr
                      key={row.recordRef ?? index}
                      className="border-t border-[#cbdccb] odd:bg-[#e4ece2] even:bg-[#d7e3d7]"
                    >
                      <td className="whitespace-nowrap px-3 py-3 text-[#405d48]">{dateText(row.date)}</td>
                      <td className="min-w-[220px] px-3 py-3">
                        <p className="font-bold text-[#173b27]">{row.description ?? "Sem descrição"}</p>
                        <p className="mt-1 text-[10px] text-[#617b66]">
                          {row.category ?? "Sem categoria"} · {row.type ?? "Tipo não classificado"}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-[#405d48]">Admin Master</td>
                      <td className="whitespace-nowrap px-3 py-3 text-[#405d48]">{row.origin}</td>
                      <td
                        className={
                          "whitespace-nowrap px-3 py-3 text-right font-black " +
                          (row.type === "receita" ? "text-emerald-800" : "text-[#8a4e38]")
                        }
                      >
                        {money(row.value)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {report.officialLedger.records.length === 0 ? (
                <p className="p-5 text-sm text-[#526d56]">
                  Nenhum lançamento próprio do Admin Master nesta fonte. Isso não equivale a receita
                  corporativa zero fora desta tabela.
                </p>
              ) : null}
            </div>
          ) : null}

          {scope === "admin_master" || scope === "all" ? (
            <p className="rounded-xl bg-[#d3e1d3] p-3 text-xs leading-relaxed text-[#405d48]">
              {report.officialLedger.note}
            </p>
          ) : null}

          {showAdminRows ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[#526d56]">
                Página {report.page.current} de {report.page.totalPages} · {totalRecords.toLocaleString("pt-BR")} registro(s)
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                  disabled={loading || page <= 1}
                  className="rounded-xl border border-[#b8cbb8] bg-[#e6eee5] px-4 py-2 text-xs font-bold text-[#31533a] disabled:opacity-40"
                >
                  Anterior
                </button>
                <button
                  type="button"
                  onClick={() => setPage((value) => Math.min(totalPages, value + 1))}
                  disabled={loading || page >= totalPages}
                  className="rounded-xl border border-[#b8cbb8] bg-[#e6eee5] px-4 py-2 text-xs font-bold text-[#31533a] disabled:opacity-40"
                >
                  Próxima
                </button>
              </div>
            </div>
          ) : null}

          <section className="rounded-2xl border border-[#b8cbb8] bg-[#e3ece2] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-black text-[#173b27]">Eventos de integração de pagamento</h3>
              <StatusPill status={report.gateway.status} />
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#405d48]">{report.gateway.note}</p>
            <p className="mt-3 text-sm font-black text-[#173b27]">
              {countText(report.gateway.totalEvents)} evento(s) · {countText(report.gateway.validatedEvents)} marcados como validados · {countText(report.gateway.unvalidatedEvents)} não validados
            </p>
            <p className="mt-1 text-[11px] text-[#526d56]">
              Eventos do gateway são evidências técnicas; não comprovam sozinhos uma venda liquidada.
            </p>
          </section>

          <div className="rounded-xl border border-[#b8cbb8] bg-[#d4e1d5] p-4">
            <h3 className="font-black text-[#173b27]">Regras de leitura executiva</h3>
            {report.notes.map((note, index) => (
              <p key={index} className="mt-2 text-xs leading-relaxed text-[#405d48]">
                • {note}
              </p>
            ))}
          </div>
        </div>
      ) : !loading && !error ? (
        <p className="p-6 text-sm text-[#526d56]">Aguardando consulta financeira.</p>
      ) : (
        <p className="p-6 text-sm text-[#526d56]">Consultando contagens e lançamentos próprios…</p>
      )}
    </section>
  );
}

function SummaryCard({
  title,
  amount,
  detail,
}: {
  title: string;
  amount: number;
  detail: string;
}) {
  return (
    <article className="rounded-2xl border border-[#b8cbb8] bg-[#d2e0d3] p-4">
      <p className="text-xs font-bold uppercase tracking-wide text-[#526d56]">{title}</p>
      <p className="mt-2 text-2xl font-black text-[#173b27]">{money(amount)}</p>
      <p className="mt-1 text-xs text-[#526d56]">{detail}</p>
    </article>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[#bfd0bf] bg-[#d5e2d5] p-3">
      <p className="text-xs text-[#526d56]">{label}</p>
      <p className="mt-1 text-xl font-black text-[#173b27]">{value}</p>
    </div>
  );
}

function StatusPill({ status }: { status: Status }) {
  return (
    <span className={"rounded-full px-3 py-1 text-[10px] font-black " + statusClass[status]}>
      {statusText[status]}
    </span>
  );
}
