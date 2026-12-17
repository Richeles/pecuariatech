import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";

export function ambientePilotoPermitido() {
  if (process.env.PILOTO_B2_ENABLED !== "1") return false;
  const producao = process.env.VERCEL_ENV === "production";
  const ref = producao ? process.env.PILOTO_B2_PROD_REF : process.env.PILOTO_B2_SUPABASE_TEST_REF;
  if (producao && (ref !== "kpzzekflqpoeccnqfkng" || process.env.PILOTO_B2_BUCKET !== "pecuariatech-importacoes"
    || process.env.PILOTO_B2_REGION !== "us-east-005")) return false;
  if (!producao && ref === "kpzzekflqpoeccnqfkng") return false;
  return !!ref && /^[a-z0-9]{20}$/.test(ref)
    && process.env.NEXT_PUBLIC_SUPABASE_URL === `https://${ref}.supabase.co`
    // SSR, Admin Master e a API de reservas usam NEXT_PUBLIC_SUPABASE_URL.
    && (producao || !process.env.SUPABASE_URL || process.env.SUPABASE_URL === process.env.NEXT_PUBLIC_SUPABASE_URL);
}

export async function autorizarPilotoArmazenamento() {
  if (!ambientePilotoPermitido()) {
    return { allowed: false, status: 404 } as const;
  }
  const acesso = await requireNonRtvOperationalAccess();
  if (acesso.allowed === false) return acesso;
  if (acesso.actor === "admin_master") return acesso;

  // Não reutilizar uma lista de Preview na implantação pública.
  if (process.env.VERCEL_ENV === "production" && process.env.PILOTO_B2_LIBERAR_PROD !== "1") {
    return { allowed: false, status: 404 } as const;
  }
  const titulares = process.env.PILOTO_B2_TITULARES?.split(",").map(id => id.trim().toLowerCase());
  if (process.env.PILOTO_B2_PRODUTORES_ENABLED !== "1" || !titulares?.includes(acesso.userId.toLowerCase())) {
    return { allowed: false, status: 404 } as const;
  }
  return acesso;
}
