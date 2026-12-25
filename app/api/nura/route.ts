import { requireNonRtvOperationalAccess } from "../_lib/requireNonRtvOperationalAccess";
import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServer } from "../../lib/supabase-server";
import { requireBenefitSSR } from "../../lib/getStatusPlanoSSR";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const REQUEST_TIMEOUT_MS = 120000;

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

    const actor = await requireNonRtvOperationalAccess();
    if ("reason" in actor) return NextResponse.json({error:actor.reason},{status:actor.status});
    if (actor.userId !== user.id) return NextResponse.json({error:"identity_mismatch"},{status:403});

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
    let calculoBrCorte = body.calculo_brcorte;
    let forage: {ndt_percent:number; proteina_bruta_percent:number} | null = null;
    if (body.brcorte_lote_id !== undefined) {
      const id = body.brcorte_lote_id;
      if (typeof id !== "string" || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) ||
          calculoBrCorte !== undefined || body.eficiencia_medida !== undefined || body.contexto_zootecnico !== undefined) {
        return NextResponse.json({error:"Informe apenas o lote para o cálculo."},{status:400});
      }
      const today = new Date().toISOString().slice(0,10);
      const {data:sheet,error} = await supabase.from("engorda_fichas_zootecnicas")
        .select("raca_grupo_genetico,categoria_sexual,sistema_producao,peso_medio_kg,gmd_desejado_kg_dia,forragem_analise_id,data_referencia")
        .eq("user_id",user.id).eq("engorda_id",id).lte("data_referencia",today)
        .order("data_referencia",{ascending:false}).limit(1).maybeSingle();
      if (error || !sheet) return NextResponse.json({error:"Ficha zootécnica indisponível."},{status:error ? 503 : 422});
      calculoBrCorte = {grupo_genetico:sheet.raca_grupo_genetico,classe_sexual:sheet.categoria_sexual,
        sistema_producao:sheet.sistema_producao,peso_corporal_kg:sheet.peso_medio_kg,gmd_kg_dia:sheet.gmd_desejado_kg_dia};
      if (sheet.forragem_analise_id) {
        const lab = await supabase.from("nutricao_analises").select("ndt_percent,proteina_bruta_percent")
          .eq("owner_id",user.id).eq("engorda_id",id).eq("id",sheet.forragem_analise_id)
          .eq("status_validacao","validado").eq("base_materia","materia_seca")
          .eq("origem_dado","laboratorio").lte("data_analise",sheet.data_referencia).maybeSingle();
        if (!lab.error && lab.data && Number.isFinite(lab.data.ndt_percent) &&
            Number.isFinite(lab.data.proteina_bruta_percent)) forage = lab.data;
      }
    }
    const contexto = body.contexto_zootecnico;
    const eficiencia = body.eficiencia_medida;
    if (eficiencia !== undefined) {
      const campos = ["consumo_ms_kg", "animal_dias", "ganho_kg", "custo_alimentar_rs", "cobertura_integral"];
      if (!eficiencia || typeof eficiencia !== "object" || Array.isArray(eficiencia) ||
          contexto !== undefined || calculoBrCorte !== undefined ||
          Object.keys(eficiencia).length !== campos.length ||
          !campos.every(c => Object.prototype.hasOwnProperty.call(eficiencia, c)) ||
          !["consumo_ms_kg", "animal_dias", "ganho_kg"].every(c => typeof eficiencia[c] === "number" && Number.isFinite(eficiencia[c])) ||
          !(eficiencia.custo_alimentar_rs === null || (typeof eficiencia.custo_alimentar_rs === "number" && Number.isFinite(eficiencia.custo_alimentar_rs))) ||
          eficiencia.cobertura_integral !== true) {
        return NextResponse.json({ error: "Medições nutricionais inválidas ou incompletas." }, { status: 400 });
      }
    }
    if (contexto !== undefined && (
      typeof contexto !== "string" || contexto.length > 8500 ||
      !contexto.startsWith("[NURA_DOMAIN: NUTRICAO_BOVINOS]\n") ||
      calculoBrCorte !== undefined
    )) {
      return NextResponse.json({ error: "Contexto zootécnico inválido." }, { status: 400 });
    }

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
          ...(eficiencia !== undefined ? { eficiencia_medida: eficiencia } : {}),
          fazenda_id: user.id,
          user_id: user.id,
          ...(contexto !== undefined ? { contexto_zootecnico: contexto } : {}),
          ...(calculoBrCorte !== undefined ? { calculo_brcorte: calculoBrCorte } : {}),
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

    if (contexto !== undefined && data.metadata?.contexto_zootecnico !== true) {
      return NextResponse.json({ error: "Motor NURA ainda não compatível com contexto zootécnico." }, { status: 503 });
    }

    if (eficiencia !== undefined && (data.metadata?.eficiencia_medida !== true ||
        data.metadata?.llm_utilizado !== false || data.metadata?.evidencias_verificadas !== false ||
        !data.eficiencia_medida || data.eficiencia_medida.car_ou_rfi !== null)) {
      return NextResponse.json({ error: "Motor NURA ainda não compatível com eficiência medida." }, { status: 503 });
    }

    if (body.brcorte_lote_id !== undefined &&
        (!data.calculo_brcorte?.resultados || data.metadata?.llm_utilizado !== false)) {
      return NextResponse.json({error:"Motor determinístico indisponível."},{status:503});
    }
    return NextResponse.json({
      ...(body.brcorte_lote_id !== undefined ? { ficha_lote: {
        engorda_id:body.brcorte_lote_id, gmd_origem:"meta", forragem_ms:forage,
        diferenca_ndt_pontos_percentuais: forage && Number.isFinite(data.calculo_brcorte.resultados.ndt_percent_ms)
          ? forage.ndt_percent - data.calculo_brcorte.resultados.ndt_percent_ms : null,
        aviso:"Comparação da forragem com a meta da dieta. Consumo e balanço da dieta completa não verificados."
      }} : {}),
      ...(eficiencia !== undefined ? { eficiencia_medida: data.eficiencia_medida } : {}),
      resposta: data.resposta,
      metadata: data.metadata ?? null,
      ...(data.calculo_brcorte ? { calculo_brcorte: data.calculo_brcorte } : {}),
    });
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