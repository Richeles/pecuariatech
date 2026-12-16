import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";

export async function autorizarPilotoArmazenamento() {
  if (process.env.PILOTO_B2_ENABLED !== "1") {
    return { allowed: false, status: 404 } as const;
  }
  const acesso = await requireNonRtvOperationalAccess();
  if (acesso.allowed === false) return acesso;
  if (acesso.actor === "admin_master") return acesso;

  const titulares = process.env.PILOTO_B2_TITULARES?.split(",").map(id => id.trim().toLowerCase());
  if (process.env.PILOTO_B2_PRODUTORES_ENABLED !== "1" || !titulares?.includes(acesso.userId.toLowerCase())) {
    return { allowed: false, status: 404 } as const;
  }
  return acesso;
}
