import type { NextRequest } from "next/server";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { uuidConvenio } from "@/app/lib/cooperativas/pacotes";
import { bancoCooperativa, convenioJson } from "@/app/services/cooperativas/contexto";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return convenioJson({ erro: "Formato inválido." }, 415);
  }
  const body = await request.json().catch(() => null);
  if (!uuidConvenio(body?.codigo)) return convenioJson({ erro: "Convite inválido." }, 400);
  const acesso = await requireNonRtvOperationalAccess();
  if (acesso.allowed === false) return convenioJson({ erro: "Entre com sua conta de produtor." }, acesso.status);
  if (acesso.actor === "admin_master") {
    return convenioJson({ erro: "Use a conta de produtor vinculada ao convite." }, 403);
  }

  try {
    const { data, error } = await bancoCooperativa().rpc("cooperativa_resgatar_convite", {
      p_codigo: body.codigo, p_usuario: acesso.userId,
    });
    if (error) throw error;
    return data ? convenioJson({ ok: true }) : convenioJson({ erro: "Convite indisponível para o e-mail desta conta." }, 409);
  } catch {
    return convenioJson({ erro: "Não foi possível ativar o Dominus." }, 503);
  }
}
