import { notFound } from "next/navigation";
import PilotoArmazenamento from "@/app/dashboard/admin/armazenamento-importacao/PilotoArmazenamento";
import { autorizarPilotoArmazenamento } from "@/app/services/importacao/armazenamento/acesso";

export const dynamic = "force-dynamic";

export default async function ArmazenamentoImportacaoPage() {
  const acesso = await autorizarPilotoArmazenamento();
  if (acesso.allowed === false) notFound();
  return (
    <main className="mx-auto max-w-4xl space-y-4 rounded-2xl bg-emerald-50 p-6 text-emerald-950">
      <h1 className="text-2xl font-bold">Armazenamento temporário de importações</h1>
      <p>Envie arquivos de teste para conferir a retomada e a integridade da cópia temporária.</p>
      <PilotoArmazenamento />
    </main>
  );
}
