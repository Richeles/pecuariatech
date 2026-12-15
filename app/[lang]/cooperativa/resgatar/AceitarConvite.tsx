"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function AceitarConvite({ codigo, lang }: { codigo: string; lang: "pt" | "es" }) {
  const router = useRouter();
  const [ativando, setAtivando] = useState(false);
  const [erro, setErro] = useState("");

  async function ativar() {
    setAtivando(true);
    setErro("");
    try {
      const resposta = await fetch("/api/cooperativas/resgatar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codigo }),
      });
      if (resposta.ok) {
        router.replace(`/${lang}/dashboard`);
        return;
      }
      const erro = await resposta.json().catch(() => null);
      setErro(erro?.erro ?? "Não foi possível ativar o convite.");
    } catch {
      setErro("Não foi possível ativar o convite.");
    }
    setAtivando(false);
  }

  return (
    <>
      <button type="button" disabled={ativando} onClick={ativar} className="rounded-lg bg-emerald-400 px-4 py-2 font-bold text-emerald-950 disabled:opacity-50">
        {ativando ? "Ativando…" : "Ativar Dominus"}
      </button>
      {erro && <p role="alert">{erro}</p>}
    </>
  );
}
