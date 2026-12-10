
import { DashboardProvider } from "@/app/dashboard/DashboardContext";
import Sidebar from "@/app/dashboard/components/Sidebar";
import LanguageSwitcher from "@/app/components/i18n/LanguageSwitcher";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ReactNode } from "react";
import { getRtvContext } from "@/app/api/rtv/_lib/context";
import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";

export const dynamic = "force-dynamic";

interface DashboardLayoutProps {
  children: ReactNode;
  params: Promise<{ lang: string }>;
}

export default async function DashboardLayout({
  children,
  params,
}: DashboardLayoutProps) {
  const { lang } = await params;

  const safeLang = lang === "es" ? "es" : "pt";

  const cookieStore = await cookies();

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },

        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          } catch {
            // Server Components não podem modificar cookies.
            // A renovação e persistência da sessão ficam
            // sob responsabilidade do proxy.ts.
          }
        },
      },
    }
  );

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    redirect(`/${safeLang}/login`);
  }

  // Admin Master tem precedência sobre eventual vínculo RTV.
  const adminAuthorization = await requireAdminMaster();

  if (
    adminAuthorization.authorized === false &&
    adminAuthorization.status === 500
  ) {
    throw new Error("Falha ao validar a governança do dashboard.");
  }

  if (
    adminAuthorization.authorized === false &&
    adminAuthorization.status === 401
  ) {
    redirect(`/${safeLang}/login`);
  }

  let isRtvOnly = false;

  if (adminAuthorization.authorized === false) {
    const rtvAuthorization = await getRtvContext();

    if (rtvAuthorization.ok === true) {
      isRtvOnly = true;
    } else if (rtvAuthorization.status === 401) {
      redirect(`/${safeLang}/login`);
    } else if (
      rtvAuthorization.status === 500 ||
      rtvAuthorization.status === 503
    ) {
      throw new Error("Não foi possível validar o perfil RTV.");
    }
  }

  const dashboardContent = (
    <div className="pt-dashboard flex min-h-screen bg-[#0F2A1A]">
      <Sidebar
        lang={safeLang}
        initialIsRtv={isRtvOnly}
        initialIsAdmin={adminAuthorization.authorized === true}
      />

      <main className="min-w-0 w-full flex-1 overflow-x-hidden overflow-y-auto px-3 pb-6 pt-20 sm:px-4 sm:pb-8 lg:px-8 lg:pt-8">
        <div className="flex justify-end mb-4">
          <LanguageSwitcher />
        </div>

        {children}
      </main>
    </div>
  );

  // RTV não inicializa o contexto que consulta o dashboard executivo.
  // Produtores e Admin Master mantêm o DashboardProvider original.
  return isRtvOnly
    ? dashboardContent
    : <DashboardProvider>{dashboardContent}</DashboardProvider>;
}
