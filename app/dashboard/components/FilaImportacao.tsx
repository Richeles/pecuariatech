"use client";

import { useRef, useState } from "react";
import { LIMITE_ENVIO_GATEWAY, prepararArquivoImportacao, processarFila } from "@/app/lib/fila-importacao";

type Props = {
  arquivos: File[];
  tipo: string;
  formatosNura: boolean;
  onSuccess: () => void;
  onBusy: (ocupada: boolean) => void;
};

export default function FilaImportacao({ arquivos, tipo, formatosNura, onSuccess, onBusy }: Props) {
  const [proximo, setProximo] = useState(0);
  const [ocupada, setOcupada] = useState(false);
  const [pausando, setPausando] = useState(false);
  const [erro, setErro] = useState("");
  const pausa = useRef(false);
  const execucao = useRef(false);
  const preparado = useRef<File | null>(null);

  async function iniciar() {
    if (execucao.current || proximo === arquivos.length) return;
    execucao.current = true;
    pausa.current = false;
    setPausando(false);
    setErro("");
    setOcupada(true);
    onBusy(true);
    try {
      const resultado = await processarFila(arquivos, proximo, async (arquivo) => {
        if (!arquivo.size || arquivo.size > LIMITE_ENVIO_GATEWAY) {
          throw new Error("Na fila, envie arquivos individuais de até 4 MB que contenham dados.");
        }
        preparado.current ??= await prepararArquivoImportacao(arquivo, formatosNura);
        const form = new FormData();
        form.set("file", preparado.current);
        form.set("tipo", tipo);
        const resposta = await fetch("/api/upload-arquivo", {
          method: "POST", body: form, credentials: "same-origin",
        });
        const dados = await resposta.json().catch(() => null);
        if (!resposta.ok || dados?.ok !== true || dados?.persistence_status !== "done") {
          throw new Error(dados?.error || dados?.mensagem || "O servidor não confirmou a gravação.");
        }
        preparado.current = null;
      }, setProximo, () => pausa.current);

      if (resultado.erro) {
        const detalhe = resultado.erro instanceof Error ? resultado.erro.message : "Falha no envio.";
        setErro(detalhe + " Confira o resultado deste arquivo antes de retomar. Os arquivos confirmados não entram de novo na fila.");
      } else if (resultado.proximo === arquivos.length) {
        onSuccess();
      }
    } finally {
      execucao.current = false;
      setOcupada(false);
      onBusy(false);
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-emerald-700 p-4 text-sm text-emerald-50">
      <p role="status">{proximo} de {arquivos.length} arquivos confirmados.</p>
      <progress max={arquivos.length} value={proximo} aria-label="Arquivos confirmados" className="w-full accent-emerald-400" />
      {proximo < arquivos.length && <p className="break-all">Arquivo atual · {arquivos[proximo].name}</p>}
      {erro && <p role="alert" className="text-amber-200">{erro}</p>}
      <div className="flex flex-wrap gap-3">
        {proximo < arquivos.length && (
          <button type="button" disabled={ocupada} onClick={() => void iniciar()}
            className="rounded-lg bg-emerald-400 px-3 py-2 font-bold text-emerald-950 disabled:opacity-50">
            {ocupada ? "Importando fila…" : proximo || erro ? "Retomar fila" : "Iniciar fila"}
          </button>
        )}
        {ocupada && <button type="button" disabled={pausando} onClick={() => {
          pausa.current = true;
          setPausando(true);
        }} className="underline">{pausando ? "Pausando após o arquivo atual…" : "Pausar após o arquivo atual"}</button>}
      </div>
    </div>
  );
}
