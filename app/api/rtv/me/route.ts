import { NextResponse } from "next/server";
import { getRtvContext } from "@/app/api/rtv/_lib/context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const result = await getRtvContext();

  if ("error" in result) {
    return NextResponse.json(
      { is_rtv: false, reason: result.error },
      { status: result.status, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  return NextResponse.json(
    { is_rtv: true, nome: result.context.rtv.nome },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
