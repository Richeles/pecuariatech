import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";
import { inteligenciaFinanceiro } from "@/app/lib/inteligencia/engine";

export const dynamic = "force-dynamic";
const json = (data: object, status = 200) => Response.json(data, {
  status, headers: { "Cache-Control": "private, no-store" },
});

export async function GET(request: Request) {
  try {
    const op = await requireNonRtvOperationalAccess();
    if (op.allowed === false) return json({ ok: false, error: op.reason }, op.status);
    const gate = await requireBenefitSSR("financeiro_profissional", request);
    if (!gate.allowed) return json({ ok: false, error: gate.reason }, gate.httpStatus);
    const dto = await inteligenciaFinanceiro();
    const ok = dto.ok && dto.data_status === "available" && (dto.kpis.movimentacoes ?? 0) > 0;
    const receita = ok ? dto.kpis.receita_total : null;
    const custo = ok ? dto.kpis.custos_totais : null;
    const resultado = ok ? dto.kpis.resultado_operacional : null;
    const margem = ok ? dto.kpis.margem_operacional_pct : null;
    // Preserva os nomes legados sem inventar período/valores.
    return json({
      ok, data_status: ok ? "available" : dto.data_status === "available" ? "empty" : dto.data_status,
      receita_total: receita, custos_totais: custo, resultado, margem_percentual: margem,
      periodo: ok ? dto.periodo : null, source: dto.source,
      indicadores: { receita_total: receita, custo_total: custo, resultado_operacional: resultado, margem_percentual: margem },
      limitations: dto.metadata.limitations,
    }, dto.data_status === "unavailable" ? 503 : 200);
  } catch {
    return json({ ok: false, data_status: "unavailable", error: "source_unavailable", indicadores: null }, 503);
  }
}
