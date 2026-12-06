import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

const HEADERS = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate",
};

function responseError(error: string, status: number) {
  return NextResponse.json(
    { ok: false, error },
    { status, headers: HEADERS }
  );
}

function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) return null;

  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

function finiteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

type IcbcRow = {
  mes: string;
  icbc_calculado: number | string | null;
  caixa_acumulado: number | string | null;
  divida_exigivel: number | string | null;
  criado_em: string | null;
};

export async function GET() {
  try {
    // Identidade vem da sessão, nunca de query string ou do navegador.
    const access = await requireNonRtvOperationalAccess();

    if (access.allowed === false) {
      return responseError(access.reason, access.status);
    }

    const service = createAdminClient();
    if (!service) {
      return responseError("supabase_server_config_missing", 500);
    }

    // icbc_historico tem RLS habilitada, mas sem policy SELECT para authenticated.
    // A Service Role é usada somente no servidor e sempre limitada ao usuário autenticado.
    const { data, error, count } = await service
      .from("icbc_historico")
      .select(
        "mes,icbc_calculado,caixa_acumulado,divida_exigivel,criado_em",
        { count: "exact" }
      )
      .eq("user_id", access.userId)
      .order("mes", { ascending: false })
      .order("criado_em", { ascending: false })
      .limit(240);

    if (error) {
      console.error("[LINHA_DO_TEMPO][ICBC]", { code: error.code });
      return responseError("timeline_source_unavailable", 503);
    }

    const rows = Array.isArray(data)
      ? (data as unknown as IcbcRow[])
      : [];
    const latestByMonth = new Map<string, IcbcRow>();

    for (const row of rows) {
      if (!row.mes || latestByMonth.has(row.mes)) continue;
      // A ordenação descendente de criado_em faz a primeira linha do mês
      // ser o snapshot mais recente. Duplicatas idênticas não viram pontos falsos.
      latestByMonth.set(row.mes, row);
    }

    const history = Array.from(latestByMonth.values())
      .sort((a, b) => a.mes.localeCompare(b.mes))
      .map((row) => ({
        mes: row.mes,
        icbc: finiteNumber(row.icbc_calculado),
        caixa_acumulado: finiteNumber(row.caixa_acumulado),
        divida_exigivel: finiteNumber(row.divida_exigivel),
      }));

    return NextResponse.json(
      {
        ok: true,
        source: "public.icbc_historico",
        status: history.length > 0 ? "available" : "empty",
        registros_fonte: typeof count === "number" ? count : rows.length,
        competencias: history.length,
        historico: history,
        note:
          history.length > 0
            ? "Uma leitura por competência, usando o snapshot mais recente do usuário autenticado."
            : "Não há snapshots ICBC persistidos para esta conta. Nenhum dado histórico foi estimado ou simulado.",
      },
      { status: 200, headers: HEADERS }
    );
  } catch (error) {
    console.error("[LINHA_DO_TEMPO][UNHANDLED]", error);
    return responseError("timeline_unavailable", 500);
  }
}
