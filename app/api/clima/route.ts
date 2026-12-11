const NOAA_ENSO_URL =
  "https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso_advisory/ensodisc.shtml";

const SOURCE_TIMEOUT_MS = 8_000;

function unavailable(reason: string, upstreamStatus?: number) {
  return Response.json(
    {
      clima: "indisponivel",
      status: "unavailable",
      error: reason,
      ...(typeof upstreamStatus === "number" ? { upstreamStatus } : {}),
    },
    {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    }
  );
}

export async function GET() {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    SOURCE_TIMEOUT_MS
  );

  try {
    const response = await fetch(NOAA_ENSO_URL, {
      cache: "no-store",
      headers: { Accept: "text/html" },
      signal: controller.signal,
    });

    if (!response.ok) {
      return unavailable("climate_source_http_error", response.status);
    }

    const html = await response.text();
    if (!html.trim()) {
      return unavailable("climate_source_empty_response");
    }

    const lower = html.toLocaleLowerCase("pt-BR");

    // Uma página HTTP 200 de proxy/erro não pode ser interpretada como clima normal.
    if (!lower.includes("enso diagnostic discussion")) {
      return unavailable("climate_source_payload_invalid");
    }

    let clima = "normal";

    if (lower.includes("el niño") || lower.includes("el nino")) {
      clima = "el_nino";
    } else if (lower.includes("la niña") || lower.includes("la nina")) {
      clima = "la_nina";
    }

    return Response.json(
      { clima },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return unavailable(
      error instanceof Error && error.name === "AbortError"
        ? "climate_source_timeout"
        : "climate_source_unavailable"
    );
  } finally {
    clearTimeout(timeout);
  }
}
