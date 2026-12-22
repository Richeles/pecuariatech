import { financeiroJson, lerFluxoRegistrado } from "@/app/api/financeiro/_lib/fluxo";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const result = await lerFluxoRegistrado(request);
    if ("response" in result) return result.response;
    return financeiroJson({ ok: true, indicadores: result.resumo,
      data_status: result.data_status, source: result.source, limitation: result.limitation });
  } catch {
    return financeiroJson({ ok: false, reason: "source_unavailable" }, 503);
  }
}
