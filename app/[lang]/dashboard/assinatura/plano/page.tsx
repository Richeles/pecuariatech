import { Suspense } from "react";
import PlanoClient from "@/app/dashboard/assinatura/plano/PlanoClient";

export default function Page() {
  return (
    <Suspense fallback={<p className="p-6">Carregando...</p>}>
      <PlanoClient />
    </Suspense>
  );
}