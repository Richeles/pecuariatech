"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import type { Copia } from "@/app/services/importacao/armazenamento/leitura";

const rota = "/api/importacoes/armazenamento";
type Props = {
  formatos: string[];
  limiteMB: number;
  csvGrande?: boolean;
  bloqueado: boolean;
  revisar: (arquivo: File) => void;
};

export default function CopiaTemporaria(props: Props) {
  if (process.env.NEXT_PUBLIC_PILOTO_B2_IMPORTADORES !== "1") return null;
  return <Seletor key={props.formatos.join()} {...props} />;
}

function Seletor({ formatos, limiteMB, csvGrande, bloqueado, revisar }: Props) {
  const idioma = usePathname()?.split("/")[1] === "es" ? "es" : "pt";
  const [autorizado, permitir] = useState(false);
  const [copia, selecionar] = useState<Copia>();
  const [formato, escolher] = useState("");
  const [ocupado, aguardar] = useState(false);
  const [erro, avisar] = useState("");
  const atual = useRef({ bloqueado, revisar });
  useEffect(() => { atual.current = { bloqueado, revisar }; }, [bloqueado, revisar]);
  const ativo = useRef(false);
  useEffect(() => {
    ativo.current = true;
    const controle = new AbortController();
    void fetch(rota, { cache: "no-store", signal: controle.signal })
      .then(async r => {
        if (!r.ok) return;
        const { sessoes } = await r.json();
        if (!controle.signal.aborted && Array.isArray(sessoes)) {
          selecionar(sessoes.find((s: Copia) => s.fase === "armazenado"));
          permitir(true);
        }
      }).catch(() => {});
    return () => { ativo.current = false; controle.abort(); };
  }, []);
  if (!autorizado) return null;
  const gerenciar = <a className="block text-sm underline" target="_blank" rel="noopener noreferrer"
    href={`/${idioma}/dashboard/importacoes/armazenamento`}>Gerenciar cópia temporária em outra aba</a>;
  if (!copia) return gerenciar;
  const grande = copia.bytes > limiteMB * 1024 * 1024;
  if (grande && !csvGrande) return <div className="text-sm">
    A cópia excede o limite de {limiteMB} MB deste importador. {gerenciar}
  </div>;

  async function abrir(item: Copia, original?: File) {
    if (ocupado || bloqueado) return;
    aguardar(true);
    avisar("");
    try {
      const { conferirEntrada } = await import("@/app/services/importacao/armazenamento/leitura");
      const resposta = await fetch(rota, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "verificar", id: item.id }), cache: "no-store",
      });
      if (!resposta.ok) throw new Error("Acesso indisponível. Atualize a página.");
      const { url } = await resposta.json();
      if (!url) throw new Error("Leitura não autorizada.");
      const fonte = original ?? await fetch(url, {
        credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer", redirect: "error",
      });
      const arquivo = await conferirEntrada(item, fonte, original ? "csv" : formato);
      if (!ativo.current) return;
      if (atual.current.bloqueado) throw new Error("Conclua a operação atual primeiro.");
      atual.current.revisar(arquivo);
    } catch (e) {
      avisar(e instanceof Error ? e.message : "Falha na leitura.");
    } finally {
      aguardar(false);
    }
  }

  return <fieldset disabled={ocupado || bloqueado} className="space-y-2 rounded-lg border p-3 text-sm">
    <legend>Cópia temporária · {copia.id.slice(0, 8)} · {copia.bytes.toLocaleString("pt-BR")} bytes</legend>
    {grande ? <label>Selecione o CSV original para conferir o SHA-256 e revisar em partes sem baixar a cópia.
      <input type="file" accept=".csv" onChange={e => {
        const arquivo = e.currentTarget.files?.[0];
        e.currentTarget.value = "";
        if (arquivo) void abrir(copia, arquivo);
      }} />
    </label> : <>
      <select aria-label="Formato original da cópia" className="mr-3 rounded bg-white p-1 text-emerald-950"
        value={formato} onChange={e => escolher(e.target.value)}>
        <option value="">Formato original</option>
        {formatos.map(ext => <option key={ext} value={ext}>{ext.toUpperCase()}</option>)}
      </select>
      <button type="button" className="underline" disabled={!formato} onClick={() => void abrir(copia)}>
        Conferir e abrir para revisão
      </button>
    </>}
    {gerenciar}
    {ocupado && <p role="status">Conferindo arquivo…</p>}
    {erro && <p role="alert">{erro}</p>}
  </fieldset>;
}
