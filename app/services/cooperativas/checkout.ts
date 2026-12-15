import { uuidConvenio } from "@/app/lib/cooperativas/pacotes";
import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";
import { bancoCooperativa, convenioJson } from "./contexto";
import { criarCheckoutCooperativa } from "./pagamento";

export async function checkoutPacoteCooperativa(pacote: unknown, usuario: string) {
  const admin = await requireAdminMaster();
  if (admin.authorized === false) {
    return convenioJson({ ok: false, error: "cooperativa_checkout_restrito", erro: "Acesso restrito ao Admin Master." }, admin.status);
  }
  if (admin.userId !== usuario) {
    return convenioJson({ ok: false, error: "cooperativa_checkout_restrito", erro: "Acesso restrito ao Admin Master." }, 403);
  }
  if (!uuidConvenio(pacote)) {
    return convenioJson({ ok: false, error: "cooperativa_pacote_invalido", erro: "Pacote inválido." }, 400);
  }

  const link = await criarCheckoutCooperativa(bancoCooperativa(), pacote).catch(error => {
    if (error instanceof Error && error.message === "cooperativa_valor_checkout_invalido") return false;
    throw error;
  });
  if (link === false) {
    return convenioJson({
      ok: false,
      error: "cooperativa_valor_checkout_invalido",
      erro: "O total não é representável com precisão no checkout. Use pagamento direto.",
    }, 422);
  }
  if (!link) {
    return convenioJson({
      ok: false,
      error: "cooperativa_checkout_indisponivel",
      erro: "A cobrança está em preparação ou o pacote está indisponível.",
    }, 409);
  }

  return convenioJson({ ok: true, provider: "mercadopago", init_point: link });
}
