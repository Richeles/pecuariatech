import Link from "next/link";
import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";
import RtvAdminClient from "@/app/dashboard/admin/rtv/RtvAdminClient";

export const dynamic = "force-dynamic";

export default async function AdminRtvPage({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  const safeLang = lang === "es" ? "es" : "pt";
  const authorization = await requireAdminMaster();

  if (!authorization.authorized) {
    return (
      <main className="mx-auto max-w-4xl p-8">
        <section className="rounded-3xl border border-red-200 bg-red-50 p-8">
          <h1 className="text-2xl font-black text-red-800">Acesso restrito</h1>
          <p className="mt-3 text-sm text-red-700">
            Esta área exige credenciais administrativas válidas.
          </p>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#e3ece4] px-3 py-4 sm:px-5 lg:px-8">
      <div className="mx-auto grid max-w-[1720px] grid-cols-1 items-start gap-5 xl:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="hidden xl:sticky xl:top-5 xl:block">
          <div className="overflow-hidden rounded-[28px] border border-[#284b39] bg-[#102c20] p-5 text-white shadow-2xl">
            <p className="text-[9px] font-black uppercase tracking-[0.24em] text-[#a8e7bd]">
              PecuariaTech · Commercial Office
            </p>
            <div className="mt-5 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-emerald-200/30 bg-emerald-300/10 text-lg font-black text-white">
                RTV
              </div>
              <div>
                <h2 className="text-xl font-black tracking-tight text-white">Equipe RTV</h2>
                <p className="text-[11px] text-[#d8eee0]">Gestão comercial</p>
              </div>
            </div>

            <div className="mt-5 rounded-2xl border border-white/15 bg-white/8 p-3">
              <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-[#c5e7ce]">
                Contexto atual
              </p>
              <p className="mt-1 text-sm font-bold text-white">Admin Master</p>
              <p className="mt-1 text-[10px] leading-relaxed text-[#d8eee0]">
                Gestão de equipe, carteira e comissões.
              </p>
            </div>

            <nav aria-label="Navegação da Equipe RTV" className="mt-6 space-y-1">
              <a href="#rtv-overview" className="block rounded-xl bg-emerald-300/15 px-3 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-300/20">
                Visão geral
              </a>
              <a href="#rtv-invites" className="block rounded-xl px-3 py-2.5 text-sm font-medium text-[#e0f0e5] transition hover:bg-white/10 hover:text-white">
                Cadastro e convites
              </a>
              <a href="#rtv-team" className="block rounded-xl px-3 py-2.5 text-sm font-medium text-[#e0f0e5] transition hover:bg-white/10 hover:text-white">
                Colaboradores
              </a>
              <a href="#rtv-portfolio" className="block rounded-xl px-3 py-2.5 text-sm font-medium text-[#e0f0e5] transition hover:bg-white/10 hover:text-white">
                Atribuições comerciais
              </a>
              <a href="#rtv-history" className="block rounded-xl px-3 py-2.5 text-sm font-medium text-[#e0f0e5] transition hover:bg-white/10 hover:text-white">
                Histórico de carteira
              </a>
              <a href="#rtv-commissions" className="block rounded-xl px-3 py-2.5 text-sm font-medium text-[#e0f0e5] transition hover:bg-white/10 hover:text-white">
                Comissões
              </a>
              <a href="#rtv-sales" className="block rounded-xl px-3 py-2.5 text-sm font-medium text-[#e0f0e5] transition hover:bg-white/10 hover:text-white">
                Vendas atribuídas
              </a>
            </nav>

            <div className="mt-6 border-t border-white/15 pt-5">
              <Link
                href={`/${safeLang}/dashboard/admin`}
                className="flex min-h-11 items-center justify-center rounded-xl border border-white/20 px-3 py-2.5 text-center text-xs font-black text-white transition hover:bg-white/10"
              >
                ← Voltar ao Painel Master
              </Link>
            </div>

            <p className="mt-5 text-[10px] leading-relaxed text-[#cfe5d5]">
              A gestão RTV mantém os fluxos oficiais de convite, carteira, assinatura e comissão.
            </p>
          </div>
        </aside>

        <div className="min-w-0 space-y-5">
          <nav aria-label="Atalhos da Equipe RTV" className="flex gap-2 overflow-x-auto rounded-2xl border border-[#c4d7c8] bg-[#edf4ee] p-2 shadow-sm xl:hidden">
            <a href="#rtv-overview" className="shrink-0 rounded-xl bg-[#153b2a] px-3 py-2 text-xs font-bold text-white">
              Visão geral
            </a>
            <a href="#rtv-invites" className="shrink-0 rounded-xl px-3 py-2 text-xs font-bold text-[#244b34] hover:bg-[#d5e2d5]">
              Cadastro
            </a>
            <a href="#rtv-team" className="shrink-0 rounded-xl px-3 py-2 text-xs font-bold text-[#244b34] hover:bg-[#d5e2d5]">
              Equipe
            </a>
            <a href="#rtv-portfolio" className="shrink-0 rounded-xl px-3 py-2 text-xs font-bold text-[#244b34] hover:bg-[#d5e2d5]">
              Carteira
            </a>
            <a href="#rtv-commissions" className="shrink-0 rounded-xl px-3 py-2 text-xs font-bold text-[#244b34] hover:bg-[#d5e2d5]">
              Comissões
            </a>
            <a href="#rtv-sales" className="shrink-0 rounded-xl px-3 py-2 text-xs font-bold text-[#244b34] hover:bg-[#d5e2d5]">
              Vendas
            </a>
          </nav>

          <section className="overflow-hidden rounded-[28px] border border-[#527b60] shadow-[0_18px_55px_-35px_rgba(16,44,32,0.65)]">
            <div className="relative overflow-hidden bg-[radial-gradient(circle_at_85%_15%,rgba(73,145,101,0.45),transparent_34%),linear-gradient(120deg,#102b20_0%,#18452f_55%,#24583d_100%)] px-6 py-8 text-white sm:px-9 sm:py-9">
              <p className="text-xs font-black uppercase tracking-[0.2em] text-[#d6f0dc]">
                Admin Master · Equação Z + Ω
              </p>
              <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h1 className="text-3xl font-black tracking-tight text-white sm:text-4xl">
                    Equipe Comercial RTV
                  </h1>
                  <p className="mt-3 max-w-3xl text-sm font-medium leading-relaxed text-[#e8f4eb]">
                    Gestão de colaboradores, carteiras de produtores, atribuições comerciais e comissões vinculadas às assinaturas oficiais.
                  </p>
                </div>
                <Link
                  href={`/${safeLang}/dashboard/admin`}
                  className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-xl border border-white/30 bg-white/10 px-4 py-2 text-xs font-black text-white transition hover:bg-white/20 xl:hidden"
                >
                  ← Painel Master
                </Link>
              </div>
              <div className="mt-6 flex flex-wrap gap-2 text-[10px] font-black tracking-[0.12em]">
                <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-white">ADMIN MASTER</span>
                <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-white">GESTÃO COMERCIAL</span>
              </div>
            </div>
          </section>

          <section className="rounded-[28px] border border-[#c5d8c9] bg-[#eaf2eb] p-4 shadow-sm sm:p-6">
            <RtvAdminClient lang={safeLang} />
          </section>
        </div>
      </div>
    </main>
  );
}
