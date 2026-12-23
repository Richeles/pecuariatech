import { NextRequest, NextResponse } from "next/server";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { origemFinanceira as origemPermitida } from "@/app/api/financeiro/_lib/origem";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";
import { calcularOrcamentoForrageiro, OrcamentoInvalido } from "@/app/services/pastagem/orcamentoForrageiro";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const json = (data: unknown, status = 200) => NextResponse.json(data, {
  status, headers: { "Cache-Control": "private, no-store" },
});

export async function POST(req: NextRequest) {
  try {
    if (!origemPermitida(req)) return json({ ok: false, error: "Origem não permitida." }, 403);
    const access = await requireNonRtvOperationalAccess();
    if (access.allowed === false) return json({ ok: false, error: access.reason }, access.status);
    const gate = await requireBenefitSSR("pastagem", req);
    if (!gate.allowed) return json({ ok: false, error: gate.reason }, gate.httpStatus);
    if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
      return json({ ok: false, error: "Envie os parâmetros em JSON." }, 415);
    }
    const contentLength = req.headers.get("content-length");
    if (contentLength && Number(contentLength) > 4096) return json({ ok: false, error: "Parâmetros muito extensos." }, 413);
    const reader = req.body?.getReader();
    if (!reader) return json({ ok: false, error: "Parâmetros ausentes." }, 400);
    const decoder = new TextDecoder();
    let text = "", bytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 4096) {
        await reader.cancel();
        return json({ ok: false, error: "Parâmetros muito extensos." }, 413);
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    let input: unknown;
    try { input = JSON.parse(text); } catch { return json({ ok: false, error: "JSON inválido." }, 400); }
    return json({ ok: true, data: calcularOrcamentoForrageiro(input) });
  } catch (error) {
    if (error instanceof OrcamentoInvalido) return json({ ok: false, error: error.message }, 422);
    return json({ ok: false, error: "Orçamento indisponível." }, 503);
  }
}
