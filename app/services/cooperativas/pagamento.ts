import MercadoPagoConfig, { Payment, Preference } from "mercadopago";
import type { SupabaseClient } from "@supabase/supabase-js";
import { inteiroDecimal, painelCooperativaPath, uuidConvenio, valorEmCentavos } from "@/app/lib/cooperativas/pacotes";

const PREFIXO = "cooperativa:";

export function identificarPagamentoCooperativa(referencia?: string | null) {
  const id = referencia?.startsWith(PREFIXO) ? referencia.slice(PREFIXO.length) : null;
  return uuidConvenio(id) ? id : null;
}

function configuracaoMercadoPago() {
  const producao = process.env.VERCEL_ENV === "production";
  const token = producao
    ? process.env.MERCADOPAGO_ACCESS_TOKEN
    : process.env.MERCADOPAGO_ACCESS_TOKEN_TESTE;
  if (!token) throw new Error("cooperativa_checkout_indisponivel");
  return { producao, config: new MercadoPagoConfig({ accessToken: token, options: { timeout: 10000 } }) };
}

function urlsCooperativa(id: string) {
  const ambiente = process.env.VERCEL_ENV;
  const origin = ambiente === "preview" && process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL}`
    : process.env.NEXT_PUBLIC_SITE_URL;
  if (!origin) throw new Error("cooperativa_site_indisponivel");
  const base = new URL(origin);
  if (base.protocol !== "https:" && ambiente === "production") throw new Error("cooperativa_site_invalido");
  return {
    retorno: new URL(painelCooperativaPath("pt", id), base).toString(),
    webhook: new URL("/api/webhook/mercadopago?source_news=webhooks", base).toString(),
  };
}

export async function criarCheckoutCooperativa(db: SupabaseClient, id: string) {
  const { data: pacote, error: consulta } = await db.from("cooperativa_pacotes")
    .select("id,vagas::text,meses,total_centavos::text,meio_pagamento,pago_em,suspenso_em,checkout_url")
    .eq("id", id)
    .maybeSingle();
  if (consulta) throw consulta;
  if (!pacote || pacote.meio_pagamento !== "mercadopago" || pacote.pago_em || pacote.suspenso_em) return null;
  if (pacote.checkout_url) return String(pacote.checkout_url);

  const centavos = inteiroDecimal(pacote.total_centavos);
  const valor = Number(centavos) / 100;
  if (!centavos || String(valorEmCentavos(valor)) !== centavos) {
    throw new Error("cooperativa_valor_checkout_invalido");
  }

  if (!process.env.MERCADOPAGO_WEBHOOK_SECRET) {
    throw new Error("cooperativa_checkout_indisponivel");
  }
  const { producao, config } = configuracaoMercadoPago();
  const { retorno, webhook } = urlsCooperativa(id);
  const cliente = new Preference(config);
  const referencia = PREFIXO + id;
  const iniciadoEm = new Date().toISOString();
  const { data: reservado, error: erroReserva } = await db.from("cooperativa_pacotes")
    .update({ checkout_iniciado_em: iniciadoEm })
    .eq("id", id)
    .is("checkout_iniciado_em", null)
    .is("pago_em", null)
    .is("suspenso_em", null)
    .select("id")
    .maybeSingle();
  if (erroReserva) throw erroReserva;

  const checkout = reservado ? await cliente.create({
    body: {
      items: [{
        id,
        title: `PecuariaTech Dominus 360° · ${pacote.vagas === null ? "Vagas sem limite" : `${pacote.vagas} vagas`} · ${pacote.meses} meses`,
        quantity: 1,
        currency_id: "BRL",
        unit_price: valor,
      }],
      external_reference: referencia,
      notification_url: webhook,
      back_urls: { success: retorno, failure: retorno, pending: retorno },
      auto_return: "approved",
    },
  }).catch(async (erro: unknown) => {
    const status = typeof erro === "object" && erro !== null && "status" in erro ? erro.status : null;
    if (typeof status === "number" && [400, 401, 403, 422].includes(status)) {
      await db.from("cooperativa_pacotes").update({ checkout_iniciado_em: null })
        .eq("id", id).eq("checkout_iniciado_em", iniciadoEm);
    }
    throw erro;
  }) : await cliente.search({ options: { external_reference: referencia } }).then(resultado => {
    const existente = resultado.elements?.find(item => item.external_reference === referencia);
    return existente ? cliente.get({ preferenceId: existente.id }) : null;
  });
  if (!checkout) return null;
  const url = producao ? checkout.init_point : checkout.sandbox_init_point;
  if (!url) throw new Error("cooperativa_checkout_sem_link");
  const target = new URL(url);
  if (target.protocol !== "https:" ||
      !["www.mercadopago.com.br", "sandbox.mercadopago.com.br"].includes(target.hostname)) {
    throw new Error("cooperativa_checkout_link_invalido");
  }

  const { error } = await db.from("cooperativa_pacotes").update({ checkout_url: target.href }).eq("id", id);
  if (error) throw error;
  return target.href;
}

type ConfirmacaoProvedor = {
  id?: number | string;
  external_reference?: string | null;
  status?: string;
  currency_id?: string;
  transaction_amount?: number;
  transaction_amount_refunded?: number;
  live_mode?: boolean;
};

export async function processarPagamentoCooperativa(
  db: SupabaseClient, pacote: string, pagamento: ConfirmacaoProvedor, producao: boolean
) {
  const referencia = String(pagamento.id ?? "");
  const centavos = valorEmCentavos(pagamento.transaction_amount);
  if (!/^\d{1,40}$/.test(referencia) || pagamento.external_reference !== PREFIXO + pacote ||
      !centavos || pagamento.currency_id !== "BRL" ||
      pagamento.live_mode !== producao) {
    return false;
  }

  if (["refunded", "charged_back", "cancelled"].includes(pagamento.status ?? "") ||
      Number(pagamento.transaction_amount_refunded ?? 0) > 0) {
    const { data, error } = await db.rpc("cooperativa_reverter_pagamento", {
      p_pacote: pacote, p_referencia: referencia, p_total_centavos: centavos,
    });
    if (error) throw error;
    return data === true;
  }
  if (pagamento.status !== "approved") return true;

  const { data, error } = await db.rpc("cooperativa_confirmar_pagamento", {
    p_pacote: pacote, p_meio: "mercadopago", p_referencia: referencia, p_total_centavos: centavos,
  });
  if (error) throw error;
  return data === true;
}

export async function conferirPagamentoCooperativa(db: SupabaseClient, id: string) {
  const { data: pacote, error } = await db.from("cooperativa_pacotes")
    .select("meio_pagamento,pago_em,suspenso_em,checkout_iniciado_em")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!pacote || pacote.meio_pagamento !== "mercadopago" || pacote.suspenso_em ||
      !pacote.checkout_iniciado_em) return "indisponivel";
  if (pacote.pago_em) return "confirmado";

  const { producao, config } = configuracaoMercadoPago();
  const cliente = new Payment(config);
  const referencia = PREFIXO + id;
  const { paging, results } = await cliente.search({ options: { external_reference: referencia, limit: 50 } });
  if (!paging || paging.total > (results?.length ?? 0)) return "revisao";

  const pagamentos = new Set((results ?? [])
    .filter(item => item.external_reference === referencia && item.status === "approved" && item.id != null)
    .map(item => String(item.id)));
  if (pagamentos.size === 0) return "pendente";
  if (pagamentos.size > 1) return "revisao";

  const [paymentId] = pagamentos;
  if (!/^\d{1,40}$/.test(paymentId)) return "revisao";
  const pagamento = await cliente.get({ id: paymentId });
  if (String(pagamento.id) !== paymentId || pagamento.status !== "approved" ||
      Number(pagamento.transaction_amount_refunded ?? 0) > 0) return "revisao";

  const ok = await processarPagamentoCooperativa(db, id, pagamento, producao);
  return ok ? "confirmado" : "revisao";
}
