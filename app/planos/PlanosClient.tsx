"use client";

import { useState } from "react";
import { useOfertasComerciais } from "@/app/lib/planos/useOfertasComerciais";
import {
  useRouter,
  usePathname,
} from "next/navigation";

import LanguageSwitcher
from "@/app/components/i18n/LanguageSwitcher";

/* =========================================================
   TYPES
========================================================= */

type Lang = "pt" | "es";

type Periodo =
  | "mensal"
  | "trimestral"
  | "anual";

/* =========================================================
   TEXTOS
========================================================= */

const TEXTS = {
  pt: {
    heroBadge:
      "PecuariaTech Intelligence Layer",

    heroTitle:
      "Planos PecuariaTech",

    heroDescription:
      "Cada plano foi pensado para uma realidade diferente no campo — do controle básico à gestão com IA operacional, CFO Autônomo e inteligência estratégica integrada.",

    mensal: "Mensal",

    trimestral:
      "Trimestral",

    anual: "Anual",

    porMes:
      "por mês",

    porTrimestre:
      "a cada 3 meses",

    porAno:
      "por ano",

    assinar:
      "Assinar",

    destaque:
      "Mais escolhido",
  },

  es: {
    heroBadge:
      "PecuariaTech Intelligence Layer",

    heroTitle:
      "Planes PecuariaTech",

    heroDescription:
      "Cada plan fue diseñado para una realidad diferente en el campo.",

    mensal:
      "Mensual",

    trimestral:
      "Trimestral",

    anual:
      "Anual",

    porMes:
      "por mes",

    porTrimestre:
      "cada 3 meses",

    porAno:
      "por año",

    assinar:
      "Suscribirse",

    destaque:
      "Más elegido",
  },
};

/* =========================================================
   PLANOS
========================================================= */

const PLANOS = {
  pt: [
    {
      id: "basico",
      nome: "Básico",
      descricao:
        "Para quem quer sair do caderno, organizar a fazenda e ganhar clareza operacional no dia a dia.",
      beneficios: [
        "Dashboard simples e intuitivo",
        "Controle básico de rebanho",
        "Controle essencial de pastagem",
        "Relatório mensal automático",
      ],
    },

    {
      id: "profissional",
      nome: "Profissional",
      descricao:
        "Para produtores que precisam compreender os números da operação com maior precisão.",
      beneficios: [
        "Relatórios avançados",
        "Exportação Excel",
        "Indicadores financeiros",
        "Alertas inteligentes",
      ],
    },

    {
      id: "ultra",
      nome: "Ultra",
      destaque: true,
      descricao:
        "Tomada de decisão com IA operacional e inteligência pecuária avançada.",
      beneficios: [
        "IA operacional",
        "Análises avançadas",
        "Alertas estratégicos",
        "Motor analítico",
      ],
    },

    {
      id: "empresarial",
      nome: "Empresarial",
      descricao:
        "Gestão integrada para operações com múltiplas fazendas e equipes.",
      beneficios: [
        "Gestão de equipes",
        "Governança operacional",
        "Relatórios personalizados",
        "Multioperações",
      ],
    },

    {
      id: "dominus",
      nome: "Dominus 360°",
      descricao:
        "Camada executiva premium com CFO Autônomo e inteligência financeira.",
      beneficios: [
        "CFO Autônomo",
        "IA preditiva",
        "Valuation financeiro",
        "Suporte prioritário",
      ],
    },
  ],

  es: [],
};

/* =========================================================
   COMPONENT
========================================================= */

