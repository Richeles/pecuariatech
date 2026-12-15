import type { NextRequest } from "next/server";
import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";
import { inteiroDecimal, uuidConvenio } from "@/app/lib/cooperativas/pacotes";
import { bancoCooperativa, CAMPOS_PACOTE, convenioJson, emailConvenio, listarConvites } from "@/app/services/cooperativas/contexto";
import { conferirPagamentoCooperativa } from "@/app/services/cooperativas/pagamento";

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
      const gratuidade = body.meio === "gratuidade";
      const base = gratuidade ? null : body.baseCentavos ?? null;
      const semLimite = body.semLimite === true;
      const vagas = semLimite ? null : inteiroDecimal(body.vagas);
      if (!email || nome.length < 2 || nome.length > 120 ||
          (!semLimite && (!vagas || vagas === "0")) || (semLimite && !gratuidade && base === null) ||
          (base !== null && (!Number.isInteger(base) || base <= 0 || base > 2147483647)) ||
          ![6, 12].includes(body.meses) || !["mercadopago", "banco", "gratuidade"].includes(body.meio) ||
          (!gratuidade && (!Number.isInteger(body.desconto) || body.desconto < 0 || body.desconto > 99))) {
        return convenioJson({ erro: "Confira o nome, o e-mail, o lote, o prazo, o desconto e a forma de pagamento." }, 400);
      }
      const { data, error } = await db.rpc("cooperativa_criar_pacote", {
        p_nome: nome, p_email: email, p_admin: admin.userId, p_vagas: vagas,
        p_meses: body.meses, p_desconto: gratuidade ? 100 : body.desconto, p_meio: body.meio, p_preco_base_centavos: base,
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
      const forma = body.forma ?? "transferencia";
      const ref = typeof body.referencia === "string" ? body.referencia.trim() : "";
      const centavos = inteiroDecimal(body.centavos);
      if (!["dinheiro", "pix", "transferencia"].includes(forma) || ref.length > 128 ||
          ((forma !== "dinheiro" || ref) && ref.length < 3) ||
          !centavos || centavos === "0") {
        return convenioJson({ erro: "Confira a forma de recebimento, a referência e o valor recebido." }, 400);
      }
      const { data, error } = await db.rpc("cooperativa_confirmar_recebimento_direto", {
        p_pacote: body.pacote, p_admin: admin.userId, p_forma: forma,
        p_referencia: ref || null, p_total_centavos: centavos,
      });
      if (error) throw error;
      return data === true ? convenioJson({ ok: true }) : convenioJson({ erro: "Valor, referência ou modalidade não correspondem à cobrança." }, 409);
    }

    if (body.acao === "liberar_gratuidade") {
      const { data, error } = await db.rpc("cooperativa_liberar_gratuidade", {
        p_pacote: body.pacote, p_admin: admin.userId,
      });
      if (error) throw error;
      return data === true
        ? convenioJson({ mensagem: "Gratuidade autorizada. Vagas liberadas." })
        : convenioJson({ erro: "O pacote selecionado não está disponível para gratuidade." }, 409);
    }

    return convenioJson({ erro: "Ação inválida." }, 400);
  } catch (error) {
    console.error("[COOPERATIVAS][ADMIN]", error instanceof Error ? error.message : "operacao_indisponivel");
    return convenioJson({ erro: "Não foi possível concluir a operação do convênio." }, 503);
  }
}
