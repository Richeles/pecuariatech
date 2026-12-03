"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { getModulesForPlan } from "@/app/lib/planos";
import UpgradePlano from "./UpgradePlano";

const pecuariaTheme = {
  sidebar: {
    background: "bg-[#0F2A1A]",
    text: "text-white",
    active: "bg-[#1A3F2A] text-[#34D399]",
  },
};

const allItems = [
  { labelPT: "Dashboard", labelES: "Panel", href: "", icon: "🏠" },
  { labelPT: "Financeiro", labelES: "Finanzas", href: "/financeiro", icon: "💰" },
  { labelPT: "Rebanho", labelES: "Ganado", href: "/rebanho", icon: "🐄" },
  { labelPT: "Pastagem", labelES: "Pastura", href: "/pastagem", icon: "🌱" },
  { labelPT: "CFO Inteligente", labelES: "CFO Inteligente", href: "/cfo", icon: "🧠" },
  { labelPT: "Engorda", labelES: "Engorde", href: "/engorda", icon: "⚡" },
  { labelPT: "Planilha Operacional", labelES: "Hoja de Cálculo", href: "/planilha-operacional", icon: "📊" },
  { labelPT: "Linha do Tempo", labelES: "Línea de Tiempo", href: "/linha-do-tempo", icon: "⏳" },
  // NURA Diretoria: acesso administrativo exclusivo no bloco abaixo.
  { labelPT: "Planos", labelES: "Planes", href: "/assinatura/plano", icon: "🔒" },
];

