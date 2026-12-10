"use client";

import { useEffect, useState } from "react";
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

type Periodo = "mensal" | "trimestral" | "anual";

type PlanoCatalogo = {
  codigo: string;
  nome: string;
  nivel: number;
  preco_mensal: number | null;
  preco_trimestral: number | null;
  preco_anual: number | null;
  beneficios_pt: string[];
  beneficios_es: string[];
};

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
      descricao:
        "Para quem quer sair do caderno, organizar a fazenda e ganhar clareza operacional no dia a dia.",
    },
    {
      id: "profissional",
      descricao:
        "Para produtores que precisam compreender os números da operação com maior precisão.",
    },
    {
      id: "ultra",
      destaque: true,
      descricao:
        "Tomada de decisão com IA operacional e inteligência pecuária avançada.",
    },
    {
      id: "empresarial",
      descricao:
        "Gestão integrada para operações com múltiplas fazendas e equipes.",
    },
    {
      id: "dominus",
      descricao:
        "Camada executiva premium com CFO Autônomo e inteligência financeira.",
    },
  ],
  es: [],
};

/* =========================================================
   COMPONENT
========================================================= */

type PromocaoAtiva = {
  id: string;
  desconto: number;
  planos: string[];
  periodos: Periodo[];
  data_inicio: string;
  data_fim: string;
};

