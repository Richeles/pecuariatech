import { redirect, notFound } from "next/navigation";
import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";
import { biblioteca, vitrine } from "@/app/dashboard/educadora/acoes";
import { Biblioteca, PainelCampanha } from "@/app/dashboard/educadora/Painel";

export const dynamic = "force-dynamic";

export default async function Audiovisual({ params, searchParams }: {
  params: Promise<{lang:string}>;
  searchParams: Promise<{perfil?: string|string[]}>;
}) {
  const lang = (await params).lang === "es" ? "es" : "pt";
  const { perfil: pedido } = await searchParams;
  const admin = await requireAdminMaster();
  if (!admin.authorized && admin.status === 401) redirect(`/${lang}/login`);
  if (!admin.authorized && admin.status === 500) throw Error("Falha ao verificar o perfil.");
  if (process.env.NEXT_PUBLIC_NURA_EDUCADORA !== "1" &&
      !(admin.authorized && process.env.VERCEL_ENV === "preview")) notFound();

  // A origem organiza a navegação. A biblioteca revalida a permissão no servidor.
  const perfil = admin.authorized ? "master" : pedido === "rtv" || pedido === "cooperativa" ? pedido : "plano";
  const aulas = await biblioteca(perfil, perfil === "master" ? 0 : undefined);
  const oferta = perfil === "plano" && aulas.length ? await vitrine(perfil) : [];
  const itens = [...aulas, ...oferta.filter(x => !aulas.some(a => a.id === x.id))];
  const voltar = {master:"dashboard/admin",rtv:"dashboard/rtv",cooperativa:"cooperativa",plano:"dashboard"}[perfil];

  return <main lang="pt-BR" className="min-h-screen bg-[#09251d] text-white">
    <div className="mx-auto max-w-[1440px] p-4 sm:px-8">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-emerald-800 pb-4">
        <div><p className="text-xs font-bold uppercase tracking-widest text-emerald-300">PecuariaTech · Guia de uso</p>
          <h1 className="text-2xl font-black sm:text-3xl">NURA Audiovisual</h1>
          <p className="mt-1 text-sm text-emerald-100">Pause a aula e pratique na aba do painel. Volte a esta aba para continuar.</p></div>
        <a className="rounded-lg border border-emerald-700 px-4 py-2 text-sm font-semibold hover:bg-emerald-900" href={`/${lang}/${voltar}`}>← Voltar ao painel</a>
      </header>
      {itens.length ? <Biblioteca perfil={perfil} itens={itens} lang={lang}/> :
        <p role="status">Não foi possível confirmar as aulas deste perfil. Volte ao painel e confira seu acesso.</p>}
      {perfil === "master" && <PainelCampanha/>}
    </div>
  </main>;
}
