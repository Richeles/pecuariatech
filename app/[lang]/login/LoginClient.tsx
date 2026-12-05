"use client";

import { useState } from "react";

import Link from "next/link";

import Image from "next/image";

import {
  useRouter,
  usePathname,
  useSearchParams,
} from "next/navigation";

import LanguageSwitcher
  from "@/app/components/i18n/LanguageSwitcher";

function getSafeInternalNextUrl(value: string | null): string | null {
  if (!value || !value.startsWith("/") || value.startsWith("//")) {
    return null;
  }

  try {
    const target = new URL(value, window.location.origin);

    if (target.origin !== window.location.origin) return null;

    if (["/login", "/pt/login", "/es/login"].includes(target.pathname)) {
      return null;
    }

    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return null;
  }
}

function getSafeRtvNextUrl(
  value: string | null,
  locale: string
): string | null {
  const safeUrl = getSafeInternalNextUrl(value);
  if (!safeUrl) return null;

  try {
    const target = new URL(safeUrl, window.location.origin);
    const rtvRoot = `/${locale}/dashboard/rtv`;

    return target.pathname === rtvRoot ||
      target.pathname.startsWith(`${rtvRoot}/`)
      ? safeUrl
      : null;
  } catch {
    return null;
  }
}

export default function LoginClient() {
  const router = useRouter();

  const pathname = usePathname();

  const searchParams =
    useSearchParams();

  const nextUrl =
    searchParams.get("next");

  console.log(
    "🚨 NEXT URL RECEBIDA:",
    nextUrl
  );

  const locale =
    pathname?.split("/")[1] || "pt";

  const [email, setEmail] =
    useState("");

  const [password, setPassword] =
    useState("");

  const [mostrarSenha, setMostrarSenha] =
    useState(false);

  const [loading, setLoading] =
    useState(false);

  const [error, setError] =
    useState("");

  const texts = {
    pt: {
      subtitle:
        "Inteligência operacional pecuária",

      email:
        "E-mail",

      password:
        "Senha",

      enter:
        "Entrar",

      entering:
        "Entrando...",

      forgot:
        "Esqueci minha senha",

      invalid:
        "E-mail ou senha inválidos.",

      internal:
        "Erro interno no login.",

      show:
        "Mostrar",

      hide:
        "Ocultar",

      passwordPlaceholder:
        "Digite sua senha",
    },

    es: {
      subtitle:
        "Inteligencia operacional ganadera",

      email:
        "Correo",

      password:
        "Contraseña",

      enter:
        "Ingresar",

      entering:
        "Ingresando...",

      forgot:
        "Olvidé mi contraseña",

      invalid:
        "Correo o contraseña inválidos.",

      internal:
        "Error interno de login.",

      show:
        "Mostrar",

      hide:
        "Ocultar",

      passwordPlaceholder:
        "Digite su contraseña",
    },
  };

  const t =
    locale === "es"
      ? texts.es
      : texts.pt;

  async function handleLogin(
    e: React.FormEvent
  ) {
    e.preventDefault();

    if (loading) {
      return;
    }

    setLoading(true);

    setError("");

    try {
      const response =
        await fetch(
          "/api/auth/login",
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            credentials:
              "include",

            body: JSON.stringify({
              email:
                email
                  .trim()
                  .toLowerCase(),

              password,
            }),
          }
        );

      const data =
        await response.json();

      if (!response.ok) {
        console.error(
          "[LOGIN_SSR_ERROR]",
          data
        );

        setError(
          t.invalid
        );

        return;
      }

      console.log(
        "[LOGIN_SSR_OK]"
      );

      await new Promise(
        (resolve) =>
          setTimeout(
            resolve,
            1200
          )
      );

      const statusRes =
        await fetch(
          `/api/assinaturas/status?ts=${Date.now()}`,
          {
            credentials:
              "include",
          }
        );

      const status =
        await statusRes.json();

      console.log(
        "[LOGIN_STATUS]",
        status
      );

      // A identidade define quais destinos internos são permitidos.
      // Admin Master tem precedência e não consulta o endpoint RTV.
      const safeNextUrl = getSafeInternalNextUrl(nextUrl);

      if (status?.is_admin === true) {
        if (safeNextUrl) {
          window.location.href = safeNextUrl;
          return;
        }

        router.push(
          locale === "es"
            ? "/es/dashboard"
            : "/pt/dashboard"
        );
        router.refresh();
        return;
      }

      // RTV é classificado antes de aceitar o destino solicitado.
      // Um next operacional não pode retirar o colaborador do Dashboard RTV.
      let rtvAuthorized = false;

      try {
        const rtvResponse = await fetch("/api/rtv/me", {
          method: "GET",
          credentials: "include",
          cache: "no-store",
          headers: { Accept: "application/json" },
        });

        const rtvPayload = await rtvResponse.json().catch(() => null);

        rtvAuthorized =
          rtvResponse.ok && rtvPayload?.is_rtv === true;
      } catch (rtvError) {
        console.warn(
          "[LOGIN][RTV] Não foi possível validar o vínculo.",
          rtvError
        );
      }

      if (rtvAuthorized) {
        const rtvNextUrl = getSafeRtvNextUrl(nextUrl, locale);

        window.location.href =
          rtvNextUrl ||
          (locale === "es"
            ? "/es/dashboard/rtv"
            : "/pt/dashboard/rtv");

        return;
      }

      // Produtor sem plano ativo precisa primeiro regularizar o plano.
      if (!status?.ativo) {
        console.warn(
          "[LOGIN] Usuário sem assinatura ativa"
        );

        router.push(
          locale === "es"
            ? "/es/planos"
            : "/pt/planos"
        );
        router.refresh();
        return;
      }

      if (safeNextUrl) {
        console.log(
          "[LOGIN_NEXT_URL]",
          safeNextUrl
        );
        window.location.href = safeNextUrl;
        return;
      }

      router.push(
        locale === "es"
          ? "/es/dashboard"
          : "/pt/dashboard"
      );
      router.refresh();
    } catch (err) {
      console.error(
        "[LOGIN_ERROR]",
        err
      );

      setError(
        t.internal
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-black">

      {/* BACKGROUND PREMIUM */}

      <div className="absolute inset-0">

        <Image
          src="/pecuariatech.png"
          alt="PecuariaTech"
          fill
          priority
          quality={100}
          className="
            object-cover
            object-center
            opacity-100
            scale-105
          "
        />

        <div
          className="
            absolute
            inset-0
            bg-black/0
          "
        />

      </div>

      {/* LANGUAGE */}

      <div
        className="
          absolute
          right-6
          top-6
          z-20
        "
      >
        <LanguageSwitcher />
      </div>

      {/* CARD */}

      <div className="relative z-10 w-full max-w-md rounded-[32px] border border-white/20 bg-white/95 p-10 shadow-2xl backdrop-blur-xl">

        {/* HEADER */}

        <div className="text-center">

          <h1
            className="
              text-5xl
              font-black
              tracking-tight
              text-green-600
              drop-shadow-[0_0_15px_rgba(34,197,94,0.25)]
            "
          >
            PecuariaTech
          </h1>

          <p className="mt-4 text-neutral-600">
            {t.subtitle}
          </p>

        </div>

        {/* FORM */}

        <form
          onSubmit={handleLogin}
          className="mt-10 space-y-5"
        >

          {/* EMAIL */}

          <div>

            <label className="mb-2 block text-sm font-semibold text-neutral-700">
              {t.email}
            </label>

            <input
              type="email"
              value={email}
              onChange={(e) =>
                setEmail(
                  e.target.value
                )
              }
              className="
                w-full
                rounded-2xl
                border
                border-neutral-300
                bg-white
                px-4
                py-3
                outline-none
                transition
                focus:border-green-600
              "
              placeholder={
                locale === "es"
                  ? "tu@email.com"
                  : "seu@email.com"
              }
              autoComplete="email"
              required
            />

          </div>

          {/* PASSWORD */}

          <div>

            <label className="mb-2 block text-sm font-semibold text-neutral-700">
              {t.password}
            </label>

            <div className="relative">

              <input
                type={
                  mostrarSenha
                    ? "text"
                    : "password"
                }
                value={password}
                onChange={(e) =>
                  setPassword(
                    e.target.value
                  )
                }
                className="
                  w-full
                  rounded-2xl
                  border
                  border-neutral-300
                  bg-white
                  px-4
                  py-3
                  pr-24
                  outline-none
                  transition
                  focus:border-green-700
                "
                placeholder={
                  t.passwordPlaceholder
                }
                autoComplete="current-password"
                required
              />

              <button
                type="button"
                onClick={() =>
                  setMostrarSenha(
                    (valor) =>
                      !valor
                  )
                }
                className="
                  absolute
                  right-3
                  top-1/2
                  -translate-y-1/2
                  rounded-lg
                  px-2
                  py-1
                  text-sm
                  font-semibold
                  text-green-700
                  transition
                  hover:bg-green-50
                  hover:text-green-800
                  focus:outline-none
                  focus:ring-2
                  focus:ring-green-600/30
                "
                aria-label={
                  mostrarSenha
                    ? t.hide +
                      " " +
                      t.password.toLowerCase()
                    : t.show +
                      " " +
                      t.password.toLowerCase()
                }
              >
                {mostrarSenha
                  ? t.hide
                  : t.show}
              </button>

            </div>

          </div>

          {/* ERROR */}

          {error && (
            <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          {/* BUTTON */}

          <button
            type="submit"
            disabled={loading}
            className="
              w-full
              rounded-2xl
              bg-green-800
              px-4
              py-3
              font-black
              text-white
              transition
              hover:bg-green-900
              disabled:cursor-not-allowed
              disabled:opacity-50
            "
          >
            {loading
              ? t.entering
              : t.enter}
          </button>

          {/* RESET */}

          <div className="pt-2 text-center">

            <Link
              href={
                locale === "es"
                  ? "/reset-password"
                  : "/reset-password"
              }
              className="
                text-sm
                font-semibold
                text-green-700
                transition
                hover:text-green-800
                hover:underline
              "
            >
              {t.forgot}
            </Link>

          </div>

        </form>

      </div>

    </div>
  );
}