export default function PlanosClient({ readOnly = false }: { readOnly?: boolean } = {}) {

  const router =
    useRouter();

  const pathname =
    usePathname();

  const lang: Lang =
    pathname.startsWith("/es")
      ? "es"
      : "pt";

  const [periodo, setPeriodo] = useState<Periodo>("mensal");
  const [catalogo, setCatalogo] = useState<PlanoCatalogo[]>([]);
  const [catalogoCarregando, setCatalogoCarregando] = useState(true);
  const [catalogoErro, setCatalogoErro] = useState("");
  const [promocoes, setPromocoes] = useState<PromocaoAtiva[]>([]);

  useEffect(() => {
    let ativo = true;

    async function carregarCatalogo() {
      try {
        setCatalogoCarregando(true);
        setCatalogoErro("");

        const resposta = await fetch("/api/planos/precos", {
          method: "GET",
          cache: "no-store",
        });
        const dados = await resposta.json().catch(() => null);

        if (!resposta.ok || !Array.isArray(dados)) {
          throw new Error(dados?.error || "Falha ao consultar o catálogo oficial.");
        }

        if (ativo) setCatalogo(dados as PlanoCatalogo[]);
      } catch (erro) {
        console.error("[PLANOS][CATALOGO]", erro);
        if (ativo) {
          setCatalogoErro(
            lang === "es"
              ? "No fue posible cargar los precios oficiales. Inténtelo de nuevo."
              : "Não foi possível carregar os preços oficiais. Tente novamente."
          );
        }
      } finally {
        if (ativo) setCatalogoCarregando(false);
      }
    }

    void carregarCatalogo();
    return () => { ativo = false; };
  }, [lang]);

  useEffect(() => {
    let ativo = true;

    async function carregarPromocao() {
      try {
        const resposta = await fetch(
          "/api/promocoes/ativas",
          { cache: "no-store" }
        );

        if (!resposta.ok) {
          throw new Error("Falha ao consultar promoções.");
        }

        const dados = await resposta.json();

        if (ativo && Array.isArray(dados)) {
          setPromocoes(dados as PromocaoAtiva[]);
        }
      } catch (erro) {
        console.warn(
          "[PLANOS] Promoção indisponível; mantendo preços-base.",
          erro
        );
      }
    }

    carregarPromocao();

    return () => {
      ativo = false;
    };
  }, []);

  const t =
    TEXTS[lang as keyof typeof TEXTS];

  const definicoesPlanos =
    PLANOS[lang as keyof typeof PLANOS]?.length
      ? PLANOS[lang as keyof typeof PLANOS]
      : PLANOS.pt;

  // Os cartões dependem da existência do plano e dos preços oficiais no Supabase.
  const planos = definicoesPlanos.flatMap((definicao) => {
    const codigo = definicao.id === "dominus" ? "premium_dominus" : definicao.id;
    const registro = catalogo.find((item) => item.codigo === codigo);
    return registro ? [{ ...definicao, codigo, catalogo: registro }] : [];
  });

  /* =========================================================
     FUNÇÃO ASSINAR CORRIGIDA (com locale)
  ========================================================= */

  function assinar(
    plano: string
  ) {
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
      )}`;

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

        {catalogoCarregando ? (
          <div className="xl:col-span-5 rounded-3xl border border-emerald-900/40 bg-[#10241b]/95 p-10 text-center text-emerald-100/75">
            {lang === "es" ? "Consultando precios oficiales..." : "Consultando preços oficiais..."}
          </div>
        ) : catalogoErro ? (
          <div className="xl:col-span-5 rounded-3xl border border-red-400/30 bg-red-400/10 p-8 text-center text-red-100">
            {catalogoErro}
          </div>
        ) : planos.length === 0 ? (
          <div className="xl:col-span-5 rounded-3xl border border-amber-400/30 bg-amber-400/10 p-8 text-center text-amber-100">
            {lang === "es" ? "Catálogo no disponible." : "Catálogo indisponível."}
          </div>
        ) : planos.map((plano) => {

          const preco = plano.catalogo[`preco_${periodo}`];
          const beneficios =
            lang === "es"
              ? plano.catalogo.beneficios_es
              : plano.catalogo.beneficios_pt;

          const planoPromocaoId = plano.codigo;

          const instanteValidacao = Date.now();

          const promocaoAplicavel =
            preco !== null
              ? promocoes.find((campanha) => {
              const desconto = Number(campanha.desconto);

              if (
                !campanha.id ||
                !Number.isInteger(desconto) ||
                (desconto < 0 || desconto > 75) ||
                !Array.isArray(campanha.planos) ||
                !Array.isArray(campanha.periodos) ||
                !campanha.planos.includes(planoPromocaoId) ||
                !campanha.periodos.includes(periodo) ||
                !campanha.data_inicio ||
                !campanha.data_fim
              ) {
                return false;
              }

              const inicio = new Date(campanha.data_inicio).getTime();
              const fim = new Date(campanha.data_fim).getTime();

              return (
                Number.isFinite(inicio) &&
                Number.isFinite(fim) &&
                instanteValidacao >= inicio &&
                instanteValidacao <= fim
              );
            }) ?? null
              : null;

          const precoBaseCentavos = Math.round((preco ?? 0) * 100);

          const precoFinalCentavos =
            promocaoAplicavel
              ? Math.round(
                  (precoBaseCentavos *
                    (100 - promocaoAplicavel.desconto)) /
                    100
                )
              : precoBaseCentavos;

          const precoPromocional =
            precoFinalCentavos / 100;

          const precoBaseExibicao =
            precoBaseCentavos / 100;

          const valorFormatado =
            (precoFinalCentavos / 100).toFixed(2).split(".");

          const inteiro = valorFormatado[0];
          const decimal = valorFormatado[1];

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
                {plano.catalogo.nome}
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
                          {precoBaseExibicao.toLocaleString(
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
<div className="flex items-end">

                  <span
                    className="
                      mr-2
                      mb-2
                      text-lg
                      font-black
                      text-emerald-400
                    "
                  >
                    R$
                  </span>

                  <span
                    className="
                      text-[58px]
                      font-black
                      leading-none
                      tracking-[-0.06em]
                      text-emerald-400
                    "
                  >
                    {inteiro}
                  </span>

                  <span
                    className="
                      mb-2
                      ml-1
                      text-[24px]
                      font-black
                      text-emerald-400
                    "
                  >
                    ,{decimal}
                  </span>

                </div>

                <div
                  className="
                    mt-2
                    text-sm
                    font-bold
                    text-emerald-100/50
                  "
                >

                  {periodo === "mensal" &&
                    t.porMes}

                  {periodo === "trimestral" &&
                    t.porTrimestre}

                  {periodo === "anual" &&
                    t.porAno}

                </div>

                {promocaoAplicavel && (
                  <p className="mt-1 text-[10px] font-medium text-emerald-300/70">
                    {lang === "es" ? "Válido hasta" : "Válido até"}{" "}
                    {new Date(promocaoAplicavel.data_fim).toLocaleDateString(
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

                {beneficios.map(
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
                disabled={readOnly || preco === null}
                aria-disabled={readOnly}
                onClick={() => {
                  if (!readOnly && preco !== null) assinar(plano.codigo);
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