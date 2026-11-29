// =========================================================
// PECUARIATECH — SESSÃO ADMINISTRATIVA
// Fonte única de autorização: requireAdminMaster()
// =========================================================

import { createSupabaseServer } from "@/app/lib/supabase-server";
import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";

export type AdminSession = {
  is_admin: boolean;
  role?: string;
  email?: string;
};

export async function getAdminSession(): Promise<AdminSession> {
  try {
    const authorization = await requireAdminMaster();

    if (!authorization.authorized) {
      return { is_admin: false };
    }

    const supabase = await createSupabaseServer();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user || user.id !== authorization.userId) {
      console.error(
        "[ADMIN_SESSION] Sessão divergente da autorização central."
      );
      return { is_admin: false };
    }

    return {
      is_admin: true,
      role: "master",
      email: user.email,
    };
  } catch (error) {
    console.error("[ADMIN_SESSION] Erro:", error);
    return { is_admin: false };
  }
}