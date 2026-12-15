import { redirect } from "next/navigation";
import CheckoutClient from "@/app/checkout/CheckoutClient";
import { createSupabaseServer } from "@/app/lib/supabase-server";
import { cadastroPath, checkoutPath, type CheckoutSearchParams } from "@/app/lib/planos/fluxo-compra";

export default async function CheckoutPage({ params, searchParams }: {
  params: Promise<{ lang: string }>;
  searchParams: Promise<CheckoutSearchParams>;
}) {
  const { lang: locale } = await params;
  const lang = locale === "es" ? "es" : "pt";
  const { plano, periodo, preco_exibido_centavos } = await searchParams;
  const destino = checkoutPath(lang, plano, periodo, preco_exibido_centavos);
  if (!destino) redirect(`/${lang}/planos`);

  const supabase = await createSupabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(cadastroPath(lang, destino));

  return <CheckoutClient locale={lang} />;
}
