"use client";

import { useEffect, useState } from "react";
import type { CatalogoComercial } from "@/app/lib/planos/ofertas-comerciais";
import { CHAVE_CATALOGO_ATUALIZADO } from "@/app/lib/planos/vigencia-campanha";

export function useOfertasComerciais() {
  const [ofertas, setOfertas] = useState<CatalogoComercial>({});
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [versao, setVersao] = useState(0);

  useEffect(() => {
    let requisicao: AbortController | undefined;

    async function carregar() {
      requisicao?.abort();
      const atual = new AbortController();
      requisicao = atual;
      setCarregando(true);
      setErro("");

      try {
        const resposta = await fetch("/api/planos/precos?ofertas=1", {
          cache: "no-store",
          signal: atual.signal,
        });

        if (!resposta.ok) throw new Error("catalogo_indisponivel");

        const catalogo: CatalogoComercial = await resposta.json();
        if (!atual.signal.aborted) setOfertas(catalogo);
      } catch {
        if (!atual.signal.aborted) {
          setOfertas({});
          setErro("Não foi possível consultar os preços oficiais. Tente novamente.");
        }
      } finally {
        if (!atual.signal.aborted) setCarregando(false);
      }
    }

    void carregar();
    window.addEventListener("focus", carregar);

    function atualizarCampanha(event: StorageEvent) {
      if (event.key === CHAVE_CATALOGO_ATUALIZADO) void carregar();
    }
    window.addEventListener("storage", atualizarCampanha);

    return () => {
      requisicao?.abort();
      window.removeEventListener("focus", carregar);
      window.removeEventListener("storage", atualizarCampanha);
    };
  }, [versao]);

  return { ofertas, carregando, erro, atualizar: () => setVersao((valor) => valor + 1) };
}
