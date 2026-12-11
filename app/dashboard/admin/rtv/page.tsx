import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";
import RtvAdminDashboard from "./RtvAdminDashboard";

export const dynamic = "force-dynamic";

export default async function AdminRtvPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const query = await searchParams;
  const safeLang = query.lang === "es" ? "es" : "pt";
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

  return <RtvAdminDashboard lang={safeLang} />;
}
