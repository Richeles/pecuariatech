import { acessoLegadoCfo, historicoTitular, legadoJson } from "../_lib/legacyAccess";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const acesso = await acessoLegadoCfo(request);
    if (!acesso.ok) return acesso.response;
    return legadoJson({ historico: await historicoTitular(acesso.userId, 12) });
  } catch {
    return legadoJson({ erro: "Fonte financeira indisponível" }, 503);
  }
}
