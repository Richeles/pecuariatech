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
          <h1 className="text-2xl font-black text-red-700">Acesso restrito</h1>
          <p className="mt-3 text-sm text-red-600">Esta área exige credenciais administrativas válidas.</p>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <header className="rounded-3xl bg-gradient-to-r from-[#173222] via-[#204631] to-[#28553b] p-8 text-white">
        <p className="text-xs font-black uppercase tracking-[0.2em] text-green-100/75">Admin Master · Equação Z + Ω</p>
        <h1 className="mt-3 text-3xl font-black">Equipe Comercial RTV</h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-green-100/80">
          Gestão de colaboradores, carteiras, atividades e atribuições comerciais vinculadas às assinaturas oficiais.
        </p>
      </header>
      <RtvAdminClient lang={safeLang} />
    </main>
  );
}
