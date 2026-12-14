import Link from "next/link";
import { createSupabaseServer } from "@/app/lib/supabase-server";

export const dynamic = "force-dynamic";

const NOMES_PLANOS: Record<string, string> = {
  basico: "Básico",
  profissional: "Profissional",
  ultra: "Ultra",
  empresarial: "Empresarial",
  premium_dominus: "Dominus 360°",
};

const PERIODOS: Record<string, string> = {
  mensal: "Mensal",
  trimestral: "Trimestral",
  anual: "Anual",
};

type Props = {
  searchParams: Promise<{ payment_id?: string | string[]; collection_id?: string | string[] }>;
};

export default async function ConfirmacaoCheckout({ searchParams }: Props) {
  const params = await searchParams;
  const referencia = params.payment_id ?? params.collection_id;
  const paymentId = typeof referencia === "string" && /^[0-9]{1,24}$/.test(referencia)
    ? referencia
    : null;

  const confirmacaoHref = paymentId ? `/checkout/confirmacao?payment_id=${paymentId}` : "/checkout/confirmacao";
  const loginHref = `/pt/login?next=${encodeURIComponent(confirmacaoHref)}`;
  const supabase = await createSupabaseServer();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  const registro = user && !authError && paymentId
    ? await supabase.from("financeiro_logs")
        .select("plano,periodo")
        .eq("user_id", user.id)
        .eq("payment_id", paymentId)
        .eq("origem", "mercadopago")
        .eq("evento", "approved")
        .eq("validado", true)
        .maybeSingle()
    : null;

  const plano = registro?.data?.plano ? NOMES_PLANOS[registro.data.plano] : null;
  const periodo = registro?.data?.periodo ? PERIODOS[registro.data.periodo] : null;
  const confirmado = !registro?.error && plano && periodo;

  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 p-6">
      <section className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
        <h1 className="text-2xl font-bold text-slate-900">
          {confirmado ? "Pagamento confirmado" : "Confirmação do pagamento"}
        </h1>
        <p className="text-sm text-slate-700">
          {confirmado
            ? `Pagamento do plano ${plano} no ciclo ${periodo.toLowerCase()} registrado na sua conta.`
            : !user
              ? "Entre na conta usada na compra para acompanhar a assinatura."
              : registro?.error
                ? "A consulta está temporariamente indisponível. Tente novamente em instantes."
                : paymentId
                  ? "Aguardando o registro da confirmação do Mercado Pago. Consulte novamente em instantes."
                  : "A referência do pagamento não veio no retorno. Consulte seu plano no painel."}
        </p>
        <div className="flex flex-wrap gap-4 text-sm font-semibold text-emerald-800">
          <Link href={user ? "/dashboard" : loginHref}>{user ? "Abrir painel" : "Entrar"}</Link>
          {user && paymentId && !confirmado && (
            <a href={confirmacaoHref}>Consultar novamente</a>
          )}
        </div>
      </section>
    </main>
  );
}
