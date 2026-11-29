import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";

export type AdminRtvContext =
  | { ok: true; userId: string; service: SupabaseClient }
  | { ok: false; response: NextResponse };

export async function getAdminRtvContext(): Promise<AdminRtvContext> {
  const authorization = await requireAdminMaster();

  if (!authorization.authorized) {
    const status = authorization.status;
    return {
      ok: false,
      response: NextResponse.json(
        { error: status === 401 ? "no_session" : status === 403 ? "not_admin_master" : "admin_authorization_failed" },
        { status, headers: { "Cache-Control": "private, no-store" } }
      ),
    };
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "supabase_server_config_missing" },
        { status: 500, headers: { "Cache-Control": "private, no-store" } }
      ),
    };
  }

  const service = createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  return { ok: true, userId: authorization.userId, service };
}

export function rtvJsonError(error: string, status: number) {
  return NextResponse.json(
    { error },
    { status, headers: { "Cache-Control": "private, no-store" } }
  );
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function listAuthUsers(service: SupabaseClient) {
  const perPage = 1000;
  const users: Array<{ id: string; email?: string; created_at: string }> = [];

  for (let page = 1; page <= 1000; page += 1) {
    const { data, error } = await service.auth.admin.listUsers({ page, perPage });
    if (error) throw error;
    users.push(...data.users);
    if (data.users.length < perPage) return users;
  }

  throw new Error("auth_user_pagination_limit_exceeded");
}
