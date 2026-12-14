import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServer } from "../../lib/supabase-server";
import { requireBenefitSSR } from "../../lib/getStatusPlanoSSR";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { getContextoNuraLote, type ContextoNuraLote, type ResultadoFinanceiroLote } from "@/app/services/engorda/getContextoNuraLote";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const REQUEST_TIMEOUT_MS = 120000;
const LOTE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: NextRequest) {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  try {
    // Identidade autenticada pela sessão SSR existente.
    const supabase = await createSupabaseServer();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Usuário não autenticado." },
        { status: 401 }
      );
    }

    // Única fonte de autorização comercial.
    // MASTER, Ultra, Empresarial e Dominus seguem os benefícios
    // concedidos pelo mecanismo central.
    const gate = await requireBenefitSSR("engorda_ultra", req);

    if (!gate.allowed) {
      return NextResponse.json(
        {
          error: "Benefício de Nutrição não disponível.",
          reason: gate.reason,
        },
        { status: gate.httpStatus }
      );
    }

    const body = await req.json().catch(() => null);

    if (
      !body ||
      typeof body !== "object" ||
      typeof body.pergunta !== "string"
    ) {
      return NextResponse.json(
        { error: "Informe uma pergunta válida." },
        { status: 400 }
      );
    }

    const pergunta = body.pergunta.trim();
    const calculoBrCorte = body.calculo_brcorte;

    if (
      calculoBrCorte !== undefined &&
      (!calculoBrCorte || typeof calculoBrCorte !== "object" || Array.isArray(calculoBrCorte))
    ) {
      return NextResponse.json(
        { error: "Parâmetros do cálculo BR-CORTE inválidos." },
        { status: 400 }
      );
    }

    if (!pergunta) {
      return NextResponse.json(
        { error: "Pergunta vazia." },
        { status: 400 }
      );
    }

    if (pergunta.length > 12000) {
      return NextResponse.json(
        { error: "Consulta muito extensa. Reduza o contexto enviado." },
        { status: 413 }
      );
    }

    const pythonUrl = process.env.NURA_PYTHON_URL?.trim();
    const internalToken = process.env.NURA_INTERNAL_TOKEN?.trim();

    if (!pythonUrl || !internalToken) {
      console.error("[NURA] URL ou segredo interno não configurado.");
      return NextResponse.json(
        { error: "Motor NURA não configurado corretamente." },
        { status: 503 }
      );
    }

    let pythonEndpoint: URL;
    try {
      pythonEndpoint = new URL(pythonUrl);
    } catch {
      return NextResponse.json(
        { error: "URL do motor NURA inválida." },
        { status: 503 }
      );
    }

    if (
      pythonEndpoint.pathname.replace(/\/+$/, "") !== "/nura" ||
      pythonEndpoint.search ||
      pythonEndpoint.hash ||
      (process.env.NODE_ENV === "production" && pythonEndpoint.protocol !== "https:")
    ) {
      return NextResponse.json(
        { error: "Configure NURA_PYTHON_URL com HTTPS e o caminho /nura." },
        { status: 503 }
      );
    }

    let contextoOperacional: ContextoNuraLote | undefined;
    let lancamentosDoLote: { tipo: "receita" | "despesa"; valor: string }[] = [];
    const loteId: unknown = body.engorda_id;
    if (loteId !== undefined) {
      if (typeof loteId !== "string" || !LOTE_ID_PATTERN.test(loteId) || calculoBrCorte === undefined) {
        return NextResponse.json(
          { error: "Informe um lote válido para o cálculo BR-CORTE." },
          { status: 400 },
        );
      }

      if (gate.status.beneficios.engorda_base !== true) {
        return NextResponse.json({ error: "Benefício de Engorda não disponível." }, { status: 403 });
      }

      const acesso = await requireNonRtvOperationalAccess();
      if (acesso.allowed === false) {
        return NextResponse.json({ error: "Acesso operacional indisponível.", reason: acesso.reason }, { status: acesso.status });
      }
      if (acesso.userId !== user.id) {
        return NextResponse.json({ error: "Acesso operacional negado." }, { status: 403 });
      }

      const contexto = await getContextoNuraLote(
        supabase,
        user.id,
        loteId,
        gate.status.beneficios.financeiro_ultra === true,
      );
      if (contexto === "lote_inexistente") {
        return NextResponse.json({ error: "Lote não encontrado." }, { status: 404 });
      }
      if (contexto === "indisponivel") {
        return NextResponse.json({ error: "Não foi possível consultar o lote de Engorda." }, { status: 503 });
      }
      contextoOperacional = contexto.contexto;
      lancamentosDoLote = contexto.lancamentos;
    }

    const controller = new AbortController();

    timeoutId = setTimeout(
      () => controller.abort(),
      REQUEST_TIMEOUT_MS
    );

    let response: Response;

    try {
      response = await fetch(pythonUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "X-Nura-Internal-Token": internalToken,
        },
        body: JSON.stringify({
          texto: pergunta,
          fazenda_id: user.id,
          user_id: user.id,
          ...(calculoBrCorte !== undefined ? { calculo_brcorte: calculoBrCorte } : {}),
          ...(lancamentosDoLote.length ? { lancamentos_financeiros_lote: lancamentosDoLote } : {}),
        }),
        signal: controller.signal,
        cache: "no-store",
      });
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }

    if (!response.ok) {
      const backendError = await response.json().catch(() => null);
      if (response.status === 422 && typeof backendError?.detail === "string") {
        return NextResponse.json(
          { error: backendError.detail },
          { status: 422 }
        );
      }

      console.error(
        "[NURA][PYTHON] Backend indisponível. HTTP:",
        response.status
      );

      return NextResponse.json(
        { error: "Motor NURA indisponível no momento." },
        { status: 502 }
      );
    }

    const data = await response.json().catch(() => null);

    if (!data || typeof data.resposta !== "string") {
      return NextResponse.json(
        { error: "Resposta inválida do motor NURA." },
        { status: 502 }
      );
    }

    const resumoFinanceiro = data.financeiro_lote as ResultadoFinanceiroLote | undefined;
    if (
      contextoOperacional?.financeiro.status === "calculo_indisponivel" &&
      resumoFinanceiro &&
      [resumoFinanceiro.receitas_rs, resumoFinanceiro.custos_despesas_rs, resumoFinanceiro.resultado_rs, resumoFinanceiro.margem_pct]
        .every((valor) => valor === null || (typeof valor === "string" && /^-?\d+\.\d{2}$/.test(valor)))
    ) {
      contextoOperacional.financeiro = {
        ...contextoOperacional.financeiro,
        status: "disponivel",
        resumo: resumoFinanceiro,
      };
    }

    return NextResponse.json({
      resposta: data.resposta,
      metadata: data.metadata ?? null,
      ...(data.calculo_brcorte ? { calculo_brcorte: data.calculo_brcorte } : {}),
      ...(data.calculo_brcorte && contextoOperacional ? { contexto_operacional: contextoOperacional } : {}),
    }, contextoOperacional ? { headers: { "Cache-Control": "private, no-store" } } : undefined);
  } catch (error) {
    const aborted =
      error instanceof Error &&
      error.name === "AbortError";

    if (aborted) {
      return NextResponse.json(
        { error: "A NURA demorou muito. Tente novamente." },
        { status: 504 }
      );
    }

    console.error("[NURA][API]", error);

    return NextResponse.json(
      { error: "Não foi possível consultar o motor NURA." },
      { status: 500 }
    );
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}
