"use client";

import {
  useEffect,
  useRef,
  useState,
} from "react";

import { useSearchParams } from "next/navigation";
import { checkoutPath, loginPath } from "@/app/lib/planos/fluxo-compra";

import {
  getLangFromClient,
  t,
} from "@/app/lib/i18n";

export default function CheckoutClient({ locale }: { locale?: "pt" | "es" } = {}) {
  const params = useSearchParams();

  const lang = locale ?? getLangFromClient();
  const plano = params.get("plano");
  const periodo = params.get("periodo");
  const precoExibido = params.get("preco_exibido_centavos");

  const [erro, setErro] =
    useState<string | null>(null);

  const [ofertaAtualizada, setOfertaAtualizada] = useState(false);

  const checkoutIniciado =
    useRef(false);

  useEffect(() => {
    if (checkoutIniciado.current) {
      return;
    }

    checkoutIniciado.current = true;

    async function iniciarCheckout() {
      if (!plano || !periodo) {
        window.location.replace(`/${lang}/planos`);
        return;
      }

      try {
        setErro(null);

        const response = await fetch(
          "/api/checkout/preference",
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            credentials: "include",

            body: JSON.stringify({
              plano,
              periodo,
              preco_exibido_centavos: precoExibido === null ? undefined : Number(precoExibido),
            }),
          }
        );

        const data =
          await response
            .json()
            .catch(() => null);

        if (
          !response.ok ||
          !data?.init_point
        ) {
          console.error(
            "[CHECKOUT_ERROR]",
            data
          );

          if (
            response.status === 401
          ) {
            const destino = checkoutPath(lang, plano, periodo, precoExibido);
            window.location.replace(loginPath(lang, destino ?? `/${lang}/planos`));

            return;
          }

          setOfertaAtualizada(response.status === 409 && data?.error === "oferta_atualizada");
          setErro(
            data?.detalhe ||
              data?.message ||
              data?.error ||
              "N?o foi poss?vel iniciar o checkout."
          );

          return;
        }

        window.location.href =
          data.init_point;
      } catch (err) {
        console.error(
          "[CHECKOUT_FATAL]",
          err
        );

        setErro(
          "N?o foi poss?vel iniciar o checkout. Verifique sua conex?o e tente novamente."
        );
      }
    }

    iniciarCheckout();
  }, [plano, periodo, precoExibido, lang]);

  if (erro) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white px-6">
        <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-xl font-semibold text-neutral-900">
            N?o foi poss?vel iniciar o pagamento
          </h1>

          <p className="mt-3 text-sm text-neutral-600">
            {erro}
          </p>

          <button
            type="button"
            onClick={() => {
              if (ofertaAtualizada) {
                window.location.assign(`/${lang}/planos`);
              } else {
                window.location.reload();
              }
            }}
            className="mt-6 rounded-xl bg-black px-5 py-3 text-sm font-semibold text-white transition hover:opacity-90"
          >
            {ofertaAtualizada ? "Consultar planos" : "Tentar novamente"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-white">
      <p className="text-lg text-neutral-600">
        {t(lang, "processando")}
      </p>
    </div>
  );
}
