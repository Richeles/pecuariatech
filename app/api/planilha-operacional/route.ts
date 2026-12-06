import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Endpoint legado desativado.
 *
 * O fluxo anterior aceitava user_id informado pelo navegador e fazia INSERT
 * direto em tabelas genéricas com Service Role. A Planilha Operacional agora
 * usa exclusivamente /api/upload-arquivo, que valida a sessão, o Plan Gate
 * e encaminha o arquivo ao Motor π com autenticação servidor-servidor.
 */
export async function POST() {
  return NextResponse.json(
    {
      error: "legacy_import_disabled",
      message: "Use a Planilha Operacional Inteligente. O envio direto foi desativado.",
      endpoint: "/api/upload-arquivo",
    },
    {
      status: 410,
      headers: {
        "Cache-Control": "private, no-store, no-cache",
      },
    }
  );
}
