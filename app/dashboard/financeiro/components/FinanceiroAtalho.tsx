"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

// Um único destino para importar. Não replica componentes, APIs nem gravações.
export default function FinanceiroAtalho({ ocultarNoPrincipal = false }: { ocultarNoPrincipal?: boolean }) {
  const pathname = usePathname() || "";
  const lang = pathname.split("/")[1];
  const base = lang === "pt" || lang === "es" ? "/" + lang : "";
  const principal = base + "/dashboard/financeiro";
  if (ocultarNoPrincipal && pathname.replace(/\/$/, "") === principal) return null;
  return <Link href={principal + "#importacao-financeira"} prefetch={false} className="inline-flex items-center rounded-xl border border-emerald-400/30 bg-[#1A3F2A] px-4 py-2 text-sm font-semibold text-emerald-200 hover:border-emerald-300 focus-visible:outline focus-visible:outline-emerald-400">{lang === "es" ? "Importar datos financieros y extractos" : "Importar dados financeiros e extratos bancários"}</Link>;
}
