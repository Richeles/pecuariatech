import { CardEducadora } from "@/app/dashboard/educadora/Painel";
import { redirect } from "next/navigation";
import { createSSRClient } from "@/app/lib/supabase/server";
import RtvDashboardClient from "@/app/dashboard/rtv/RtvDashboardClient";

export const dynamic = "force-dynamic";

export default async function RtvDashboardPage({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  const safeLang = lang === "es" ? "es" : "pt";
  const supabase = await createSSRClient();
  const { data: authData } = await supabase.auth.getUser();

  if (!authData.user) redirect(`/${safeLang}/login`);

  const { data: rtv, error } = await supabase
    .from("rtv_colaboradores")
    .select("id,nome,email,ativo")
    .eq("user_id", authData.user.id)
    .eq("ativo", true)
    .maybeSingle();

  if (error || !rtv) {
    return (
      <main className="mx-auto max-w-3xl p-8">
        <section className="rounded-3xl border border-amber-200 bg-amber-50 p-8">
          <h1 className="text-2xl font-black text-amber-900">Acesso RTV não disponível</h1>
          <p className="mt-3 text-sm leading-relaxed text-amber-800">
            Esta conta não possui vínculo RTV ativo. Solicite ao Admin Master a ativação do seu cadastro.
          </p>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <header className="rounded-3xl bg-gradient-to-r from-[#173222] via-[#204631] to-[#28553b] p-8 text-white">
        <p className="text-xs font-black uppercase tracking-[0.2em] text-green-100/75">Área do colaborador</p>
        <h1 className="mt-3 text-3xl font-black">Painel RTV</h1>
        <p className="mt-2 text-sm text-green-100/80">Olá, {rtv.nome}. Aqui estão sua carteira e suas atividades comerciais.</p>
      </header>
      <CardEducadora perfil="rtv" es={safeLang === "es"} />
      <RtvDashboardClient lang={safeLang} />
    </main>
  );
}