export default function PlanosClient({ readOnly = false }: { readOnly?: boolean } = {}) {

  const router =
    useRouter();

  const pathname =
    usePathname();

  const lang: Lang =
    pathname.startsWith("/es")
      ? "es"
      : "pt";

  const [periodo, setPeriodo] =
    useState<Periodo>("mensal");

  const { ofertas, carregando, erro, atualizar } = useOfertasComerciais();

  const t =
    TEXTS[lang as keyof typeof TEXTS];

  const planos =
    PLANOS[lang as keyof typeof PLANOS]?.length
      ? PLANOS[lang as keyof typeof PLANOS]
      : PLANOS.pt;

  /* =========================================================
     FUNÇÃO ASSINAR CORRIGIDA (com locale)
  ========================================================= */

  function assinar(plano: string, precoCentavos: number) {
    const locale =
      pathname.startsWith("/es")
        ? "es"
        : "pt";

    const cadastroUrl =
      `/cadastro?plano=${encodeURIComponent(
        plano
      )}&periodo=${encodeURIComponent(
        periodo
      )}&locale=${encodeURIComponent(
        locale
      )}&preco_exibido_centavos=${precoCentavos}`;

    router.push(cadastroUrl);
  }

  return (

    <div
      className="
        relative
        min-h-screen
        overflow-hidden
        bg-gradient-to-br
        from-[#06110b]
        via-[#0c1f16]
        to-[#163328]
        px-6
        py-20
      "
    >

      {/* LANGUAGE SWITCHER */}

      <div
        className="
          absolute
          top-8
          right-8
          z-50
        "
      >
        <LanguageSwitcher />
      </div>

      {/* OVERLAY PREMIUM */}

      <div
        className="
          absolute
          inset-0
          bg-[radial-gradient(circle_at_top,rgba(16,185,129,0.12),transparent_45%)]
          pointer-events-none
        "
      />

      {/* HERO */}

      <div className="relative z-10 mx-auto max-w-[1600px] text-center">

        <div
          className="
            inline-flex
            items-center
            rounded-full
            border
            border-emerald-500/20
            bg-emerald-500/10
            px-6
            py-3
            text-xs
            font-black
            uppercase
            tracking-[0.24em]
            text-emerald-200
            backdrop-blur-sm
          "
        >
          {t.heroBadge}
        </div>

        <h1
          className="
            mt-8
            text-5xl
            font-black
            tracking-tight
            text-white
            xl:text-7xl
          "
        >
          {t.heroTitle}
        </h1>

        <p
          className="
            mx-auto
            mt-8
            max-w-5xl
            text-lg
            leading-8
            text-emerald-100/80
            xl:text-xl
          "
        >
          {t.heroDescription}
        </p>

        {/* PERIODOS */}

        <div
          className="
            mt-12
            flex
            flex-wrap
            items-center
            justify-center
            gap-4
          "
        >

          <button
            onClick={() =>
              setPeriodo("mensal")
            }
            className={`
              rounded-2xl
              px-8
              py-4
              text-sm
              font-black
              transition-all
              ${
                periodo === "mensal"
                  ? "bg-emerald-500 text-black shadow-[0_0_30px_rgba(16,185,129,0.35)]"
                  : "border border-emerald-900 bg-[#052e24]/80 text-emerald-100 hover:bg-[#08382d]"
              }
            `}
          >
            {t.mensal}
          </button>

          <button
            onClick={() =>
              setPeriodo("trimestral")
            }
            className={`
              rounded-2xl
              px-8
              py-4
              text-sm
              font-black
              transition-all
              ${
                periodo === "trimestral"
                  ? "bg-emerald-500 text-black shadow-[0_0_30px_rgba(16,185,129,0.35)]"
                  : "border border-emerald-900 bg-[#052e24]/80 text-emerald-100 hover:bg-[#08382d]"
              }
            `}
          >
            {t.trimestral}
          </button>

          <button
            onClick={() =>
              setPeriodo("anual")
            }
            className={`
              rounded-2xl
              px-8
              py-4
              text-sm
              font-black
              transition-all
              ${
                periodo === "anual"
                  ? "bg-emerald-500 text-black shadow-[0_0_30px_rgba(16,185,129,0.35)]"
                  : "border border-emerald-900 bg-[#052e24]/80 text-emerald-100 hover:bg-[#08382d]"
              }
            `}
          >
            {t.anual}
          </button>

        </div>

      </div>

      {erro && (
        <div role="alert" className="mx-auto mt-8 text-center text-amber-100">
          <p>{lang === "es" ? "No se pudieron consultar los precios oficiales." : erro}</p>
          <button type="button" className="mt-2 underline" onClick={atualizar}>
            {lang === "es" ? "Reintentar" : "Tentar novamente"}
          </button>
        </div>
      )}

      {/* GRID */}

      <div
        className="
          relative
          z-10
          mx-auto
          mt-20
          grid
          max-w-[2100px]
          gap-8
          xl:grid-cols-5
        "
      >

        {planos.map((plano) => {

          const codigo = plano.id === "dominus" ? "premium_dominus" : plano.id;
          const oferta = carregando ? undefined : ofertas[codigo]?.[periodo];
          const promocaoAplicavel = oferta?.promocao;
          const [inteiro, decimal] = oferta
            ? (oferta.precoFinalCentavos / 100).toFixed(2).split(".")
            : [];

          return (

            <div
              key={plano.id}
              className={`
                relative
                flex
                min-h-[680px]
                flex-col
                rounded-[34px]
                border
                bg-[#10241b]/95
                p-8
                backdrop-blur-md
                shadow-[0_20px_60px_rgba(0,0,0,0.45)]
                transition-all
                duration-300
                hover:-translate-y-2
                hover:shadow-[0_35px_90px_rgba(0,0,0,0.55)]
                ${
                  plano.destaque
                    ? "border-emerald-400 ring-2 ring-emerald-300/30"
                    : "border-emerald-900/40"
                }
              `}
            >

              {plano.destaque && (

                <div
                  className="
                    absolute
                    -top-5
                    left-1/2
                    -translate-x-1/2
                    rounded-full
                    bg-emerald-600
                    px-6
                    py-3
                    text-xs
                    font-black
                    uppercase
                    tracking-[0.18em]
                    text-white
                    shadow-xl
                  "
                >
                  {t.destaque}
                </div>

              )}

              <h3
                className="
                  text-[34px]
                  font-black
                  leading-tight
                  text-white
                "
              >
                {plano.nome}
              </h3>

              <p
                className="
                  mt-5
                  min-h-[100px]
                  text-[15px]
                  leading-7
                  text-emerald-100/75
                "
              >
                {plano.descricao}
              </p>

              {/* PREÇO */}

              <div className="mt-8">

                {promocaoAplicavel && (
                  <div className="mb-5 overflow-hidden rounded-2xl border border-emerald-400/35 bg-gradient-to-br from-emerald-500/20 via-emerald-500/10 to-[#0b2118] shadow-[0_12px_35px_rgba(16,185,129,0.12)]">
                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-400 text-lg font-black text-[#062017] shadow-[0_0_20px_rgba(52,211,153,0.25)]">
                          %
                        </span>

                        <div>
                          <p className="text-[10px] font-black uppercase tracking-[0.18em] text-emerald-200/80">
                            {lang === "es" ? "PROMOCIÓN ACTIVA" : "PROMOÇÃO ATIVA"}
                          </p>

                          <p className="text-sm font-extrabold text-white">
                            {lang === "es" ? "Oferta especial" : "Oferta especial liberada"}
                          </p>
                        </div>
                      </div>

                      <span className="rounded-full bg-emerald-400 px-4 py-2 text-sm font-black text-[#062017] shadow-[0_4px_18px_rgba(52,211,153,0.25)]">
                        {promocaoAplicavel.desconto}% OFF
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-emerald-300/15 bg-black/10 px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-100/60">
                          {lang === "es" ? "Antes" : "De"}
                        </span>

                        <span className="text-sm font-bold text-emerald-100/50 line-through">
                          {((oferta?.precoBaseCentavos ?? 0) / 100).toLocaleString(
                            lang === "es" ? "es-ES" : "pt-BR",
                            { style: "currency", currency: "BRL" }
                          )}
                        </span>
                      </div>

                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-200/80">
                        {lang === "es"
                          ? "Descuento aplicado al período"
                          : "Desconto aplicado ao período"}
                      </span>
                    </div>
                  </div>
                )}
                {oferta ? (
                  <>
                    <div className="flex items-end">
                      <span className="mr-2 mb-2 text-lg font-black text-emerald-400">
                        R$
                      </span>
                      <span className="text-[58px] font-black leading-none tracking-[-0.06em] text-emerald-400">
                        {inteiro}
                      </span>
                      <span className="mb-2 ml-1 text-[24px] font-black text-emerald-400">
                        ,{decimal}
                      </span>
                    </div>
                    <div className="mt-2 text-sm font-bold text-emerald-100/50">
                      {periodo === "mensal" && t.porMes}
                      {periodo === "trimestral" && t.porTrimestre}
                      {periodo === "anual" && t.porAno}
                    </div>
                  </>
                ) : (
                  <p className="font-semibold text-emerald-100/80">
                    {carregando
                      ? (lang === "es" ? "Consultando precios..." : "Consultando preços...")
                      : (lang === "es" ? "Precio no disponible" : "Preço indisponível")}
                  </p>
                )}

                {promocaoAplicavel && (
                  <p className="mt-1 text-[10px] font-medium text-emerald-300/70">
                    {lang === "es" ? "Válido hasta" : "Válido até"}{" "}
                    {new Date(promocaoAplicavel.dataFim).toLocaleDateString(
                      lang === "es" ? "es-ES" : "pt-BR"
                    )}
                  </p>
                )}

              </div>

              {/* BENEFICIOS */}

              <div
                className="
                  mt-8
                  flex-1
                  space-y-4
                "
              >

                {plano.beneficios.map(
                  (beneficio) => (

                    <div
                      key={beneficio}
                      className="
                        flex
                        items-start
                        gap-3
                        text-[14px]
                        leading-6
                        text-emerald-100/80
                      "
                    >

                      <div
                        className="
                          mt-1
                          font-black
                          text-emerald-400
                        "
                      >
                        ✓
                      </div>

                      <div>
                        {beneficio}
                      </div>

                    </div>

                  )
                )}

              </div>

              {/* BUTTON */}

              <button
                disabled={readOnly || !oferta}
                onClick={() => {
                  if (!readOnly && oferta) assinar(plano.id, oferta.precoFinalCentavos);
                }}
                className={`
                  mt-8
                  rounded-[22px]
                  px-6
                  py-5
                  text-sm
                  font-black
                  transition-all
                  ${
                    plano.destaque
                      ? "bg-emerald-500 text-white hover:bg-emerald-400"
                      : "bg-[#1d3b2d] text-white hover:bg-[#28543f]"
                  }
                `}
              >
                {readOnly ? (lang === "es" ? "Solo consulta" : "Somente consulta") : t.assinar}
              </button>

            </div>

          );
        })}

      </div>

    </div>
  );
}
