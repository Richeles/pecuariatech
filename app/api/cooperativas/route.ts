import type { NextRequest } from "next/server";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { uuidConvenio } from "@/app/lib/cooperativas/pacotes";
import { bancoCooperativa, CAMPOS_PACOTE, convenioJson, emailConvenio, listarConvites } from "@/app/services/cooperativas/contexto";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const acesso = await requireNonRtvOperationalAccess();
    if (acesso.allowed === false) return convenioJson({ erro: "Acesso indisponível para esta conta." }, acesso.status);

    const db = bancoCooperativa();
    const pacote = request.nextUrl.searchParams.get("pacote");
    const query = db.from("cooperativa_pacotes").select(CAMPOS_PACOTE).eq("operador_id", acesso.userId);
    if (pacote) {
      if (!uuidConvenio(pacote)) return convenioJson({ erro: "Pacote inválido." }, 400);
      const { data, error } = await query.eq("id", pacote).maybeSingle();
      if (error) throw error;
      if (!data) return convenioJson({ erro: "Pacote indisponível." }, 404);
      const [carteira, acompanhamento] = await Promise.all([
        listarConvites(db, pacote, Number(request.nextUrl.searchParams.get("pagina"))),
        db.rpc("cooperativa_acompanhamento", { p_pacote: pacote, p_operador: acesso.userId }),
      ]);
      return convenioJson({
        ...carteira,
        acompanhamento: acompanhamento.error ? "indisponivel" : acompanhamento.data,
      });
    }

    const { data, error } = await query.order("criado_em", { ascending: false }).limit(100);
    if (error) throw error;
    return data?.length
      ? convenioJson({ pacotes: data })
      : convenioJson({ erro: "Sua conta ainda não tem um convênio vinculado." }, 403);
  } catch {
    return convenioJson({ erro: "Não foi possível consultar a cooperativa." }, 503);
  }
}

export async function POST(request: NextRequest) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return convenioJson({ erro: "Formato inválido." }, 415);
  }
  try {
    const acesso = await requireNonRtvOperationalAccess();
    if (acesso.allowed === false) return convenioJson({ erro: "Acesso indisponível para esta conta." }, acesso.status);

    const body = await request.json().catch(() => null);
    const db = bancoCooperativa();

    if (body?.acao === "cancelar" && uuidConvenio(body.codigo)) {
      const { data, error } = await db.rpc("cooperativa_revogar_convite", {
        p_codigo: body.codigo, p_operador: acesso.userId,
      });
      if (error) throw error;
      return data ? convenioJson({ ok: true }) : convenioJson({ erro: "Convite indisponível ou já usado." }, 409);
    }

    if (body?.acao !== "convidar" || !uuidConvenio(body.pacote) ||
        !Array.isArray(body.emails) || body.emails.length < 1 || body.emails.length > 1000) {
      return convenioJson({ erro: "Informe o pacote e até mil e-mails." }, 400);
    }
    const emails = body.emails.map(emailConvenio);
    if (emails.some(email => !email)) {
      return convenioJson({ erro: "A lista contém um e-mail inválido." }, 400);
    }
    const { data, error } = await db.rpc("cooperativa_gerar_convites", {
      p_pacote: body.pacote, p_operador: acesso.userId, p_emails: emails,
    });
    if (error?.code === "P0001") {
      const mensagem = error.message === "vagas_esgotadas"
        ? "Todas as vagas deste lote já foram reservadas."
        : "O pacote está indisponível ou sem pagamento confirmado.";
      return convenioJson({ erro: mensagem }, 409);
    }
    if (error) throw error;
    return convenioJson({ gerados: data }, 201);
  } catch {
    return convenioJson({ erro: "Não foi possível processar o convite." }, 503);
  }
}
