import Link from "next/link";
import NuraDirectorChat from "./NuraDirectorChat";

import {
  getNuraDirectorOverview,
} from "@/app/services/admin/nura/getNuraDirectorOverview";

export const dynamic = "force-dynamic";

export default async function NuraDirectorPage() {
  const report = await getNuraDirectorOverview();

  if ("status" in report) {
    const authorizationFailure =
      report.status === 401 || report.status === 403;

    return (
      <main className="mx-auto max-w-4xl p-10">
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

  const sourceStatus = {
    available: "Consulta concluída",
    empty: "Fonte consultada — sem registros",
    partial: "Consulta parcial — não consolidada",
    unavailable: "Fonte indisponível",
  }[assinatura.status];

  return (
    <main className="mx-auto max-w-7xl space-y-8 px-6 py-10">

      <section className="overflow-hidden rounded-3xl border border-[#dbe7de] bg-white shadow-sm">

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
            <span className="rounded-full border border-white/20 bg-white/10 px-4 py-2">
              ADMIN MASTER
            </span>

            <span className="rounded-full border border-white/20 bg-white/10 px-4 py-2">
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

          <article className="rounded-3xl border border-[#dbe7de] bg-white p-7 shadow-sm">
            <p className="text-sm text-[#557564]">
              Registros na fonte
            </p>

            <p className="mt-3 text-3xl font-black text-[#173222]">
              {totalLabel}
            </p>
          </article>

          <article className="rounded-3xl border border-[#dbe7de] bg-white p-7 shadow-sm">
            <p className="text-sm text-[#557564]">
              Assinaturas ativas
            </p>

            <p className="mt-3 text-3xl font-black text-[#173222]">
              {activeLabel}
            </p>
          </article>

          <article className="rounded-3xl border border-[#dbe7de] bg-white p-7 shadow-sm">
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

        <div className="rounded-3xl border border-[#dbe7de] bg-white p-7 shadow-sm">

          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-black text-[#173222]">
              Estado da fonte
            </h3>

            <span className="rounded-full bg-[#f1f6f2] px-4 py-2 text-xs font-bold text-[#28553b]">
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
                  className="flex items-center justify-between rounded-xl bg-[#f1f6f2] px-4 py-3 text-sm"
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

      <section className="grid gap-5 lg:grid-cols-2">

        <article className="rounded-3xl border border-[#dbe7de] bg-white p-7 shadow-sm">
          <h2 className="text-lg font-black text-[#173222]">
            Notion — Conhecimento institucional
          </h2>

          <p className="mt-3 text-sm leading-relaxed text-[#557564]">
            Biblioteca documental para políticas, procedimentos,
            critérios gerenciais e conhecimento institucional.
          </p>

          <p className="mt-4 text-xs font-semibold text-amber-700">
            Conexão no runtime do aplicativo ainda pendente.
          </p>
        </article>

        <article className="rounded-3xl border border-[#dbe7de] bg-white p-7 shadow-sm">
          <h2 className="text-lg font-black text-[#173222]">
            Runtime cognitivo
          </h2>

          <p className="mt-3 text-sm leading-relaxed text-[#557564]">
            Camada independente para interpretação, diagnóstico
            e elaboração de relatórios executivos.
          </p>

          <p className="mt-4 text-xs font-semibold text-amber-700">
            Gateway executivo integrado ao runtime existente. Consultas em modo consultivo e somente leitura, com autorização do Admin Master.
          </p>
        </article>

      </section>

      <NuraDirectorChat />

      <section className="rounded-3xl border border-[#dbe7de] bg-white p-8">

        <h2 className="text-xl font-black text-[#173222]">
          Protocolo de autoridade
        </h2>

        <div className="mt-5 grid gap-4 md:grid-cols-3">

          <div className="rounded-2xl bg-[#f1f6f2] p-5">
            <strong className="text-[#173222]">NURA</strong>
            <p className="mt-2 text-sm text-[#557564]">
              Observa, analisa, diagnostica e recomenda.
            </p>
          </div>

          <div className="rounded-2xl bg-[#f1f6f2] p-5">
            <strong className="text-[#173222]">CEO</strong>
            <p className="mt-2 text-sm text-[#557564]">
              Decide e autoriza as operações sujeitas à aprovação.
            </p>
          </div>

          <div className="rounded-2xl bg-[#f1f6f2] p-5">
            <strong className="text-[#173222]">Servidor</strong>
            <p className="mt-2 text-sm text-[#557564]">
              Valida identidade, autorização e escopo antes de executar.
            </p>
          </div>

        </div>
      </section>

      <Link
        href="/dashboard/admin"
        className="inline-flex rounded-xl border border-[#dbe7de] px-5 py-3 text-sm font-bold text-[#173222] hover:bg-[#f1f6f2]"
      >
        Voltar ao Admin Master
      </Link>

    </main>
  );
}