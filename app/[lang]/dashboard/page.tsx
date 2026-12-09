import { redirect } from "next/navigation";
import DashboardClient from "@/app/dashboard/DashboardClient";
import { getRtvContext } from "@/app/api/rtv/_lib/context";
import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";

export const dynamic = "force-dynamic";

export default async function DashboardPage({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  const safeLang = lang === "es" ? "es" : "pt";

  const adminAuthorization = await requireAdminMaster();

  if (adminAuthorization.authorized === true) {
    return <DashboardClient lang={safeLang} />;
  }

  if (adminAuthorization.status === 401) {
    redirect(`/${safeLang}/login`);
  }

  if (adminAuthorization.status === 500) {
    throw new Error("Falha ao validar autorização do Dashboard.");
  }

  const rtvAuthorization = await getRtvContext();

  if (rtvAuthorization.ok === true) {
    redirect(`/${safeLang}/dashboard/rtv`);
  }

  if (rtvAuthorization.status === 401) {
    redirect(`/${safeLang}/login`);
  }

  if (
    rtvAuthorization.status === 500 ||
    rtvAuthorization.status === 503
  ) {
    throw new Error("Falha ao validar autorização do perfil RTV.");
  }

  return <DashboardClient lang={safeLang} />;
}