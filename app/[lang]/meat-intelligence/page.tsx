import { redirect } from "next/navigation";
import { createSupabaseServer } from "@/app/lib/supabase-server";
import { loginPath } from "@/app/lib/planos/fluxo-compra";
import MeatWorkspace from "@/app/dashboard/engorda/components/MeatWorkspace";

export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const lang = (await params).lang === "es" ? "es" : "pt";
  const client = await createSupabaseServer();
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) redirect(loginPath(lang, "/" + lang + "/meat-intelligence"));
  return <MeatWorkspace lang={lang} titular={data.user.id} />;
}
