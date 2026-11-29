"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function RtvAdminEntry() {
  const pathname = usePathname();
  const lang = pathname.startsWith("/es/") ? "es" : "pt";

  return (
    <section className="rounded-3xl border border-[#dbe7de] bg-white p-8 shadow-sm">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="text-xs font-black uppercase tracking-[0.18em] text-[#398052]">
            Expansão comercial
          </div>
          <h2 className="mt-2 text-2xl font-black text-[#173222]">
            Equipe Comercial RTV
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#557564]">
            Cadastro de colaboradores, atribuição de produtores, acompanhamento de atividades e vínculo de vendas às assinaturas oficiais.
          </p>
        </div>
        <Link
          href={`/${lang}/dashboard/admin/rtv`}
          className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-xl bg-[#173222] px-6 py-3 text-sm font-bold text-white transition hover:bg-[#28553b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4f9b68]"
        >
          Gerenciar equipe RTV
        </Link>
      </div>
    </section>
  );
}
