import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";

export async function GET() {
  try {
    const operationalAccess = await requireNonRtvOperationalAccess();

    if (operationalAccess.allowed === false) {
      return NextResponse.json(
        { ok: false, reason: operationalAccess.reason },
        { status: operationalAccess.status, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const cookieStore = await cookies();

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return cookieStore.getAll();
          },
          setAll() {
            // necessário para evitar warning SSR (não quebra)
          },
        },
      }
    );

    // 🔐 REGRA Z (AUTH)
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { ok: false, reason: "no_session" },
        { status: 401 }
      );
    }

    if (user.id !== operationalAccess.userId) {
      return NextResponse.json(
        { ok: false, reason: "session_identity_mismatch" },
        { status: 403, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    // 📊 EQUAÇÃO Y (VIEW)
    const { data, error } = await supabase
      .from("fluxo_caixa_projetado_view")
      .select("*")
      .eq("user_id", user.id)
      .order("data", { ascending: true });

    if (error) {
      return NextResponse.json(
        { ok: false, reason: "db_error", details: error.message },
        { status: 500 }
      );
    }

    // 🧠 MOTOR DE INTELIGÊNCIA
    let risco = "SAUDAVEL";
    let recomendacao = "MANTER_OPERACAO";

    if (data && data.length > 0) {
      const menorSaldo = Math.min(...data.map((d) => d.saldo_acumulado));

      if (menorSaldo < 0) {
        risco = "CRITICO";
        recomendacao = "ANTECIPAR_RECEITA_OU_REDUZIR_CUSTOS";
      } else if (menorSaldo <= 5000) {
        risco = "ATENCAO";
        recomendacao = "CONTROLAR_CUSTOS";
      }
    }

    return NextResponse.json({
      ok: true,
      indicadores: {
        risco,
        recomendacao,
      },
    });

  } catch (err) {
    return NextResponse.json(
      { ok: false, reason: "internal_error" },
      { status: 500 }
    );
  }
}