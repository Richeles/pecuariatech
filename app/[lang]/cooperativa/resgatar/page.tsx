import Link from "next/link";
import { notFound } from "next/navigation";
import { createSupabaseServer } from "@/app/lib/supabase-server";
import { conviteCooperativaPath, uuidConvenio } from "@/app/lib/cooperativas/pacotes";
import { loginPath } from "@/app/lib/planos/fluxo-compra";
import AceitarConvite from "./AceitarConvite";

export default async function ResgatarPage({ params, searchParams }: {
  params: Promise<{ lang: string }>;
  searchParams: Promise<{ convite?: string | string[] }>;
}) {
  const [{ lang }, { convite }] = await Promise.all([params, searchParams]);
  const locale = lang === "es" ? "es" : "pt";
  if (!uuidConvenio(convite)) notFound();
  const destino = conviteCooperativaPath(locale, convite);
  if (!destino) notFound();
  const auth = await createSupabaseServer();
  const { data: { user }, error } = await auth.auth.getUser();

  return (
    <main className="min-h-screen bg-[#102d21] p-6 text-emerald-50">
      <section className="mx-auto max-w-xl space-y-4 rounded-xl border border-emerald-800 p-5">
        <h1 className="text-2xl font-black">Convite Dominus 360°</h1>
        <p>Ative o plano patrocinado com a conta do e-mail que recebeu o convite.</p>
        {user && !error ? <AceitarConvite codigo={convite} lang={locale} /> : (
          <div className="flex gap-4">
            <Link className="underline" href={loginPath(locale, destino)}>Entrar</Link>
            <Link className="underline" href={`/cadastro?locale=${locale}&convite_cooperativa=${convite}`}>Criar conta</Link>
          </div>
        )}
      </section>
    </main>
  );
}
