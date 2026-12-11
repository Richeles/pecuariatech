"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function RtvAdminEntry() {
  const pathname = usePathname();
  const lang = pathname.startsWith("/es/") ? "es" : "pt";

  return (
    <section className="overflow-hidden rounded-[28px] border border-[#6e9277] bg-[#cbd9cf] shadow-sm">
      <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex min-w-0 items-start gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#88a28e] bg-[#dce7dc] text-2xl" aria-hidden="true">
            👥
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#28553b]">
              Expansão comercial
            </p>
            <h2 className="mt-1 text-xl font-black tracking-tight text-[#102d1e] sm:text-2xl">
              Equipe Comercial RTV
            </h2>
            <p className="mt-1 max-w-3xl text-sm leading-relaxed text-[#294a35]">
              Gerencie colaboradores, carteiras de produtores, atribuições comerciais e comissões em um painel próprio.
            </p>
          </div>
        </div>

        <Link
          href={`/dashboard/admin/rtv?lang=${lang}`}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#102c20] px-5 py-3 text-sm font-black text-white shadow-sm transition hover:bg-[#1d4931] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2f7950] focus-visible:ring-offset-2"
        >
          Abrir painel RTV <span aria-hidden="true">→</span>
        </Link>
      </div>
    </section>
  );
}
