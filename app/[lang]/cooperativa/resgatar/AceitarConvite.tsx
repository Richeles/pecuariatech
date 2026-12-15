"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function AceitarConvite({ codigo, lang }: { codigo: string; lang: "pt" | "es" }) {
  const router = useRouter();
  const [ativando, setAtivando] = useState(false);
  const [erro, setErro] = useState("");
  const [mensagem, setMensagem] = useState("");

  async function enviar(autorizar?: boolean) {
    setAtivando(true);
    setErro("");
    setMensagem("");
    try {
      const resposta = await fetch("/api/cooperativas/resgatar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(autorizar === undefined ? { codigo } : { codigo, acao: "acompanhamento", autorizar }),
      });
      if (resposta.ok) {
        if (autorizar === undefined) {
          router.replace(`/${lang}/dashboard`);
          return;
        }
        setMensagem(autorizar ? "Acompanhamento autorizado." : "Autorização retirada.");
      } else {
        const erro = await resposta.json().catch(() => null);
        setErro(erro?.erro ?? "Não foi possível concluir a operação.");
      }
    } catch {
      setErro("Não foi possível concluir a operação.");
    } finally {
      setAtivando(false);
    }
  }

  return (
    <>
      <button type="button" disabled={ativando} onClick={() => void enviar()} className="rounded-lg bg-emerald-400 px-4 py-2 font-bold text-emerald-950 disabled:opacity-50">
        {ativando ? "Ativando…" : "Ativar Dominus"}
      </button>
      <div className="mt-4 grid gap-2 border-t border-emerald-800 pt-3">
        <p>Depois de ativar a vaga, você pode autorizar a inclusão de sua atividade de manejo no indicador coletivo da cooperativa. O indicador mostra a faixa de participação mensal em entradas e saídas de piquete. A escolha é opcional e pode ser revogada aqui a qualquer momento.</p>
        <div className="flex flex-wrap gap-3">
          <button type="button" disabled={ativando} onClick={() => void enviar(true)} className="underline">Autorizar acompanhamento</button>
          <button type="button" disabled={ativando} onClick={() => void enviar(false)} className="underline">Retirar autorização</button>
        </div>
      </div>
      {mensagem && <p role="status">{mensagem}</p>}
      {erro && <p role="alert">{erro}</p>}
    </>
  );
}
