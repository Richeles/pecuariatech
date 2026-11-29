import { notFound, redirect } from "next/navigation";
import { getRtvContext } from "@/app/api/rtv/_lib/context";
import PlanosClient from "@/app/planos/PlanosClient";

export const dynamic = "force-dynamic";

export default async function RtvPlanosPage({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  const safeLang = lang === "es" ? "es" : "pt";

  const authorization = await getRtvContext();

  if (authorization.ok === false) {
    if (authorization.status === 401) {
      redirect(`/${safeLang}/login`);
    }

    if (authorization.status === 403) {
      notFound();
    }

    throw new Error("Falha ao validar autorização do catálogo RTV.");
  }

  return <PlanosClient readOnly />;
}