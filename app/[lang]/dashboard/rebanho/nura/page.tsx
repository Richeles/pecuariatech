import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function LocalizedNuraRebanhoPage({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  const safeLang = lang === "es" ? "es" : "pt";

  redirect(`/dashboard/rebanho/nura?lang=${safeLang}`);
}
