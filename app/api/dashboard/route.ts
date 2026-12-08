
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { getRtvContext } from "@/app/api/rtv/_lib/context";
import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";

// Permite até 60 segundos para esta função na Vercel.
export const maxDuration = 60;

// Tempo máximo de espera pelo motor Python.
const PYTHON_TIMEOUT_MS = 45_000;

export async function GET(req: NextRequest) {
  try {
    const cookieStore = await cookies();

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          get(name: string) {
            return cookieStore.get(name)?.value;
          },
          set(name: string, value: string, options: any) {
            cookieStore.set(name, value, options);
          },
          remove(name: string, options: any) {
            cookieStore.set(name, "", { ...options, maxAge: 0 });
          },
        },
      }
    );

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json(
        { error: "Usuário não autenticado" },
        { status: 401 }
      );
    }

    // Admin Master mantém precedência sobre vínculo RTV.
    const adminAuthorization = await requireAdminMaster();

    if (adminAuthorization.authorized === false) {
      if (adminAuthorization.status === 401) {
        return NextResponse.json(
          { error: "Usuário não autenticado" },
          { status: 401, headers: { "Cache-Control": "private, no-store" } }
        );
      }

      if (adminAuthorization.status === 500) {
        return NextResponse.json(
          { error: "Falha ao validar autorização administrativa" },
          { status: 503, headers: { "Cache-Control": "private, no-store" } }
        );
      }

      const rtvAuthorization = await getRtvContext();

      if (rtvAuthorization.ok === true) {
        return NextResponse.json(
          { error: "rtv_dashboard_not_allowed" },
          { status: 403, headers: { "Cache-Control": "private, no-store" } }
        );
      }

      if (rtvAuthorization.status === 401) {
        return NextResponse.json(
          { error: "Usuário não autenticado" },
          { status: 401, headers: { "Cache-Control": "private, no-store" } }
        );
      }

      if (
        rtvAuthorization.status === 500 ||
        rtvAuthorization.status === 503
      ) {
        return NextResponse.json(
          { error: "Falha ao validar perfil RTV" },
          { status: 503, headers: { "Cache-Control": "private, no-store" } }
        );
      }
    }

    // A identidade vem exclusivamente da sessão autenticada.
    // Qualquer user_id enviado pelo cliente é deliberadamente ignorado.

    const pythonApi =
      process.env.PYTHON_API_URL ||
      "https://pecuariatech-motor-pi.onrender.com";

    const motorPiInternalToken = process.env.MOTOR_PI_INTERNAL_TOKEN?.trim();

    if (!motorPiInternalToken) {
      console.error("[DASHBOARD][PYTHON] Token interno do Motor π não configurado.");
      return NextResponse.json(
        { error: "Motor π temporariamente indisponível" },
        { status: 503, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const url = `${pythonApi}/api/pi/dashboard/${user.id}`;

    const controller = new AbortController();
    const inicio = Date.now();

    const timeoutId = setTimeout(() => {
      controller.abort();
    }, PYTHON_TIMEOUT_MS);

    try {
      console.info(
        `[DASHBOARD][PYTHON] Iniciando consulta. Timeout: ${PYTHON_TIMEOUT_MS}ms`
      );

      const response = await fetch(url, {
        headers: {
          "Cache-Control": "no-cache",
          "X-Pi-Internal-Token": motorPiInternalToken,
        },
        signal: controller.signal,
        cache: "no-store",
      });

      const duracao = Date.now() - inicio;

      console.info(
        `[DASHBOARD][PYTHON] Resposta HTTP ${response.status} em ${duracao}ms`
      );

      if (!response.ok) {
        const errorText = await response.text().catch(() => "Sem corpo");

        console.error(
          `[DASHBOARD][PYTHON] Erro HTTP ${response.status}: ${errorText}`
        );

        return NextResponse.json(
          {
            error: `Python retornou ${response.status}`,
            details: errorText,
          },
          { status: response.status }
        );
      }

      let data: any;

      try {
        data = await response.json();
      } catch {
        console.error(
          "[DASHBOARD][PYTHON] Resposta recebida não contém JSON válido."
        );

        return NextResponse.json(
          { error: "Resposta do Python não é JSON válido" },
          { status: 500 }
        );
      }

      if (!data.schema_version) {
        data.schema_version = "1.0.0";
        data.api_version = "v1";
      }

      console.info(
        `[DASHBOARD][PYTHON] Dashboard concluído em ${Date.now() - inicio}ms`
      );

      return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });

    } catch (error: any) {
      const duracao = Date.now() - inicio;

      const timedOut =
        controller.signal.aborted ||
        error?.name === "AbortError";

      if (timedOut) {
        console.error(
          `[DASHBOARD][PYTHON] TIMEOUT após ${duracao}ms. Motor Python não respondeu no prazo.`
        );
      } else {
        console.error(
          `[DASHBOARD][PYTHON] Falha após ${duracao}ms:`,
          error
        );
      }

      return NextResponse.json(
        {
          error: "Serviço temporariamente indisponível",
          status: "DEGRADED",
          reason: timedOut
            ? "PYTHON_TIMEOUT"
            : "PYTHON_UNAVAILABLE",
        },
        { status: 503 }
      );

    } finally {
      clearTimeout(timeoutId);
    }

  } catch (error: any) {
    console.error("[DASHBOARD] Erro interno:", error);

    return NextResponse.json(
      {
        error: `Erro interno: ${error?.message || "Desconhecido"}`,
      },
      { status: 500 }
    );
  }
}
