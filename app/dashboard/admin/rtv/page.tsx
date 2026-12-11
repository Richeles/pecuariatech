import { redirect } from "next/navigation";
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
  const returnTo = `/dashboard/admin/rtv?lang=${safeLang}`;
  const authorization = await requireAdminMaster();

  // Sem sessão: reaproveita exclusivamente o login normal da aplicação.
  // Após o login, o parâmetro next retorna o Admin Master ao painel RTV.
  if (!authorization.authorized && authorization.status === 401) {
    redirect(`/${safeLang}/login?next=${encodeURIComponent(returnTo)}`);
  }

  // Sessão autenticada, mas sem role Master: não abre o painel administrativo.
  // Não cria uma segunda autenticação nem solicita senha paralela.
  if (!authorization.authorized && authorization.status === 403) {
    return (
      <main className="mx-auto max-w-4xl p-8">
        <section className="rounded-3xl border border-amber-200 bg-amber-50 p-8">
          <h1 className="text-2xl font-black text-amber-900">Perfil sem permissão administrativa</h1>
          <p className="mt-3 text-sm text-amber-800">
            Entre com a conta que possui o perfil Admin Master para acessar o gerenciamento da equipe RTV.
          </p>
        </section>
      </main>
    );
  }

  // Falhas na validação central permanecem fail-closed.
  if (!authorization.authorized) {
    throw new Error("Não foi possível validar a autorização do Admin Master.");
  }

  return <RtvAdminDashboard lang={safeLang} />;
}
