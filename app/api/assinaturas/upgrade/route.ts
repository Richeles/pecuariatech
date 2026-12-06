import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Compatibility guard for the retired direct-plan-update flow.
 *
 * A plan change must not be persisted directly from a client request.
 * The canonical flow is the authenticated checkout + Mercado Pago
 * approval webhook. Prorated migration is intentionally unavailable
 * until its financial ledger and server-side settlement are homologated.
 */
export async function POST() {
  return NextResponse.json(
    {
      ok: false,
      error: "plan_upgrade_checkout_required",
      message:
        "A alteração direta de plano foi desativada. Consulte a tela de planos; a migração com crédito proporcional ainda não está habilitada.",
    },
    {
      status: 410,
      headers: { "Cache-Control": "private, no-store" },
    }
  );
}
