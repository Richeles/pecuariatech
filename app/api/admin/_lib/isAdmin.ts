// =========================================================
// PECUARIATECH — COMPATIBILIDADE ADMIN MASTER
// Fonte única de autorização: requireAdminMaster()
// =========================================================

import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";

export async function isAdminMaster(): Promise<boolean> {
  try {
    const authorization = await requireAdminMaster();
    return authorization.authorized === true;
  } catch (error) {
    console.error("[ESR][ADMIN_AUTH] Falha:", error);
    return false;
  }
}