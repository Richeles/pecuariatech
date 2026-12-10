// app/api/planos/precos/route.ts
// Catálogo comercial público — fonte única: Supabase planos + planos_precos.
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  beneficiosComerciaisDoPlano,
  normalizarPlanoNivel,
} from "@/app/lib/planos/permissoes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

type PlanoRow = {
  codigo: string;
  nome_exibicao: string;
  nivel_ordem: number;
  ativo: boolean;
};

type PrecoRow = {
  plano_codigo: string;
  preco_base: number | string | null;
  preco_atual: number | string | null;
  ano_base: number | null;
  preco_mensal: number | string | null;
  preco_trimestral: number | string | null;
  preco_anual: number | string | null;
  ativo: boolean;
};

function money(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Number(parsed.toFixed(2)) : null;
}

export async function GET() {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const publishableKey =
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

    if (!url || !publishableKey) {
      return NextResponse.json(
        { error: "catalog_public_supabase_config_missing" },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }

    // O catálogo e os preços possuem SELECT público com RLS habilitado.
    // Não há necessidade de expor ou utilizar a Service Role nesta rota.
    const supabase = createClient(url, publishableKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });

    const [planosResult, precosResult] = await Promise.all([
      supabase
        .from("planos")
        .select("codigo,nome_exibicao,nivel_ordem,ativo")
        .eq("ativo", true)
        .order("nivel_ordem", { ascending: true }),
      supabase
        .from("planos_precos")
        .select("plano_codigo,preco_base,preco_atual,ano_base,preco_mensal,preco_trimestral,preco_anual,ativo")
        .eq("ativo", true),
    ]);

    const sourceError = planosResult.error ?? precosResult.error;
    if (sourceError) {
      console.error("[PLANOS_CATALOGO]", sourceError.code);
      return NextResponse.json(
        { error: "catalog_source_unavailable" },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }

    const priceByCode = new Map<string, PrecoRow>();
    for (const row of (precosResult.data ?? []) as PrecoRow[]) {
      if (priceByCode.has(row.plano_codigo)) {
        console.error("[PLANOS_CATALOGO]", "duplicate_active_price", row.plano_codigo);
        return NextResponse.json(
          { error: "catalog_duplicate_active_price" },
          { status: 503, headers: { "Cache-Control": "no-store" } }
        );
      }
      priceByCode.set(row.plano_codigo, row);
    }

    const catalog = (planosResult.data ?? [])
      .map((raw) => {
        const plano = raw as PlanoRow;
        const nivel = normalizarPlanoNivel(plano.codigo);
        const price = priceByCode.get(plano.codigo);

        if (!nivel || !price) return null;

        const mensal = money(price.preco_mensal);
        const trimestral = money(price.preco_trimestral);
        const anual = money(price.preco_anual);

        return {
          codigo: plano.codigo,
          nome: plano.codigo === "premium_dominus" ? "Dominus 360°" : plano.nome_exibicao,
          nivel: Number(plano.nivel_ordem),
          // Campos anteriores mantidos por compatibilidade.
          preco_base: money(price.preco_base),
          preco_atual: money(price.preco_atual),
          ano_base: price.ano_base,
          // Contrato oficial de preço por período usado por UI e checkout.
          preco_mensal: mensal,
          preco_trimestral: trimestral,
          preco_anual: anual,
          beneficios_pt: beneficiosComerciaisDoPlano(nivel, "pt"),
          beneficios_es: beneficiosComerciaisDoPlano(nivel, "es"),
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    if (catalog.length !== (planosResult.data ?? []).length) {
      console.error("[PLANOS_CATALOGO]", "active_plan_missing_price_or_matrix");
      return NextResponse.json(
        { error: "catalog_incomplete" },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }

    const missingPeriod = catalog.find(
      (item) => item.preco_mensal === null ||
        item.preco_trimestral === null ||
        item.preco_anual === null
    );

    if (missingPeriod) {
      console.error("[PLANOS_CATALOGO]", "active_plan_period_price_missing", missingPeriod.codigo);
      return NextResponse.json(
        { error: "catalog_period_price_missing" },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(catalog, {
      status: 200,
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
        Vary: "Accept-Language",
      },
    });
  } catch (error) {
    console.error(
      "[PLANOS_CATALOGO][UNHANDLED]",
      error instanceof Error ? error.message : "unknown_error"
    );
    return NextResponse.json(
      { error: "catalog_internal_error" },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
