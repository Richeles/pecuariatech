// PECUARIATECH — AUTORIZAÇÃO OPERACIONAL
// ESR + MPVEC
// Admin Master > RTV > Produtor
// Fonte administrativa única: requireAdminMaster()
// Falha de autorização nunca concede acesso.

import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";
import { createSSRClient } from "@/app/lib/supabase/server";

export type OperationalAccessResult =
  | {
      allowed: true;
      actor: "admin_master" | "non_rtv";
      userId: string;
    }
  | {
      allowed: false;
      status: 401 | 403 | 503;
      reason: string;
    };

export async function requireNonRtvOperationalAccess(): Promise<OperationalAccessResult> {
  try {
    // 1. Identidade autenticada.
    const supabase = await createSSRClient();

    const {
      data: authData,
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !authData.user) {
      return {
        allowed: false,
        status: 401,
        reason: "authentication_required",
      };
    }

    const userId = authData.user.id;

    // 2. Admin Master tem precedência sobre qualquer vínculo RTV.
    // A fonte oficial verifica role master e ativo = true.
    const admin = await requireAdminMaster();

    if (admin.authorized) {
      return {
        allowed: true,
        actor: "admin_master",
        userId: admin.userId,
      };
    }

    // 3. Somente a resposta 403 significa que o usuário
    // foi consultado e não possui autorização Master.
    // Falha técnica nunca libera acesso operacional.
    if (admin.status !== 403) {
      return {
        allowed: false,
        status: 503,
        reason: "admin_authorization_unavailable",
      };
    }

    // 4. Identificar RTV, incluindo vínculos inativos.
    const {
      data: rtv,
      error: rtvError,
    } = await supabase
      .from("rtv_colaboradores")
      .select("id,ativo")
      .eq("user_id", userId)
      .maybeSingle();

    if (rtvError) {
      console.error(
        "[RTV][OPERATIONAL_GUARD] Falha na consulta:",
        rtvError.code
      );

      return {
        allowed: false,
        status: 503,
        reason: "rtv_classification_unavailable",
      };
    }

    // 5. Usuário sem vínculo RTV: produtor comum.
    if (!rtv) {
      return {
        allowed: true,
        actor: "non_rtv",
        userId,
      };
    }

    // 6. RTV nunca acessa módulos operacionais.
    return {
      allowed: false,
      status: 403,
      reason: rtv.ativo
        ? "rtv_operational_access_denied"
        : "inactive_rtv_operational_access_denied",
    };

  } catch (error) {
    console.error(
      "[RTV][OPERATIONAL_GUARD] Falha crítica:",
      error
    );

    return {
      allowed: false,
      status: 503,
      reason: "authorization_unavailable",
    };
  }
}