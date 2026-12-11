import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function LocalizedAdminRtvPage({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  const safeLang = lang === "es" ? "es" : "pt";

  // Mantém URLs antigas, mas conduz todas para o painel RTV isolado,
  // fora do layout global que acrescenta a Sidebar geral do dashboard.
  redirect(`/dashboard/admin/rtv?lang=${safeLang}`);
}
