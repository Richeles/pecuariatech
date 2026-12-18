import Link from "next/link";
import RtvAdminEntry from "@/app/dashboard/admin/rtv/RtvAdminEntry";
import { getAdminSession } from "@/app/services/admin/getAdminSession";

export const dynamic = "force-dynamic";

export default async function AdminPage({ params }: { params: Promise<{ lang?: string }> }) {
  const lang = (await params)?.lang === "es" ? "es" : "pt";
  const admin = await getAdminSession();

  if (!admin.is_admin) {
    return (
      <main className="mx-auto max-w-4xl p-8">
        <section className="rounded-3xl border border-red-200 bg-red-50 p-8">
          <h1 className="text-2xl font-black text-red-800">Acesso restrito</h1>
          <p className="mt-3 text-sm leading-relaxed text-red-700">
            Esta área exige credenciais administrativas válidas.
          </p>
        </section>
      </main>
    );
  }

  const shortcuts = [
    {
      href: "/pt/dashboard/admin/cooperativas",
      icon: "🤝",
      title: "Cooperativas",
      description: "Pacotes Dominus, cobranças e vagas patrocinadas.",
    },
    {
      href: "/dashboard/admin/nura#governance",
      icon: "⚙️",
      title: "Governança SaaS",
      description: "Planos, permissões e controle da plataforma.",
    },
    {
      href: "/dashboard/admin/promocoes",
      icon: "🏷️",
      title: "Cupons & Promoções",
      description: "Campanhas, descontos e concessões.",
    },
    {
      href: "/dashboard/admin/nura#sources-audit",
      icon: "🛡️",
      title: "Auditoria Operacional",
      description: "Integridade das fontes e evidências operacionais.",
    },
    ...(process.env.VERCEL_ENV === "preview" || process.env.NEXT_PUBLIC_NURA_EDUCADORA === "1" ? [{
      href: `/${lang}/nura-audiovisual`,
      icon: "▶",
      title: "NURA Audiovisual",
      description: "Aulas, prévias dos planos e estúdio. Abre em outra aba.",
    }] : []),
    {
      href: "/dashboard/admin/nura",
      icon: "🧠",
      title: "NURA Executiva 360°",
      description: "Controladoria e inteligência empresarial.",
    },
  ];

  return (
    <main className="mx-auto max-w-[1320px] space-y-5 px-4 py-6 sm:px-6 lg:px-8">
      <header className="relative overflow-hidden rounded-[28px] border border-[#527b60] bg-[radial-gradient(circle_at_85%_15%,rgba(73,145,101,0.38),transparent_34%),linear-gradient(120deg,#102b20_0%,#18452f_55%,#24583d_100%)] px-6 py-6 text-white shadow-[0_18px_55px_-35px_rgba(16,44,32,0.65)] sm:px-8">
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.2em] text-white">
              <span aria-hidden="true">●</span> Runtime Master
            </span>
            <h1 className="mt-3 text-3xl font-black tracking-tight text-white sm:text-4xl">
              Painel Master
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#e3f1e6]">
              Governança central do runtime operacional PecuariaTech.
            </p>
          </div>

          <div className="min-w-[190px] rounded-2xl border border-white/20 bg-[#0c281b]/45 px-5 py-4 backdrop-blur">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#c7e4ce]">
              Perfil administrativo
            </p>
            <p className="mt-1 text-xl font-black text-white">{admin.role}</p>
            <p className="mt-1 break-all text-xs font-medium text-[#e3f1e6]">
              {admin.email}
            </p>
          </div>
        </div>
      </header>

      <section aria-label="Acessos administrativos" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {shortcuts.map((item) => (
          <Link
            key={item.title}
            id={item.title === "NURA Audiovisual" ? "educadora" : undefined}
            {...(item.title === "NURA Audiovisual" ? {prefetch:false, target:"_blank", rel:"noopener noreferrer"} : {})}
            href={item.href}
            className="group flex min-h-[112px] items-center gap-3 rounded-2xl border border-[#8da995] bg-[#d1ddd3] px-4 py-4 shadow-sm transition hover:-translate-y-0.5 hover:border-[#477b58] hover:bg-[#dbe7dd] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2f7950] focus-visible:ring-offset-2"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#a5b9a9] bg-[#e2ebe3] text-lg">
              {item.icon}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-black leading-snug text-[#102d1e]">
                {item.title}
              </span>
              <span className="mt-1 block text-xs leading-relaxed text-[#304f3a]">
                {item.description}
              </span>
            </span>
            <span aria-hidden="true" className="shrink-0 text-lg font-bold text-[#28553b] transition group-hover:translate-x-0.5">
              →
            </span>
          </Link>
        ))}
      </section>

      <Link href="/pt/meat-intelligence" className="block rounded-2xl border border-emerald-700 bg-[#173828] p-5 font-bold text-emerald-50">
        Abrir Meat Intelligence
      </Link>
      <RtvAdminEntry />
    </main>
  );
}
