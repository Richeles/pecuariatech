import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServer } from "@/app/lib/supabase-server";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";
import NuraRebanhoDashboardClient from "@/app/dashboard/rebanho/components/cognitivo/NuraRebanhoDashboardClient";

export const dynamic = "force-dynamic";

export default async function NuraRebanhoPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const query = await searchParams;
  const lang = query.lang === "es" ? "es" : "pt";
  const returnTo = `/dashboard/rebanho/nura?lang=${lang}`;

  const supabase = await createSupabaseServer();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect(`/${lang}/login?next=${encodeURIComponent(returnTo)}`);
  }

  const requestHeaders = await headers();
  const host =
    requestHeaders.get("x-forwarded-host") ??
    requestHeaders.get("host");

  if (!host) {
    throw new Error("Não foi possível validar a origem do painel NURA Rebanho.");
  }

  const protocol =
    requestHeaders.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";

  const request = new Request(`${protocol}://${host}${returnTo}`, {
    headers: {
      cookie: requestHeaders.get("cookie") ?? "",
    },
  });

  const gate = await requireBenefitSSR("rebanho", request);

  if (!gate.allowed && gate.httpStatus === 401) {
    redirect(`/${lang}/login?next=${encodeURIComponent(returnTo)}`);
  }

  if (!gate.allowed && gate.httpStatus === 403) {
    return (
      <main className="min-h-screen bg-[#e3ece4] px-4 py-8">
        <section className="mx-auto max-w-3xl rounded-[28px] border border-[#c5d8c9] bg-[#eaf2eb] p-7 shadow-sm">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-[#477b58]">
            NURA · Rebanho
          </p>
          <h1 className="mt-3 text-2xl font-black text-[#173b27]">
            Benefício Rebanho não identificado no plano
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#405c48]">
            O painel utiliza o mesmo benefício Rebanho já aplicado às APIs
            operacionais. Verifique a assinatura da fazenda; não existe uma
            autenticação adicional para a NURA.
          </p>
          <Link
            href={`/${lang}/dashboard/rebanho`}
            className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-[#153b2a] px-5 py-3 text-sm font-bold text-white hover:bg-[#24583d]"
          >
            Voltar ao Rebanho
          </Link>
        </section>
      </main>
    );
  }

  if (!gate.allowed) {
    throw new Error("Não foi possível validar o benefício Rebanho.");
  }

  return (
    <main className="min-h-screen bg-[#e3ece4] px-3 py-4 sm:px-5 lg:px-8">
      <div className="mx-auto grid max-w-[1720px] grid-cols-1 items-start gap-5 xl:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="hidden xl:sticky xl:top-5 xl:block">
          <div className="overflow-hidden rounded-[28px] border border-[#284b39] bg-[#102c20] p-5 text-white shadow-2xl">
            <p className="text-[9px] font-black uppercase tracking-[0.24em] text-[#a8e7bd]">
              PecuariaTech · Preventive Office
            </p>
            <div className="mt-5 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-emerald-200/30 bg-emerald-300/10 text-lg font-black text-white">
                N
              </div>
              <div>
                <h2 className="text-xl font-black tracking-tight text-white">NURA</h2>
                <p className="text-[11px] text-[#d8eee0]">Rebanho · Preventiva 360°</p>
              </div>
            </div>

            <div className="mt-5 rounded-2xl border border-white/15 bg-white/8 p-3">
              <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-[#c5e7ce]">
                Contexto atual
              </p>
              <p className="mt-1 text-sm font-bold text-white">Fazenda autenticada</p>
              <p className="mt-1 text-[10px] leading-relaxed text-[#d8eee0]">
                Dados individuais, fontes sanitárias e clima da propriedade.
              </p>
            </div>

            <nav aria-label="Navegação NURA Rebanho" className="mt-6 space-y-1">
              <a href="#nura-rebanho-overview" className="block rounded-xl bg-emerald-300/15 px-3 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-300/20">
                Visão preventiva
              </a>
              <a href="#nura-rebanho-vaccination" className="block rounded-xl px-3 py-2.5 text-sm font-medium text-[#e0f0e5] transition hover:bg-white/10 hover:text-white">
                Vacinação
              </a>
              <a href="#nura-rebanho-health" className="block rounded-xl px-3 py-2.5 text-sm font-medium text-[#e0f0e5] transition hover:bg-white/10 hover:text-white">
                Sanidade
              </a>
              <a href="#nura-rebanho-climate" className="block rounded-xl px-3 py-2.5 text-sm font-medium text-[#e0f0e5] transition hover:bg-white/10 hover:text-white">
                Clima e conforto
              </a>
              <a href="#nura-rebanho-management" className="block rounded-xl px-3 py-2.5 text-sm font-medium text-[#e0f0e5] transition hover:bg-white/10 hover:text-white">
                Manejo e lotação
              </a>
              <a href="#nura-rebanho-gmd" className="block rounded-xl px-3 py-2.5 text-sm font-medium text-[#e0f0e5] transition hover:bg-white/10 hover:text-white">
                GMD e engorda
              </a>
              <a href="#nura-rebanho-data" className="block rounded-xl px-3 py-2.5 text-sm font-medium text-[#e0f0e5] transition hover:bg-white/10 hover:text-white">
                Dados pendentes
              </a>
            </nav>

            <div className="mt-6 border-t border-white/15 pt-5">
              <Link
                href={`/${lang}/dashboard/rebanho`}
                className="flex min-h-11 items-center justify-center rounded-xl border border-white/20 px-3 py-2.5 text-center text-xs font-black text-white transition hover:bg-white/10"
              >
                ← Voltar ao Rebanho
              </Link>
            </div>

            <p className="mt-5 text-[10px] leading-relaxed text-[#cfe5d5]">
              A NURA apresenta evidências e alertas preventivos; diagnósticos e
              prescrições permanecem sob responsabilidade profissional.
            </p>
          </div>
        </aside>

        <div className="min-w-0 space-y-5">
          <nav aria-label="Atalhos NURA Rebanho" className="flex gap-2 overflow-x-auto rounded-2xl border border-[#c4d7c8] bg-[#edf4ee] p-2 shadow-sm xl:hidden">
            <a href="#nura-rebanho-overview" className="shrink-0 rounded-xl bg-[#153b2a] px-3 py-2 text-xs font-bold text-white">Visão geral</a>
            <a href="#nura-rebanho-vaccination" className="shrink-0 rounded-xl px-3 py-2 text-xs font-bold text-[#244b34] hover:bg-[#d5e2d5]">Vacinação</a>
            <a href="#nura-rebanho-health" className="shrink-0 rounded-xl px-3 py-2 text-xs font-bold text-[#244b34] hover:bg-[#d5e2d5]">Sanidade</a>
            <a href="#nura-rebanho-climate" className="shrink-0 rounded-xl px-3 py-2 text-xs font-bold text-[#244b34] hover:bg-[#d5e2d5]">Clima</a>
            <a href="#nura-rebanho-management" className="shrink-0 rounded-xl px-3 py-2 text-xs font-bold text-[#244b34] hover:bg-[#d5e2d5]">Manejo</a>
            <a href="#nura-rebanho-data" className="shrink-0 rounded-xl px-3 py-2 text-xs font-bold text-[#244b34] hover:bg-[#d5e2d5]">Pendências</a>
          </nav>

          <NuraRebanhoDashboardClient />
        </div>
      </div>
    </main>
  );
}
