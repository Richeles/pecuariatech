import { notFound } from "next/navigation";
import PainelConvenio from "@/app/components/cooperativas/PainelConvenio";
import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";

export default async function CooperativasAdminPage({ params }: { params: Promise<{ lang: string }> }) {
  const acesso = await requireAdminMaster();
  if (!acesso.authorized) notFound();
  const { lang } = await params;
  return <PainelConvenio admin lang={lang === "es" ? "es" : "pt"} />;
}
