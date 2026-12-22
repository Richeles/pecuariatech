// A tabela cfo_alertas não existe no schema atual e o destino legado era global.
// Não grava nem envia alertas sem destino isolado e homologado.
import { acessoLegadoCfo, legadoJson } from "../../_lib/legacyAccess";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const acesso = await acessoLegadoCfo(request);
    if (!acesso.ok) return acesso.response;
    if (acesso.actor !== "admin_master") return legadoJson({ erro: "admin_master_required" }, 403);
    return legadoJson({ erro: "destino_de_alertas_nao_homologado_por_titular" }, 503);
  } catch {
    return legadoJson({ erro: "Autorização indisponível" }, 503);
  }
}
