"use client";

import { useState } from "react";

import Link from "next/link";

import Image from "next/image";
import { destinoAposLogin, retornoInterno } from "@/app/lib/planos/fluxo-compra";

import {
  usePathname,
  useSearchParams,
} from "next/navigation";

import LanguageSwitcher
  from "@/app/components/i18n/LanguageSwitcher";

export default function LoginClient() {
  const pathname = usePathname();

  const searchParams =
    useSearchParams();

  const nextUrl = retornoInterno(searchParams.get("next"));
  const confirmacao = searchParams.get("confirm") === "true";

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

  const [escolherPainel, setEscolherPainel] = useState(false);

  const texts = {
    pt: {
      subtitle:
        "Inteligência operacional pecuária",
      escolherPainel: "Qual painel você quer acessar?",
      painelProdutor: "Painel do produtor",
      painelCooperativa: "Painel da cooperativa",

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
      escolherPainel: "¿A qué panel quieres acceder?",
      painelProdutor: "Panel del productor",
      painelCooperativa: "Panel de la cooperativa",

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

      if (nextUrl) {
        window.location.replace(nextUrl);
        return;
      }

      const statusRes =
        await fetch(
          `/api/assinaturas/status?incluir_cooperativa=1&ts=${Date.now()}`,
          {
            credentials:
              "include",
          }
        );

      const status =
        await statusRes.json();

      // Colaborador RTV ativo não depende de assinatura de produtor.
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

      const destino = destinoAposLogin(status, rtvAuthorized);
      if (destino === "escolher-painel") {
        setPassword("");
        setEscolherPainel(true);
        return;
      }
      window.location.replace(`/${locale === "es" ? "es" : "pt"}/${destino}`);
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

        {confirmacao && !escolherPainel && (
          <p role="status" className="mt-5 rounded-lg bg-green-50 p-3 text-sm text-green-900">
            {locale === "es"
              ? "Si recibiste un correo de confirmación, confirma tu dirección antes de entrar."
              : "Se recebeu um e-mail de confirmação, confirme seu endereço antes de entrar."}
          </p>
        )}
        {escolherPainel ? (
          <nav aria-label={t.escolherPainel} className="mt-8 space-y-3 text-center">
            <p className="text-sm font-semibold text-neutral-700">{t.escolherPainel}</p>
            <Link href={`/${locale}/dashboard`} prefetch={false}
              className="block rounded-2xl border border-green-700 px-4 py-3 font-bold text-green-800 hover:bg-green-50">
              {t.painelProdutor}
            </Link>
            <Link href={`/${locale}/cooperativa`} prefetch={false}
              className="block rounded-2xl bg-green-800 px-4 py-3 font-bold text-white hover:bg-green-900">
              {t.painelCooperativa}
            </Link>
          </nav>
        ) : <form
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

        </form>}

      </div>

    </div>
  );
}

