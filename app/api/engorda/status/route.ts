import { denyEngorda } from "../../_lib/engordaAccess";
import { NextRequest, NextResponse } from "next/server";

import { cookies } from "next/headers";

import { createServerClient }
from "@supabase/ssr";

export const runtime = "nodejs";

export const dynamic = "force-dynamic";

/* =========================================================
   LIMIT
========================================================= */

function parseLimit(v: string | null) {

  const n =
    Number(v ?? "60");

  if (!Number.isFinite(n)) {
    return 60;
  }

  return Math.min(
    Math.max(n, 1),
    200
  );
}

/* =========================================================
   GET
========================================================= */

export async function GET(
  req: NextRequest
) {

  try {

    /* =====================================================
       ENV
    ===================================================== */

    const supabaseUrl =
      process.env
        .NEXT_PUBLIC_SUPABASE_URL;

    const supabaseAnonKey =
      process.env
        .NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (
      !supabaseUrl ||
      !supabaseAnonKey
    ) {

      return NextResponse.json(
        {
          ativo: false,
          reason: "missing_env",
        },
        { status: 500 }
      );
    }

    /* =====================================================
       COOKIE SSR FIRST
    ===================================================== */

    const cookieStore =
      await cookies();

    const supabase =
      createServerClient(

        supabaseUrl,
        supabaseAnonKey,

        {
          cookies: {

            get(name: string) {

              return cookieStore
                .get(name)?.value;
            },

            set() {},

            remove() {},
          },
        }
      );

    /* =====================================================
       USER
    ===================================================== */

    const {
      data: { user },
      error: authError,
    } =
      await supabase.auth.getUser();

    if (
      authError ||
      !user
    ) {

      return NextResponse.json(
        {
          ativo: false,
          reason: "no_session",
        },
        { status: 401 }
      );
    }

    /* =====================================================
       QUERY PARAMS
    ===================================================== */

    const denied = await denyEngorda(req, user.id, "engorda_base");
    if (denied) return denied;
    const { searchParams } =
      new URL(req.url);

    const limit =
      parseLimit(
        searchParams.get("limit")
      );

    /* =====================================================
       SELECT PREMIUM
    ===================================================== */

    const preferredFields = [

      "animal_id",

      "brinco",

      "raca",

      "sexo",

      "sistema_engorda",

      "peso_kg_atual",

      "peso_alvo_kg",

      "gmd_kg_dia",

      "custo_rs_dia",

      "risco_operacional",

      "dias_ate_alvo",

      "alerta_status",

      "movimentacao_local",

      "piquete_nome",

      "tipo_pasto",

      "capacidade_ua",
    ];

    const minimalFields = [

      "animal_id",

      "brinco",

      "raca",

      "sexo",
    ];

    /* =====================================================
       QUERY 1
    ===================================================== */

    const q1 =
      await supabase
        .from(
          "engorda_base_view"
        )
        .select(
          preferredFields.join(",")
        )
        .eq("user_id", user.id)
        .order(
          "animal_id",
          {
            ascending: true,
          }
        )
        .limit(limit);

    if (!q1.error) {

      return NextResponse.json({

        ok: true,

        ativo: true,

        source:
          "engorda_base_view",

        user: {

          id: user.id,

          email: user.email,
        },

        filters: {
          limit,
        },

        data:
          q1.data ?? [],
      });
    }

    /* =====================================================
       FALLBACK
    ===================================================== */

    const q2 =
      await supabase
        .from(
          "engorda_base_view"
        )
        .select(
          minimalFields.join(",")
        )
        .eq("user_id", user.id)
        .order(
          "animal_id",
          {
            ascending: true,
          }
        )
        .limit(limit);

    if (q2.error) {
      const links = await supabase.from("engorda_animais")
        .select("engorda_id,animal_id,sistema_manejo,piquete_origem_id")
        .eq("user_id",user.id).is("data_saida", null)
        .order("data_entrada",{ascending:false}).limit(limit);
      if (links.error) return NextResponse.json({ok:false, ativo:false, reason:"source_unavailable"}, {status:503});
      const byAnimal = new Map<string, {engorda_id:string; sistema_manejo:string|null}>();
      for (const link of links.data ?? []) {
        if (!byAnimal.has(link.animal_id)) byAnimal.set(link.animal_id, link);
      }
      const animals = byAnimal.size ? await supabase.from("animais")
        .select("id,brinco,raca,sexo,peso_atual").eq("user_id",user.id)
        .in("id",Array.from(byAnimal.keys())) : {data:[],error:null};
      if (animals.error) return NextResponse.json({ok:false, ativo:false, reason:"animals_unavailable"}, {status:503});
      return NextResponse.json({ok:true, ativo:true, source:"engorda_animais", degraded:true,
        warning:"Somente vínculos ativos e pesos cadastrados. Projeções indisponíveis.",
        filters:{limit}, user:{id:user.id,email:user.email},
        data:(animals.data ?? []).map(a=>({
          animal_id:a.id, brinco:a.brinco, raca:a.raca, sexo:a.sexo,
          sistema_engorda:byAnimal.get(a.id)?.sistema_manejo ?? null,
          peso_kg_atual:a.peso_atual, peso_alvo_kg:null, gmd_kg_dia:null,
          custo_rs_dia:null, risco_operacional:null, dias_ate_alvo:null,
          alerta_status:null, movimentacao_local:null, piquete_nome:null, tipo_pasto:null, capacidade_ua:null
        }))});
    }

    /* =====================================================
       FALLBACK SUCCESS
    ===================================================== */

    return NextResponse.json({

      ok: true,

      ativo: true,

      warning:
        "Fallback aplicado por mismatch de schema.",

      source:
        "engorda_base_view",

      user: {

        id: user.id,

        email: user.email,
      },

      filters: {
        limit,
      },

      data:
        q2.data ?? [],
    });

  } catch (e: any) {

    console.error(
      "ERRO API ENGORDA:",
      e
    );

    return NextResponse.json(
      {

        ativo: false,

        reason:
          "internal_error",

        details:
          e?.message ??
          String(e),
      },
      { status: 500 }
    );
  }
}