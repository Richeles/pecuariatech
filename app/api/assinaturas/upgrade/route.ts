import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServer } from "@/app/lib/supabase-server";
import { isRtvRestricted } from "@/app/lib/rtv-membership";
import { periodoComercial } from "@/app/lib/planos/ofertas-comerciais";
import { consultarOfertasComerciais } from "@/app/services/planos/consultarOfertasComerciais";
import {
  assinaturaPagaAtual,
  cotarMigracao,
  criarClienteComercial,
  migracaoNoAmbiente,
  respostaMigracao,
} from "@/app/services/assinaturas/migracao";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store" };
const planos = new Set(["basico", "profissional", "ultra", "empresarial", "premium_dominus"]);

export async function GET(req: NextRequest) {
  try {
    const supabase = await createSupabaseServer();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401, headers });
    if (await isRtvRestricted(supabase, user.id)) {
      return NextResponse.json({ ok: false, error: "rtv_operational_access_denied" }, { status: 403, headers });
    }
    if (!migracaoNoAmbiente()) return respostaMigracao("migracao_indisponivel", 503);

    const plano = req.nextUrl.searchParams.get("plano") ?? "";
    const periodo = req.nextUrl.searchParams.get("periodo") ?? "";
    if (!planos.has(plano) || !periodoComercial(periodo)) {
      return NextResponse.json({ ok: false, error: "invalid_plan_or_period" }, { status: 400, headers });
    }
    const ofertas = await consultarOfertasComerciais(plano);
    const oferta = ofertas[plano]?.[periodo];
    if (!oferta) return respostaMigracao("migracao_indisponivel", 503);

    const service = criarClienteComercial();
    const cotacao = await cotarMigracao(service, user.id, plano, periodo, oferta);
    if ("erro" in cotacao) {
      if (cotacao.erro === "assinatura_paga_necessaria") {
        const assinaturaPaga = await assinaturaPagaAtual(service, user.id);
        console.warn("[MIGRACAO_COTACAO][ASSINATURA]", {
          planoDestino: plano,
          periodo,
          pagaVigente: Boolean(assinaturaPaga),
        });
        if (assinaturaPaga) return respostaMigracao("assinatura_cotacao_divergente", 503);
      }
      return respostaMigracao(cotacao.erro);
    }

    const { preco_centavos, credito_centavos, total_centavos, expira_em, plano_origem } = cotacao;
    return NextResponse.json({
      ok: true, preco_centavos, credito_centavos, total_centavos, expira_em, plano_origem,
    }, { headers });
  } catch (error) {
    console.error("[MIGRACAO_COTACAO]", error instanceof Error ? error.message : "unknown");
    return respostaMigracao("migracao_indisponivel", 503);
  }
}

// The canonical checkout and confirmed-payment webhook handle settlement.
export async function POST() {
  return NextResponse.json(
    { ok: false, error: "plan_upgrade_checkout_required" },
    { status: 410, headers }
  );
}
