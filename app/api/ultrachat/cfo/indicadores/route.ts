import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";
import { inteligenciaFinanceiro } from "@/app/lib/inteligencia/engine";

const json = (data: object, status = 200) => Response.json(data, {
  status, headers: { "Cache-Control": "private, no-store" },
});

export async function POST(req: Request) {
  try {
    const op = await requireNonRtvOperationalAccess();
    if (op.allowed === false) return json({ error: op.reason }, op.status);
    const gate = await requireBenefitSSR("cfo", req);
    if (!gate.allowed) return json({ error: gate.reason }, gate.httpStatus);
    const body = await req.json().catch(() => null);
    const pergunta = body?.pergunta;
    if (typeof pergunta !== "string" || !pergunta.trim() || pergunta.length > 2000) return json({ error: "Pergunta inválida" }, 400);
    const dto = await inteligenciaFinanceiro();
    if (!dto.ok || dto.data_status !== "available" || !(dto.kpis.movimentacoes && dto.kpis.movimentacoes > 0)) {
      return json({ status: "sem_dados", pergunta, data_status: dto.data_status === "available" ? "empty" : dto.data_status,
        resposta: "Não há dados financeiros validados suficientes para responder. Confira os lançamentos da conta.",
        base: dto.source }, dto.data_status === "unavailable" ? 503 : 200);
    }
    const { resultado_operacional: resultado, margem_operacional_pct: margem } = dto.kpis;
    const format = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
    // Comentário descritivo; resultado por competência não comprova liquidez.
    const resposta = [
      dto.resumo_executivo,
      resultado !== null ? "Resultado registrado: " + format.format(resultado) + "." : null,
      margem !== null ? "Margem sobre receita: " + margem.toFixed(2) + "%." : "Margem indisponível.",
      "Este resumo não comprova saldo bancário, dívida ou saúde financeira.",
    ].filter(Boolean).join(" ");
    return json({ status: "ok", pergunta, resposta, base: dto.source, data_status: dto.data_status, periodo: dto.periodo });
  } catch {
    return json({ error: "source_unavailable" }, 503);
  }
}
