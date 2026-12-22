import { financeiroJson, lerFluxoRegistrado } from "../_lib/fluxo";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const result = await lerFluxoRegistrado(request);
    if ("response" in result) return result.response;
    return financeiroJson({ ok: true, ...result });
  } catch {
    return financeiroJson({ ok: false, reason: "source_unavailable" }, 503);
  }
}
