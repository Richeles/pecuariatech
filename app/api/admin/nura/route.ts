
import { NextRequest, NextResponse } from "next/server";

import { getNuraDirectorOperationalSnapshot } from "@/app/services/admin/nura/getNuraDirectorOperationalSnapshot";
import { getNuraDirectorLiveMonitor } from "@/app/services/admin/nura/getNuraDirectorLiveMonitor";
import * as Sentry from "@sentry/nextjs";
import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = {
  "Cache-Control": "private, no-store",
};

const DIRECTOR_TIMEOUT_MS = 60000;

export async function GET(req: NextRequest) {
  try {
    if (req.nextUrl.searchParams.get("mode") === "live") {
      const liveReport = await getNuraDirectorLiveMonitor();

      if (liveReport.authorized === false) {
        return NextResponse.json(
          { ok: false, error: liveReport.reason },
          { status: liveReport.status, headers }
        );
      }

      return NextResponse.json(
        { ok: true, director: "NURA_DIRETORIA_EXECUTIVA", mode: "live_read_only", ...liveReport },
        { status: 200, headers }
      );
    }

    const report = await getNuraDirectorOperationalSnapshot();

    if ("reason" in report) {
      return NextResponse.json(
        {
          ok: false,
          error: report.reason,
        },
        {
          status: report.status,
          headers,
        }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        director: "NURA_DIRETORIA_EXECUTIVA",
        mode: "read_only",
        authority: "admin_master",
        writes_enabled: false,
        ...report,
      },
      {
        status: 200,
        headers,
      }
    );
  } catch (error) {
    Sentry.captureException(error, {
      tags: {
        area: "nura_directoria",
        operation: "snapshot_get",
        environment: process.env.VERCEL_ENV ?? "unknown",
      },
    });

    console.error(
      "[NURA_DIRETORIA][API]",
      error instanceof Error ? error.name : "unknown_error"
    );

    return NextResponse.json(
      {
        ok: false,
        error: "nura_director_runtime_error",
      },
      {
        status: 500,
        headers,
      }
    );
  }
}

export async function POST(req: NextRequest) {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  try {
    // Z: autorização central do Admin Master.
    const authorization = await requireAdminMaster();

    if (!authorization.authorized) {
      return NextResponse.json(
        { ok: false, error: "admin_master_authorization_required" },
        { status: authorization.status, headers }
      );
    }

    const body = (await req.json().catch(() => null)) as {
      pergunta?: unknown;
    } | null;

    const pergunta =
      typeof body?.pergunta === "string" ? body.pergunta.trim() : "";

    if (!pergunta) {
      return NextResponse.json(
        { ok: false, error: "executive_question_required" },
        { status: 400, headers }
      );
    }

    if (pergunta.length > 8000) {
      return NextResponse.json(
        { ok: false, error: "executive_question_too_long" },
        { status: 413, headers }
      );
    }

    const configuredUrl = process.env.NURA_PYTHON_URL?.trim();
    const internalToken = process.env.NURA_INTERNAL_TOKEN?.trim();

    if (!configuredUrl || !internalToken) {
      return NextResponse.json(
        { ok: false, error: "nura_runtime_configuration_missing" },
        { status: 503, headers }
      );
    }

    let endpoint: URL;

    try {
      endpoint = new URL(configuredUrl);
    } catch {
      return NextResponse.json(
        { ok: false, error: "nura_runtime_url_invalid" },
        { status: 503, headers }
      );
    }

    // HTTP é permitido exclusivamente para loopback em desenvolvimento.
    // Em produção, HTTPS permanece obrigatório.
    const isLocalDevelopmentHttp =
      process.env.NODE_ENV === "development" &&
      endpoint.protocol === "http:" &&
      (endpoint.hostname === "127.0.0.1" ||
        endpoint.hostname === "localhost");

    const isAllowedProtocol =
      endpoint.protocol === "https:" || isLocalDevelopmentHttp;

    if (
      !isAllowedProtocol ||
      endpoint.pathname.replace(/\/+$/, "") !== "/nura" ||
      endpoint.search ||
      endpoint.hash
    ) {
      return NextResponse.json(
        {
          ok: false,
          error: "configure_nura_python_url_with_https_and_nura_path",
        },
        { status: 503, headers }
      );
    }

    // Y: snapshot operacional agregado e somente leitura, obtido no servidor.
    // A função revalida Admin Master antes de consultar o Supabase com Service Role.
    const operationalSnapshot = await getNuraDirectorOperationalSnapshot();

    if (operationalSnapshot.authorized === false) {
      return NextResponse.json(
        { ok: false, error: operationalSnapshot.reason },
        { status: operationalSnapshot.status, headers }
      );
    }

    // Encaminhamento exclusivo para a Diretoria Executiva.
    endpoint.pathname = "/nura/diretoria";

    const controller = new AbortController();

    timeoutId = setTimeout(
      () => controller.abort(),
      DIRECTOR_TIMEOUT_MS
    );

    let response: Response;

    try {
      response = await fetch(endpoint.toString(), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "X-Nura-Internal-Token": internalToken,
        },
        body: JSON.stringify({ texto: pergunta, snapshot: operationalSnapshot }),
        signal: controller.signal,
        cache: "no-store",
      });
    } finally {
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = undefined;
      }
    }

    if (!response.ok) {
      console.error(
        "[NURA_DIRETORIA][PYTHON] HTTP",
        response.status
      );

      return NextResponse.json(
        {
          ok: false,
          error: "nura_executive_runtime_unavailable",
        },
        { status: 502, headers }
      );
    }

    const data = (await response.json().catch(() => null)) as {
      resposta?: unknown;
      metadata?: unknown;
    } | null;

    if (
      typeof data?.resposta !== "string" ||
      !data.resposta.trim()
    ) {
      return NextResponse.json(
        {
          ok: false,
          error: "nura_executive_invalid_response",
        },
        { status: 502, headers }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        director: "NURA_DIRETORIA_EXECUTIVA",
        mode: "read_only_advisory",
        authority: "admin_master",
        writes_enabled: false,
        resposta: data.resposta,
        metadata: data.metadata ?? null,
      },
      {
        status: 200,
        headers,
      }
    );
  } catch (error) {
    const aborted =
      error instanceof Error && error.name === "AbortError";

    console.error(
      "[NURA_DIRETORIA][API]",
      aborted
        ? "runtime_timeout"
        : error instanceof Error
          ? error.name
          : "unknown_error"
    );

    return NextResponse.json(
      {
        ok: false,
        error: aborted
          ? "nura_executive_timeout"
          : "nura_executive_gateway_error",
      },
      {
        status: aborted ? 504 : 500,
        headers,
      }
    );
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  }
}
