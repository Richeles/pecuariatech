import { redirect } from "next/navigation";
import PainelConvenio from "@/app/components/cooperativas/PainelConvenio";
import { createSupabaseServer } from "@/app/lib/supabase-server";
import { loginPath } from "@/app/lib/planos/fluxo-compra";

export default async function CooperativaPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  const locale = lang === "es" ? "es" : "pt";
  const auth = await createSupabaseServer();
  const { data: { user }, error } = await auth.auth.getUser();
  if (error || !user) redirect(loginPath(locale, `/${locale}/cooperativa`));
  return <div className="min-h-screen bg-[#0f2a1a]"><PainelConvenio lang={locale} /></div>;
}
