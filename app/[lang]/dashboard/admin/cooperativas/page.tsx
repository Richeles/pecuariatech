import Link from "next/link";
import { redirect } from "next/navigation";
import PainelConvenio from "@/app/components/cooperativas/PainelConvenio";
import { loginPath } from "@/app/lib/planos/fluxo-compra";
import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";

export default async function CooperativasAdminPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  const locale = lang === "es" ? "es" : "pt";
  const login = loginPath(locale, `/${locale}/dashboard/admin/cooperativas`);
  const acesso = await requireAdminMaster();

  if (acesso.authorized === true) {
    return <PainelConvenio admin lang={locale} />;
  }

  if (acesso.status === 401) redirect(login);
  if (acesso.status === 500) {
    throw new Error("Não foi possível verificar o acesso ao painel de cooperativas.");
  }

  return (
    <section className="mx-auto max-w-xl space-y-3 rounded-2xl border border-emerald-800 bg-emerald-950 p-6 text-emerald-50">
      <h1 className="text-2xl font-bold">Acesso restrito a cooperativas</h1>
      <p>Entre com uma conta Admin Master para gerenciar convênios. A conta de teste do produtor serve para resgatar o convite.</p>
      <Link href={login} className="inline-block font-semibold text-emerald-300 underline">
        Entrar com outra conta
      </Link>
    </section>
  );
}