export default function Sidebar({
  lang = "pt",
  initialIsRtv = false,
  initialIsAdmin = false,
}: {
  lang?: "pt" | "es";
  initialIsRtv?: boolean;
  initialIsAdmin?: boolean;
}) {
  const pathname = usePathname();
  const [plano, setPlano] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(initialIsAdmin);
  const [isRtv, setIsRtv] = useState(initialIsRtv);
  const [loading, setLoading] = useState(true);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    async function fetchPlano() {
      try {
        const res = await fetch("/api/assinaturas/status");
        const data = await res.json();
        console.log("[Sidebar] Plano via API:", data?.plano);
        setPlano(data?.plano || "basico");
      } catch (e) {
        console.error("[Sidebar] Erro ao buscar plano:", e);
        setPlano("basico");
      }
      setLoading(false);
    }
    fetchPlano();
  }, []);

  useEffect(() => {
    let mounted = true;

    async function verificarAdminMaster() {
      try {
        const response = await fetch("/api/admin/me", {
          method: "GET",
          cache: "no-store",
          credentials: "same-origin",
          headers: { Accept: "application/json" },
        });

        const data = await response.json();

        if (mounted) {
          setIsAdmin(
            response.ok &&
            data.is_admin === true &&
            data.role === "master"
          );
        }
      } catch (error) {
        if (mounted) {
          setIsAdmin(false);
          console.error("[SIDEBAR][ADMIN_MASTER]", error);
        }
      }
    }

    void verificarAdminMaster();

    return () => {
      mounted = false;
    };
  }, []);
  useEffect(() => {
    let mounted = true;

    // O layout já validou o Admin Master no servidor.
    // Não consultar o endpoint RTV para uma identidade administrativa,
    // evitando um 403 esperado e desnecessário no navegador.
    if (initialIsAdmin) {
      setIsRtv(false);
      return () => {
        mounted = false;
      };
    }

    async function verificarRTV() {
      try {
        const response = await fetch("/api/rtv/me", {
          method: "GET",
          cache: "no-store",
          credentials: "same-origin",
          headers: { Accept: "application/json" },
        });
        const data = await response.json();
        if (mounted) setIsRtv(response.ok && data.is_rtv === true);
      } catch {
        if (mounted) setIsRtv(false);
      }
    }

    void verificarRTV();
    return () => {
      mounted = false;
    };
  }, [initialIsAdmin]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);
  const allowedModules = loading ? [] : getModulesForPlan(plano);

  const filteredItems = isRtv && !isAdmin
    ? []
    : allItems.filter((item) => {
        // Regra comercial original preservada para produtores.
        if (item.href === "" || item.href === "/assinatura/plano") return true;
        return allowedModules.includes(item.href);
      });

  const isDominus = plano === "dominus";

  return (
    <>
      {/* Navegação móvel: reutiliza exatamente as permissões e os módulos jÃ¡ calculados acima. */}
      <div className="fixed inset-x-0 top-0 z-50 border-b border-[#355845] bg-[#0F2A1A] shadow-lg lg:hidden">
        <div className="flex h-16 items-center justify-between gap-3 px-4">
          <div className="min-w-0">
            <p className="truncate text-lg font-black text-white">PecuariaTech</p>
            <p className="truncate text-[11px] text-[#A7F3D0]/70">
              {lang === "es" ? "Gestión inteligente" : "Gestão inteligente"}
            </p>
          </div>
          <button
            type="button"
            aria-label={mobileOpen ? (lang === "es" ? "Cerrar menú" : "Fechar menu") : (lang === "es" ? "Abrir menu" : "Abrir menu")}
            aria-expanded={mobileOpen}
            aria-controls="pecuariatech-mobile-menu"
            onClick={() => setMobileOpen((open) => !open)}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#355845] text-2xl text-white hover:bg-[#214734] focus:outline-none focus:ring-2 focus:ring-[#34D399]"
          >
            <span aria-hidden="true">{mobileOpen ? "×" : "☰"}</span>
          </button>
        </div>
        {mobileOpen && (
          <>
            <button
              type="button"
              tabIndex={-1}
              aria-label={lang === "es" ? "Cerrar menú" : "Fechar menu"}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 z-40 cursor-default bg-black/60 lg:hidden"
            />
            <div
              id="pecuariatech-mobile-menu"
              className="absolute inset-x-0 top-full z-50 max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-[#355845] bg-[#0F2A1A] px-3 pb-5 pt-3 shadow-2xl"
            >
              <div className="mb-3 rounded-xl border border-[#355845] bg-[#173126] px-4 py-3">
                <p className="text-sm font-semibold text-white">PecuariaTech</p>
                <p className="mt-1 text-xs text-[#A7F3D0]/70">
                  {loading ? (lang === "es" ? "Cargando plan..." : "Carregando plano...") : isRtv && !isAdmin ? "PERFIL: COLABORADOR RTV" : `${lang === "es" ? "Plan" : "Plano"}: ${plano || "basico"}`}
                </p>
              </div>
              <nav aria-label={lang === "es" ? "Navegación principal" : "Navegação principal"} className="space-y-2">
                {filteredItems.map((item) => {
                  const fullHref = `/${lang}/dashboard${item.href}`;
                  const active = pathname === fullHref;
                  return (
                    <Link
                      key={item.href}
                      href={fullHref}
                      prefetch={false}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setMobileOpen(false)}
                      className={`flex min-h-12 items-center gap-3 rounded-xl border px-4 py-3 transition-colors ${
                        active
                          ? `${pecuariaTheme.sidebar.active} border-[#4f9b68]`
                          : "border-transparent text-[#d7ffe5] hover:border-[#4f9b68] hover:bg-[#214734] hover:text-white"
                      }`}
                    >
                      <span className="text-lg" aria-hidden="true">{item.icon}</span>
                      <span className="font-medium">{lang === "es" ? item.labelES : item.labelPT}</span>
                    </Link>
                  );
                })}
                {isAdmin && (
                  <>
                    <Link
                      href={`/${lang}/dashboard/admin`}
                      prefetch={false}
                      aria-current={pathname === `/${lang}/dashboard/admin` ? "page" : undefined}
                      onClick={() => setMobileOpen(false)}
                      className={`flex min-h-12 items-center gap-3 rounded-xl border px-4 py-3 transition-colors ${
                        pathname === `/${lang}/dashboard/admin`
                          ? `${pecuariaTheme.sidebar.active} border-[#4f9b68]`
                          : "border-transparent text-[#d7ffe5] hover:border-[#4f9b68] hover:bg-[#214734] hover:text-white"
                      }`}
                    >
                      <span className="text-lg" aria-hidden="true">🛡️</span>
                      <span className="font-medium">Admin Master</span>
                    </Link>
                    <Link
                      href={`/${lang}/dashboard/admin/promocoes`}
                      prefetch={false}
                      aria-current={pathname === `/${lang}/dashboard/admin/promocoes` ? "page" : undefined}
                      onClick={() => setMobileOpen(false)}
                      className={`flex min-h-12 items-center gap-3 rounded-xl border px-4 py-3 transition-colors ${
                        pathname === `/${lang}/dashboard/admin/promocoes`
                          ? `${pecuariaTheme.sidebar.active} border-[#4f9b68]`
                          : "border-transparent text-[#d7ffe5] hover:border-[#4f9b68] hover:bg-[#214734] hover:text-white"
                      }`}
                    >
                      <span className="text-lg" aria-hidden="true">🎟️</span>
                      <span className="font-medium">{lang === "es" ? "Promociones y acceso gratuito" : "Promoções e gratuidade"}</span>
                    </Link>
                    <Link
                      href={`/${lang}/dashboard/admin/nura`}
                      prefetch={false}
                      aria-current={pathname === `/${lang}/dashboard/admin/nura` ? "page" : undefined}
                      onClick={() => setMobileOpen(false)}
                      className={`flex min-h-12 items-center gap-3 rounded-xl border px-4 py-3 transition-colors ${
                        pathname === `/${lang}/dashboard/admin/nura`
                          ? `${pecuariaTheme.sidebar.active} border-[#4f9b68]`
                          : "border-transparent text-[#d7ffe5] hover:border-[#4f9b68] hover:bg-[#214734] hover:text-white"
                      }`}
                    >
                      <span className="text-lg" aria-hidden="true">🧠</span>
                      <span className="font-medium">NURA Diretoria</span>
                    </Link>
                  </>
                )}
                {isRtv && !isAdmin && (
                  <Link
                    href={`/${lang}/dashboard/rtv`}
                    prefetch={false}
                    aria-current={pathname === `/${lang}/dashboard/rtv` ? "page" : undefined}
                    onClick={() => setMobileOpen(false)}
                    className={`flex min-h-12 items-center gap-3 rounded-xl border px-4 py-3 transition-colors ${
                      pathname === `/${lang}/dashboard/rtv`
                        ? `${pecuariaTheme.sidebar.active} border-[#4f9b68]`
                        : "border-transparent text-[#d7ffe5] hover:border-[#4f9b68] hover:bg-[#214734] hover:text-white"
                    }`}
                  >
                    <span className="text-lg" aria-hidden="true"><span className="inline-flex h-7 min-w-7 items-center justify-center rounded-lg bg-[#234d35] px-1.5 text-[10px] font-black tracking-wide text-[#34D399]" aria-hidden="true">RTV</span></span>
                    <span className="font-medium">Equipe RTV</span>
                  </Link>
                )}
                {isRtv && !isAdmin && (
  <Link
    href={`/${lang}/dashboard/rtv/planos`}
    prefetch={false}
    onClick={() => setMobileOpen(false)}
    className="flex min-h-12 items-center gap-3 rounded-xl border border-transparent px-4 py-3 text-[#d7ffe5] transition-colors hover:border-[#4f9b68] hover:bg-[#214734] hover:text-white"
  >
    <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-lg bg-[#234d35] px-1.5 text-[10px] font-black text-[#34D399]" aria-hidden="true">PL</span>
    <span className="font-medium">{lang === "es" ? "Catálogo de planes" : "Catálogo de Planos"}</span>
  </Link>
)}
              </nav>
              {!isDominus && !isAdmin && !isRtv && plano !== "master" && !loading && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    setShowUpgradeModal(true);
                  }}
                  className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-yellow-500/30 bg-yellow-500/10 px-4 py-3 text-sm font-bold text-yellow-300"
                >
                  <span aria-hidden="true">⬆️</span>
                  <span>Upgrade para Dominus 360°</span>
                </button>
              )}
              <div className="mt-4 rounded-xl border border-[#355845] bg-[#10251b] px-4 py-3">
                <p className="text-xs font-semibold text-[#f3fff7]">Triângulo 360 Online</p>
                <p className="mt-1 text-[11px] text-[#b7d6c2]">Y = Dados • Z = Governança • X = Experiência</p>
              </div>
            </div>
          </>
        )}
      </div>
      <aside
        className={`hidden lg:flex w-[250px] flex-col border-r border-[#355845] ${pecuariaTheme.sidebar.background} ${pecuariaTheme.sidebar.text}`}
      >
        <div className="border-b border-[#355845] p-6">
          <h1 className="text-[24px] font-black tracking-tight text-white">PecuariaTech</h1>
          <p className="mt-1 text-sm text-[#b7d6c2]">Gestão Inteligente</p>
          <p className="mt-0.5 text-[10px] text-[#b7d6c2]/60 tracking-[0.15em]">
            Prerrogativa de Simbiose Geral
          </p>
          {!loading && plano && (
            <p className="mt-1 text-[10px] text-[#34D399]/60 tracking-[0.1em] uppercase">
              {isRtv && !isAdmin ? "Perfil: Colaborador RTV" : "Plano: " + plano}
            </p>
          )}
        </div>

        <div className="p-4">
          <div className="rounded-2xl border border-[#355845] bg-[#173126] p-4 shadow-xl backdrop-blur-sm">
            <div className="flex items-center gap-2">
              <div className="h-2 w-2 rounded-full bg-[#52b788] animate-pulse" />
              <span className="text-sm font-semibold text-[#f3fff7]">IA Operacional Ativa</span>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[#b7d6c2]">
              Equação Y + Z estabilizada
            </p>
          </div>
        </div>

        <nav className="flex-1 px-4 py-6">
          <div className="space-y-2">
            {filteredItems.map((item) => {
              const fullHref = `/${lang}/dashboard${item.href}`;
              const active = pathname === fullHref;
              return (
                <Link
                  key={item.href}
                  href={fullHref}
                  prefetch={false}
                  className={`flex items-center gap-4 rounded-2xl px-4 py-3 border transition-all duration-200 ${
                    active
                      ? `${pecuariaTheme.sidebar.active} border-[#4f9b68] shadow-xl scale-[1.01]`
                      : "border-transparent text-[#d7ffe5] hover:bg-[#214734] hover:border-[#4f9b68] hover:text-white"
                  }`}
                >
                  <span className="text-lg">{item.icon}</span>
                  <span className="font-medium">
                    {lang === "es" ? item.labelES : item.labelPT}
                  </span>
                </Link>
              );
            })}
            {isAdmin && (
              <>
                <Link
                  href={`/${lang}/dashboard/admin`}
                  prefetch={false}
                  className={`flex items-center gap-4 rounded-2xl px-4 py-3 border transition-all duration-200 ${
                    pathname === `/${lang}/dashboard/admin`
                      ? `${pecuariaTheme.sidebar.active} border-[#4f9b68] shadow-xl scale-[1.01]`
                      : "border-transparent text-[#d7ffe5] hover:bg-[#214734] hover:border-[#4f9b68] hover:text-white"
                  }`}
                >
                  <span className="text-lg">🛡️</span>
                  <span className="font-medium">Admin Master</span>
                </Link>
                <Link
                  href={`/${lang}/dashboard/admin/promocoes`}
                  prefetch={false}
                  className={`flex items-center gap-4 rounded-2xl px-4 py-3 border transition-all duration-200 ${
                    pathname === `/${lang}/dashboard/admin/promocoes`
                      ? `${pecuariaTheme.sidebar.active} border-[#4f9b68] shadow-xl scale-[1.01]`
                      : "border-transparent text-[#d7ffe5] hover:bg-[#214734] hover:border-[#4f9b68] hover:text-white"
                  }`}
                >
                  <span className="text-lg">🎟️</span>
                  <span className="font-medium">
                    {lang === "es" ? "Promociones y acceso gratuito" : "Promoções e gratuidade"}
                  </span>
                </Link>
                <Link
                  href={`/${lang}/dashboard/admin/nura`}
                  prefetch={false}
                  className={`flex items-center gap-4 rounded-2xl px-4 py-3 border transition-all duration-200 ${
                    pathname === `/${lang}/dashboard/admin/nura`
                      ? `${pecuariaTheme.sidebar.active} border-[#4f9b68] shadow-xl scale-[1.01]`
                      : "border-transparent text-[#d7ffe5] hover:bg-[#214734] hover:border-[#4f9b68] hover:text-white"
                  }`}
                >
                  <span className="text-lg">🧠</span>
                  <span className="font-medium">NURA Diretoria</span>
                </Link>
              </>
            )}
            {isRtv && !isAdmin && (
              <Link
                href={`/${lang}/dashboard/rtv`}
                prefetch={false}
                className={`flex items-center gap-4 rounded-2xl px-4 py-3 border transition-all duration-200 ${
                  pathname === `/${lang}/dashboard/rtv`
                    ? `${pecuariaTheme.sidebar.active} border-[#4f9b68] shadow-xl scale-[1.01]`
                    : "border-transparent text-[#d7ffe5] hover:bg-[#214734] hover:border-[#4f9b68] hover:text-white"
                }`}
              >
                <span className="text-lg"><span className="inline-flex h-7 min-w-7 items-center justify-center rounded-lg bg-[#234d35] px-1.5 text-[10px] font-black tracking-wide text-[#34D399]" aria-hidden="true">RTV</span></span>
                <span className="font-medium">Equipe RTV</span>
              </Link>
            )}
                {isRtv && !isAdmin && (
  <Link
    href={`/${lang}/dashboard/rtv/planos`}
    prefetch={false}
    onClick={() => setMobileOpen(false)}
    className="flex min-h-12 items-center gap-3 rounded-xl border border-transparent px-4 py-3 text-[#d7ffe5] transition-colors hover:border-[#4f9b68] hover:bg-[#214734] hover:text-white"
  >
    <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-lg bg-[#234d35] px-1.5 text-[10px] font-black text-[#34D399]" aria-hidden="true">PL</span>
    <span className="font-medium">{lang === "es" ? "Catálogo de planes" : "Catálogo de Planos"}</span>
  </Link>
)}
          </div>
        </nav>

        {/* ============================================================
            BOTÃO DE UPGRADE NA SIDEBAR (somente se NÃO for Dominus)
        ============================================================ */}
        {!isDominus && !isAdmin && !isRtv && plano !== "master" && !loading && (
          <div className="px-4 pb-2">
            <button
              onClick={() => setShowUpgradeModal(true)}
              className="w-full px-4 py-3 rounded-xl bg-gradient-to-r from-yellow-500/20 to-yellow-600/20 border border-yellow-500/30 text-yellow-400 font-bold text-sm hover:scale-105 transition flex items-center justify-center gap-2"
            >
              <span>⬆️</span>
              <span>Upgrade para Dominus 360°</span>
            </button>
            <p className="text-[10px] text-[#A7F3D0]/30 text-center mt-1">
              Plano atual: <span className="uppercase font-bold text-[#A7F3D0]/50">{plano}</span>
            </p>
          </div>
        )}

        <div className="border-t border-[#355845] p-4">
          <div className="rounded-2xl border border-[#355845] bg-[#10251b] p-4">
            <div className="text-xs uppercase tracking-[0.2em] text-[#b7d6c2]">
              Runtime Cognitivo
            </div>
            <div className="mt-2 text-sm font-semibold text-[#f3fff7]">
              Triângulo 360 Online
            </div>
            <div className="mt-1 text-xs text-[#b7d6c2]">
              Y = Dados • Z = Governança • X = Experiência
            </div>
            <div className="mt-1 text-[10px] text-[#b7d6c2]/40 tracking-[0.1em]">
              Simbiose Geral • Evolução Contínua
            </div>
          </div>
        </div>
      </aside>

      {/* Modal de upgrade */}
      {showUpgradeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <UpgradePlano
            onClose={() => setShowUpgradeModal(false)}
            onUpgradeSuccess={() => {
              setPlano("dominus");
              setShowUpgradeModal(false);
              // Recarregar a página para refletir o novo plano em toda a aplicação
              if (typeof window !== "undefined") {
                window.location.reload();
              }
            }}
          />
        </div>
      )}
    </>
  );
}