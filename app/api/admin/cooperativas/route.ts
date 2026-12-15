import type { NextRequest } from "next/server";
import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";
import { uuidConvenio } from "@/app/lib/cooperativas/pacotes";
import { bancoCooperativa, CAMPOS_PACOTE, convenioJson, emailConvenio, listarConvites } from "@/app/services/cooperativas/contexto";
import { conferirPagamentoCooperativa, criarCheckoutCooperativa } from "@/app/services/cooperativas/pagamento";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const admin = await requireAdminMaster();
  if (admin.authorized === false) return convenioJson({ erro: "Acesso restrito." }, admin.status);

  try {
    const db = bancoCooperativa();
    const pacote = request.nextUrl.searchParams.get("pacote");
    if (pacote) {
      if (!uuidConvenio(pacote)) return convenioJson({ erro: "Pacote inválido." }, 400);
      return convenioJson(await listarConvites(db, pacote, Number(request.nextUrl.searchParams.get("pagina"))));
    }

    const { data, error } = await db.from("cooperativa_pacotes")
      .select(CAMPOS_PACOTE + ",operador_id,pagamento_referencia")
      .order("criado_em", { ascending: false }).limit(100);
    if (error) throw error;
    return convenioJson({ pacotes: data });
  } catch {
    return convenioJson({ erro: "Não foi possível consultar os convênios." }, 503);
  }
}

export async function POST(request: NextRequest) {
  const admin = await requireAdminMaster();
  if (admin.authorized === false) return convenioJson({ erro: "Acesso restrito." }, admin.status);
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return convenioJson({ erro: "Formato inválido." }, 415);
  }
  const body = await request.json().catch(() => null);

  try {
    const db = bancoCooperativa();

    if (body?.acao === "criar") {
      const email = emailConvenio(body.email);
      const nome = typeof body.nome === "string" ? body.nome.trim() : "";
      const base = body.baseCentavos ?? null;
      if (!email || nome.length < 2 || nome.length > 120 || !Number.isInteger(body.vagas) ||
          body.vagas < 1 || body.vagas > 2147483647 ||
          (base !== null && (!Number.isInteger(base) || base <= 0 || base > 2147483647)) ||
          ![6, 12].includes(body.meses) || !Number.isInteger(body.desconto) ||
          body.desconto < 0 || body.desconto > 99 || !["mercadopago", "banco"].includes(body.meio)) {
        return convenioJson({ erro: "Confira o nome, o e-mail, o lote, o prazo, o desconto e a forma de pagamento." }, 400);
      }
      const { data, error } = await db.rpc("cooperativa_criar_pacote", {
        p_nome: nome, p_email: email, p_admin: admin.userId, p_vagas: body.vagas,
        p_meses: body.meses, p_desconto: body.desconto, p_meio: body.meio, p_preco_base_centavos: base,
      });
      if (error?.message === "operador_sem_conta_confirmada") {
        return convenioJson({ erro: "O responsável precisa ter uma conta PecuariaTech com e-mail confirmado." }, 409);
      }
      if (error?.message === "total_pacote_invalido") {
        return convenioJson({ erro: "O total calculado não pode ser cobrado. Confira o preço e o desconto." }, 400);
      }
      if (error) throw error;
      return convenioJson({ id: data }, 201);
    }

    if (!uuidConvenio(body?.pacote)) return convenioJson({ erro: "Pacote inválido." }, 400);

    if (body.acao === "checkout") {
      const url = await criarCheckoutCooperativa(db, body.pacote);
      return url ? convenioJson({ url }) : convenioJson({ erro: "Checkout já solicitado ou indisponível para este lote." }, 409);
    }

    if (body.acao === "conferir_pagamento") {
      const status = await conferirPagamentoCooperativa(db, body.pacote);
      switch (status) {
        case "confirmado":
          return convenioJson({ mensagem: "Pagamento confirmado pelo Mercado Pago. Vagas liberadas." });
        case "pendente":
          return convenioJson({ mensagem: "O Mercado Pago ainda não mostra pagamento aprovado para este lote." });
        case "revisao":
          return convenioJson({ erro: "Há uma divergência. Confira a cobrança no painel do Mercado Pago." }, 409);
        default:
          return convenioJson({ erro: "A conferência está indisponível para este pacote." }, 409);
      }
    }

    if (body.acao === "confirmar_banco") {
      const ref = typeof body.referencia === "string" ? body.referencia.trim() : "";
      if (ref.length < 3 || ref.length > 128 || !Number.isSafeInteger(body.centavos) || body.centavos <= 0) {
        return convenioJson({ erro: "Informe a referência bancária e o valor recebido." }, 400);
      }
      const { data, error } = await db.rpc("cooperativa_confirmar_pagamento", {
        p_pacote: body.pacote, p_meio: "banco", p_referencia: ref, p_total_centavos: body.centavos,
      });
      if (error) throw error;
      return data === true ? convenioJson({ ok: true }) : convenioJson({ erro: "Valor, referência ou modalidade não correspondem à cobrança." }, 409);
    }

    return convenioJson({ erro: "Ação inválida." }, 400);
  } catch (error) {
    console.error("[COOPERATIVAS][ADMIN]", error instanceof Error ? error.message : "operacao_indisponivel");
    return convenioJson({ erro: "Não foi possível concluir a operação do convênio." }, 503);
  }
}
