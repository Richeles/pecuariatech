import { createSSRClient } from "@/app/lib/supabase/server";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";

export const financeiroJson = (data: object, status = 200) => Response.json(data, {
  status, headers: { "Cache-Control": "private, no-store" },
});

// A view legada soma lançamentos, não representa saldo de banco conciliado.
export async function lerFluxoRegistrado(request: Request) {
  const op = await requireNonRtvOperationalAccess();
  if (op.allowed === false) return { response: financeiroJson({ ok: false, reason: op.reason }, op.status) } as const;
  const gate = await requireBenefitSSR("financeiro", request);
  if (!gate.allowed) return { response: financeiroJson({ ok: false, reason: gate.reason }, gate.httpStatus) } as const;
  const db = await createSSRClient();
  const { data, error } = await db.from("fluxo_caixa_projetado_view")
    .select("data,valor,saldo_acumulado").eq("user_id", op.userId)
    .order("data", { ascending: false }).limit(101);
  if (error) return { response: financeiroJson({ ok: false, reason: "source_unavailable" }, 503) } as const;
  const rows = data ?? [];
  const fluxo = rows.slice(0, 100).reverse().map(row => {
    const valor = row.saldo_acumulado;
    const saldo = valor === null || valor === undefined || valor === "" ? null : Number(valor);
    return {
      ...row, status_caixa: saldo === null || !Number.isFinite(saldo) ? null :
        saldo < 0 ? "ACUMULADO_NEGATIVO" : "ACUMULADO_NAO_NEGATIVO",
    };
  });
  return { fluxo, data_status: rows.length ? "available" : "empty",
    has_more: rows.length > 100,
    resumo: { risco: "SEM_CLASSIFICACAO", recomendacao: null },
    source: "public.fluxo_caixa_projetado_view",
    limitation: "Acumulado dos lançamentos registrados, sem saldo inicial, vencimentos ou confirmação bancária. Não é saldo de caixa conciliado.",
  } as const;
}
