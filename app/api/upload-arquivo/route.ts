import { NextRequest, NextResponse } from "next/server";
import { createHmac, randomUUID } from "node:crypto";
import { LIMITE_ARQUIVO_NURA } from "@/app/lib/limite-upload-nura";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { getStatusPlanoSSR } from "@/app/lib/getStatusPlanoSSR";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TIMEOUT_MS = 60000;
const ORIGENS_UPLOAD = new Set(["https://www.pecuariatech.com", "https://pecuariatech.com"]);
const TEMPO_AUTORIZACAO_SEGUNDOS = 120;

const PYTHON_API_URL =
  process.env.PYTHON_API_URL ||
  "https://pecuariatech-motor-pi.onrender.com";

const TIPOS_PERMITIDOS = new Set([
  "auto",
  "financeiro",
  "rebanho",
  "pastagem",
  "engorda",
  "previa_nura_nutricao",
  "previa_nura_rebanho",
]);

export async function POST(req: NextRequest) {
  const requestId = randomUUID().slice(0, 8);
  const startedAt = Date.now();
  let previaNura = false;

  try {
    // Z: identidade e classificação RTV vêm do servidor, nunca do FormData.
    const operationalAccess = await requireNonRtvOperationalAccess();

    if (operationalAccess.allowed === false) {
      return NextResponse.json(
        { error: operationalAccess.reason },
        { status: operationalAccess.status }
      );
    }

    // Y: plano e benefícios vêm do status central, incluindo
    // assinatura paga, concessão gratuita, desconto e trial.
    const status = await getStatusPlanoSSR(req);

    if (status.degraded) {
      return NextResponse.json(
        { error: "Não foi possível validar os benefícios do plano." },
        { status: 503 }
      );
    }

    if (!status.ativo) {
      return NextResponse.json(
        { error: "Assinatura, concessão ou trial ativo necessário." },
        { status: 401 }
      );
    }

    // Segredo interno compartilhado somente entre Vercel e Motor π.
    // Mantém a chave atual do importador e compatibilidade com o eixo ESR.
    const internalToken =
      process.env.MOTOR_PI_INTERNAL_TOKEN?.trim() ||
      process.env.ESR_INTERNAL_TOKEN?.trim();

    if (!internalToken) {
      console.error("[UPLOAD][CONFIG]", "internal_runtime_token_missing");
      return NextResponse.json(
        { error: "Integração segura com o Motor π não configurada." },
        { status: 503 }
      );
    }

    let pythonBase: URL;
    try {
      pythonBase = new URL(PYTHON_API_URL);
    } catch {
      return NextResponse.json(
        { error: "PYTHON_API_URL inválida." },
        { status: 503 }
      );
    }

    if (
      pythonBase.search ||
      pythonBase.hash ||
      (process.env.NODE_ENV === "production" &&
        pythonBase.protocol !== "https:")
    ) {
      return NextResponse.json(
        { error: "Configure PYTHON_API_URL com HTTPS e sem parâmetros adicionais." },
        { status: 503 }
      );
    }

    const uploadDireto = req.headers.get("content-type")?.startsWith("application/json") === true;
    const autorizacao = uploadDireto ? await req.json() : null;
    const formData = uploadDireto ? null : await req.formData();
    const fileValue = formData?.get("file");
    const file =
      fileValue && typeof fileValue !== "string"
        ? (fileValue as File)
        : null;
    const tipo = String(autorizacao?.tipo ?? formData?.get("tipo") ?? "auto")
      .trim()
      .toLowerCase();

    previaNura = tipo === "previa_nura_nutricao" || tipo === "previa_nura_rebanho";

    if (!uploadDireto && !file) {
      return NextResponse.json(
        { error: "Arquivo não enviado." },
        { status: 400 }
      );
    }

    if (!TIPOS_PERMITIDOS.has(tipo)) {
      return NextResponse.json(
        { error: "Tipo de importação inválido." },
        { status: 400 }
      );
    }

    // Gate explícito por domínio. Em modo "auto", o Motor π identifica o módulo
    // e o PersistenceMotor revalida o benefício antes de qualquer INSERT.
    const beneficioPorTipo: Record<string, string> = {
      financeiro: "financeiro",
      rebanho: "rebanho",
      pastagem: "pastagem",
      engorda: "engorda_base",
      previa_nura_nutricao: "engorda_ultra",
      previa_nura_rebanho: "rebanho",
    };
    const beneficioRequerido = beneficioPorTipo[tipo];

    if (
      beneficioRequerido &&
      status.beneficios[beneficioRequerido as keyof typeof status.beneficios] !== true
    ) {
      return NextResponse.json(
        { error: `O plano atual não inclui importação para o módulo ${tipo}.` },
        { status: 403 }
      );
    }

    const endpoint = `${pythonBase.toString().replace(/\/+$/, "")}/api/importar/arquivo`;
    if (uploadDireto) {
      const origin = req.headers.get("origin");
      const tamanho = autorizacao?.tamanho;
      if (!origin || !ORIGENS_UPLOAD.has(origin) || tipo === "auto") {
        return NextResponse.json({ error: "Envio direto indisponível para esta importação." }, { status: 403 });
      }
      if (!Number.isSafeInteger(tamanho) || tamanho <= 0 || tamanho > LIMITE_ARQUIVO_NURA) {
        return NextResponse.json({ error: "Selecione um arquivo de até 50 MB." }, { status: 413 });
      }

      // Only the authorized module, owner, origin and byte count are in scope.
      const payload = Buffer.from(JSON.stringify({
        origin, tamanho, tipo, user_id: operationalAccess.userId,
        plano: status.plano, beneficios: status.beneficios, nivel: status.nivel,
        exp: Math.floor(Date.now() / 1000) + TEMPO_AUTORIZACAO_SEGUNDOS,
      })).toString("base64url");
      const signature = createHmac("sha256", internalToken).update(`nura-upload-v1.${payload}`).digest("base64url");
      return NextResponse.json({ url: endpoint, autorizacao: `${payload}.${signature}` }, {
        headers: { "Cache-Control": "private, no-store" },
      });
    }

    if (!file || file.size <= 0) {
      return NextResponse.json(
        { error: "Arquivo vazio." },
        { status: 400 }
      );
    }

    if (file.size > LIMITE_ARQUIVO_NURA) {
      return NextResponse.json(
        { error: "Arquivo excede o limite de 50 MB." },
        { status: 413 }
      );
    }

    const pythonForm = new FormData();
    pythonForm.append("file", file, file.name);
    pythonForm.append("tipo", tipo);

    // Identidade e autorização sempre determinadas no servidor.
    pythonForm.append("user_id", operationalAccess.userId);
    pythonForm.append("plano", status.plano);
    pythonForm.append("beneficios", JSON.stringify(status.beneficios));
    pythonForm.append("nivel", String(status.nivel));

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "X-Pi-Internal-Token": internalToken,
          Accept: "application/json",
        },
        body: pythonForm,
        signal: controller.signal,
        cache: "no-store",
      });
    } finally {
      clearTimeout(timeout);
    }

    const responseText = await response.text();
    let payload: any;

    try {
      payload = JSON.parse(responseText);
    } catch {
      payload = { detail: responseText.slice(0, 500) };
    }

    if (previaNura) {
      if (!response.ok) {
        const error = response.status === 400 && payload?.error === "Tipo de importação inválido."
          ? "A leitura de documentos da NURA ainda não está disponível no Motor π."
          : typeof payload?.error === "string" ? payload.error : "Falha na leitura do documento.";
        return NextResponse.json({ error }, {
          status: response.status,
          headers: { "Cache-Control": "private, no-store" },
        });
      }
      if (payload?.modo !== "previa_nura" || !Array.isArray(payload.tabelas) || !Array.isArray(payload.linhas)) {
        return NextResponse.json({ error: "Prévia do documento indisponível." }, { status: 502 });
      }
      return NextResponse.json({ tabelas: payload.tabelas, linhas: payload.linhas }, {
        headers: { "Cache-Control": "private, no-store" },
      });
    }

    if (!response.ok) {
      const statusCode =
        response.status >= 400 && response.status <= 599
          ? response.status
          : 502;

      return NextResponse.json(
        {
          error:
            payload.error ??
            payload.detail ??
            "Falha no processamento do Motor π.",
          status: payload.status ?? "failed",
          module: payload.module ?? null,
          avisos_normalizacao: Array.isArray(payload.avisos_normalizacao)
            ? payload.avisos_normalizacao
            : [],
          erros_validacao: [
            ...(Array.isArray(payload.erros_validacao) ? payload.erros_validacao : []),
            ...(typeof payload.persistence_block_reason === "string" && payload.persistence_block_reason.trim()
              ? [payload.persistence_block_reason]
              : []),
          ],
          abas: Array.isArray(payload.abas)
            ? payload.abas.map((aba: any) => ({
                aba: String(aba.aba ?? "Aba"),
                modulo: String(aba.modulo ?? "unknown"),
                linhas_extraidas: Number(aba.linhas_extraidas ?? 0),
                normalizados: Number(aba.normalizados ?? 0),
                inseridos: Number(aba.inseridos ?? 0),
                novos_confirmados: Number(aba.novos_confirmados ?? 0),
                ja_existiam: Number(aba.ja_existiam ?? 0),
                erros: Number(aba.erros ?? 0),
                persistence_status: String(aba.persistence_status ?? "unknown"),
                avisos: Array.isArray(aba.avisos) ? aba.avisos : [],
                erros_validacao: Array.isArray(aba.erros_validacao) ? aba.erros_validacao : [],
              }))
            : [],
          planilhas_encontradas: Number(payload.planilhas_encontradas ?? 0),
          planilhas_processadas: Number(payload.planilhas_processadas ?? 0),
          modulo_importado: payload.modulo_importado ?? null,
          modulos_importados: Array.isArray(payload.modulos_importados) ? payload.modulos_importados : [],
          inseridos: Number(payload.inseridos ?? 0),
          novos_confirmados: Number(payload.novos_confirmados ?? 0),
          ja_existiam: Number(payload.ja_existiam ?? 0),
          possivelmente_persistido: payload.possibly_persisted === true,
          reenvio_automatico: payload.reenvio_automatico === true,
          erros: Number(payload.erros ?? 0),
          trace_id: payload.trace_id ?? null,
          request_id: requestId,
        },
        { status: statusCode }
      );
    }

    console.info("[UPLOAD][OK]", {
      request_id: requestId,
      elapsed_ms: Date.now() - startedAt,
      trace_id: payload.trace_id ?? null,
    });

    return NextResponse.json(payload, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    const aborted =
      error instanceof Error && error.name === "AbortError";

    if (aborted && previaNura) {
      return NextResponse.json({ error: "A leitura do documento excedeu o tempo limite." }, { status: 504 });
    }

    if (aborted) {
      return NextResponse.json(
        {
          error: "Tempo limite excedido. O Motor π pode ter persistido parte do arquivo; confira o módulo antes de reenviar.",
          status: "unknown",
          possibly_persisted: true,
          reenvio_automatico: false,
          request_id: requestId,
        },
        { status: 504 }
      );
    }

    console.error("[UPLOAD][ERROR]", {
      request_id: requestId,
      message: error instanceof Error ? error.message : "unknown_error",
    });

    return NextResponse.json(
      { error: "Não foi possível concluir a importação." },
      { status: 500 }
    );
  }
}
