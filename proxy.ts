import { createServerClient } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";
import { loginPath } from "@/app/lib/planos/fluxo-compra";
import { isRtvRestricted } from "@/app/lib/rtv-membership";

/* =========================================================
   PECUARIATECH PROXY
   NEXT.JS 16 RUNTIME
   EQUAÇÃO Y + EQUAÇÃO Z + TRIÂNGULO 360
   SSR SESSION REFRESH — SUPABASE
========================================================= */

export async function proxy(request: NextRequest) {
  if (request.method === "OPTIONS") {
    return NextResponse.next();
  }

  const pathname = request.nextUrl.pathname;
  const pathnameWithoutLocale = pathname.replace(/^\/(pt|es)(?=\/|$)/, "") || "/";
  const protectedModule = /^\/(?:dashboard(?:-real|-executive)?|financeiro|pastagem|rebanho|ultrabiologica)(?:\/|$)/
    .test(pathnameWithoutLocale);
  console.log("🛰️ PROXY:", pathname);

  // Preservar exclusões de assets e arquivos estáticos.
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon.ico") ||
    (pathname.includes(".") && !protectedModule)
  ) {
    return NextResponse.next();
  }

  // Preservar autenticação própria das rotas API.
  if (pathname.startsWith("/api")) {
    return NextResponse.next();
  }

  // Página inicial pública.
  if (pathname === "/") {
    console.log("🏠 PUBLIC HOME");
    return NextResponse.next();
  }

  // Redirecionamentos legados.
  if (pathname === "/login") {
    return NextResponse.redirect(
      new URL("/pt/login", request.url)
    );
  }

  if (pathname === "/dashboard") {
    return NextResponse.redirect(
      new URL("/pt/dashboard", request.url)
    );
  }

  // Idiomas existentes.
  const locales = ["pt", "es"] as const;

  const locale =
    locales.find((l) => pathname === `/${l}` || pathname.startsWith(`/${l}/`)) || "pt";

  console.log("🌎 LOCALE:", locale);

  // Preservar rotas públicas existentes.
  const publicRoutes = [
    "/",
    "/login",
    "/planos",
    "/checkout",
    "/cadastro",
    "/reset-password",
    "/cooperativa",
  ];

  const isPublic = publicRoutes.some(
    (route) =>
      pathnameWithoutLocale === route ||
      pathnameWithoutLocale.startsWith(`${route}/`)
  );

  if (isPublic) {
    console.log("🌐 PUBLIC ROUTE");
    return NextResponse.next();
  }

  const rotaLogin = pathnameWithoutLocale.replace(/\/$/, "") === "/dashboard/admin/cooperativas"
    ? loginPath(locale, `/${locale}/dashboard/admin/cooperativas`)
    : `/${locale}/login`;

  // EQUAÇÃO Z — verificar presença do cookie.
  const cookies = request.cookies.getAll();

  const hasSupabaseCookie = cookies.some(
    (cookie) =>
      cookie.name.includes("sb-") ||
      cookie.name.includes("supabase")
  );

  console.log("🍪 SSR COOKIE:", hasSupabaseCookie);

  if (!hasSupabaseCookie) {
    console.log("🚨 NO AUTH COOKIE");

    return NextResponse.redirect(
      new URL(rotaLogin, request.url)
    );
  }

  // Resposta que receberá a renovação da sessão.
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },

        // Contrato compatível com @supabase/ssr 0.8.0.
        setAll(cookiesToSet) {
          // Atualizar cookies para os componentes desta requisição.
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });

          // Reconstruir a resposta com a requisição atualizada.
          supabaseResponse = NextResponse.next({
            request,
          });

          // Persistir cookies renovados no navegador.
          cookiesToSet.forEach(({ name, value, options }) => {
            supabaseResponse.cookies.set(name, value, options);
          });

          // Preservar proteção contra cache na versão 0.8.0.
          supabaseResponse.headers.set(
            "Cache-Control",
            "private, no-cache, no-store, must-revalidate, max-age=0"
          );

          supabaseResponse.headers.set("Expires", "0");
          supabaseResponse.headers.set("Pragma", "no-cache");
        },
      },
    }
  );

  // Validar JWT e permitir renovação da sessão.
  const {
    data,
    error: authError,
  } = await supabase.auth.getClaims();
  const claims = data?.claims;

  if (authError || !claims?.sub) {
    console.warn(
      "[AUTH SSR] Sessão inválida ou expirada:",
      authError?.message ?? "Claims ausentes"
    );

    const loginResponse = NextResponse.redirect(
      new URL(rotaLogin, request.url)
    );

    // Transferir cookies renovados ou removidos para o redirect.
    supabaseResponse.cookies.getAll().forEach((cookie) => {
      loginResponse.cookies.set(cookie);
    });

    // Preservar cabeçalhos de cache do Supabase.
    for (const header of [
      "cache-control",
      "expires",
      "pragma",
    ]) {
      const value = supabaseResponse.headers.get(header);

      if (value) {
        loginResponse.headers.set(header, value);
      }
    }

    return loginResponse;
  }

  const painelRtv = `/${locale}/dashboard/rtv`;
  const apenasPainelRtv = pathname === painelRtv || pathname === painelRtv + "/";
  if (protectedModule && !apenasPainelRtv) {
    try {
      if (await isRtvRestricted(supabase, claims.sub)) {
        const redirect = NextResponse.redirect(new URL(painelRtv, request.url));
        supabaseResponse.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
        redirect.headers.set("Cache-Control", "private, no-store");
        return redirect;
      }
    } catch {
      return new NextResponse("Não foi possível validar o acesso.", {
        status: 503,
        headers: { "Cache-Control": "private, no-store" },
      });
    }
  }

  // Identidade validada.
  console.log("🧠 DASHBOARD SSR: AUTHORIZED");
  console.log("🟢 EQUAÇÃO Y: ATIVA");
  console.log("🟢 EQUAÇÃO Z: ATIVA");
  console.log("🟢 TRIÂNGULO 360: ATIVO");
  console.log("🟢 BIOLOGICAL RUNTIME: ONLINE");

  // Retornar a resposta que contém os cookies atualizados.
  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!api|_next|.*\\..*).*)",
    "/dashboard/:path*",
    "/pt/dashboard/:path*",
    "/es/dashboard/:path*",
  ],
};
