import { notFound, redirect } from "next/navigation";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";

/**
 * Proteção server-side das páginas exclusivas do produtor.
 * Admin Master e produtores autenticados continuam autorizados.
 * RTV ativo ou inativo nunca recebe conteúdo operacional do produtor.
 */
export async function requireProducerDashboardAccess(lang: string) {
  const safeLang = lang === "es" ? "es" : "pt";
  const access = await requireNonRtvOperationalAccess();

  if (access.allowed === true) return access;

  if (access.status === 401) {
    redirect(`/${safeLang}/login`);
  }

  if (access.status === 403) {
    notFound();
  }

  throw new Error("Não foi possível validar o perfil para acesso operacional.");
}
