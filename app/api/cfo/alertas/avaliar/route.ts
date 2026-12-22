import { acessoLegadoCfo, historicoTitular, legadoJson } from "../../_lib/legacyAccess";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const acesso = await acessoLegadoCfo(request);
    if (!acesso.ok) return acesso.response;
    const [data] = await historicoTitular(acesso.userId, 1);
    if (!data) return legadoJson({ status: "ok", alerta: null, mensagem: "Sem dados suficientes para avaliação" });
    const receita = Number(data.receita_bruta);
    const resultado = Number(data.resultado_operacional);
    if (data.receita_bruta == null || data.resultado_operacional == null || !Number.isFinite(receita) || !Number.isFinite(resultado)) return legadoJson({ erro: "Fonte financeira incompleta" }, 503);
    const margem = receita > 0 ? resultado / receita : null;
    const alerta = resultado < 0
      ? { tipo: "critico", mensagem: "Resultado operacional negativo. Revisar custos imediatamente.", prioridade: "alta" }
      : margem !== null && margem < 0.15
        ? { tipo: "atencao", mensagem: "Margem operacional baixa. Avaliar eficiência dos custos.", prioridade: "media" }
        : null;
    return legadoJson({ status: "ok", sistema: "PecuariaTech CFO", mes_referencia: data.mes_referencia, alerta });
  } catch {
    return legadoJson({ erro: "Fonte financeira indisponível" }, 503);
  }
}
