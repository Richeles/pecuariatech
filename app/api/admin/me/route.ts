import { NextResponse } from "next/server";
import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const authorization = await requireAdminMaster();

    if (!authorization.authorized) {
      return NextResponse.json(
        {
          is_admin: false,
          reason:
            authorization.status === 401
              ? "no_session"
              : authorization.status === 403
                ? "not_admin"
                : "admin_lookup_failed",
        },
        {
          status: authorization.status,
          headers: { "Cache-Control": "private, no-store" },
        }
      );
    }

    return NextResponse.json(
      {
        is_admin: true,
        role: "master",
      },
      {
        status: 200,
        headers: { "Cache-Control": "private, no-store" },
      }
    );
  } catch (error) {
    console.error("[ADMIN_ME] Falha na autorização:", error);

    return NextResponse.json(
      { is_admin: false, reason: "internal_error" },
      {
        status: 500,
        headers: { "Cache-Control": "private, no-store" },
      }
    );
  }
}