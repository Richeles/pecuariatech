import { redirect } from "next/navigation";
import PainelConvenio from "@/app/components/cooperativas/PainelConvenio";
import { createSupabaseServer } from "@/app/lib/supabase-server";
import { loginPath } from "@/app/lib/planos/fluxo-compra";
import { painelCooperativaPath, uuidConvenio } from "@/app/lib/cooperativas/pacotes";

export default async function CooperativaPage({ params, searchParams }: {
  params: Promise<{ lang: string }>;
  searchParams: Promise<{ pacote?: string | string[] }>;
}) {
  const [{ lang }, { pacote }] = await Promise.all([params, searchParams]);
  const locale = lang === "es" ? "es" : "pt";
  const auth = await createSupabaseServer();
  const { data: { user }, error } = await auth.auth.getUser();
  if (error || !user) redirect(loginPath(locale, painelCooperativaPath(locale, pacote)));
  return <div className="min-h-screen bg-[#0f2a1a]">
    <PainelConvenio lang={locale} pacoteInicial={uuidConvenio(pacote) ? pacote : undefined} />
  </div>;
}
