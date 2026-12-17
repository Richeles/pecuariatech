import { ambientePilotoPermitido } from "@/app/services/importacao/armazenamento/acesso";
import { notFound } from "next/navigation";
import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";
import PilotoArmazenamento from "@/app/dashboard/admin/armazenamento-importacao/PilotoArmazenamento";

export const dynamic = "force-dynamic";

export default async function ArmazenamentoImportacaoPage() {
  if (!ambientePilotoPermitido()) notFound();
  const acesso = await requireAdminMaster();
  if (acesso.authorized === false) notFound();
  return (
    <main className="mx-auto max-w-4xl space-y-4 rounded-2xl bg-emerald-50 p-6 text-emerald-950">
      <h1 className="text-2xl font-bold">Armazenamento de importações</h1>
      <p>Use somente arquivos sintéticos, sem dados de clientes, para testar a retomada e a integridade da cópia temporária.</p>
      <PilotoArmazenamento />
    </main>
  );
}
