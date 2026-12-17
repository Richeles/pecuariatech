"use client";

import { useEffect, useState } from "react";
import { abrirEducadora, campanha } from "./acoes";

export function Aula({ perfil, es = false }: { perfil: Parameters<typeof abrirEducadora>[0]; es?: boolean }) {
  const [ocupado,aguarde] = useState(false);
  const [falha,erro] = useState(false);
  const texto = perfil === "cooperativa" ? "NURA · Cooperativa" : perfil === "master" ? "NURA · Prévia geral" : "NURA Educadora";
  return <div>
    <button type="button" disabled={ocupado} className="flex min-h-12 w-full items-center gap-3 rounded-xl px-4 py-3 text-left font-semibold text-emerald-200 hover:bg-[#214734]"
      onClick={async () => {
        aguarde(true); erro(false);
        try {
          const url = await abrirEducadora(perfil);
          if (url) { window.location.assign(url); return; }
          erro(true);
        } catch { erro(true); } finally { aguarde(false); }
      }}>{ocupado ? "…" : "▷"} {texto}{es ? " (PT)" : ""}</button>
    {falha && <p role="status" className="px-4 text-sm">{es ? "Acceso no confirmado. Inténtelo de nuevo." : "Acesso não confirmado. Confira o perfil e tente novamente."}</p>}
  </div>;
}

export function PainelCampanha() {
  const [publica,estado] = useState<boolean | null>(null);
  const [ocupado,aguarde] = useState(true);
  useEffect(() => {
    let vivo = true;
    campanha("consultar").then(v => { if (vivo) estado(v); }).catch(() => {})
      .finally(() => { if (vivo) aguarde(false); });
    return () => { vivo = false; };
  }, []);
  async function trocar() {
    if (publica === false && !window.confirm("Publicar os oito vídeos para qualquer pessoa com o link da central?")) return;
    aguarde(true);
    try { estado(await campanha(publica === null ? "consultar" : publica ? "privar" : "publicar")); }
    catch { estado(null); } finally { aguarde(false); }
  }
  return <section className="rounded-2xl border border-emerald-700 bg-[#103729] p-5 text-white">
    <h2 className="text-xl font-bold">NURA Educadora · Campanha</h2>
    <p role="status" className="my-2 font-bold text-emerald-200">{ocupado ? "Consultando…" : publica === null ? "Estado indisponível" : publica ? "Pública · 8 aulas" : "Privada · Acesso por perfil"}</p>
    <p className="text-sm">Em modo privado, cada perfil mantém sua aula e o Master pode revisar a série. A troca vale para novos acessos na central. Cópias já baixadas e redes sociais têm controle próprio.</p>
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <button type="button" className="rounded-xl bg-emerald-300 px-4 py-3 font-semibold text-emerald-950" disabled={ocupado} onClick={trocar}>
        {publica === null ? "Consultar novamente" : publica ? "Tornar privada" : "Publicar campanha"}
      </button>
      <Aula perfil="master" />
      {publica && !ocupado && <a className="underline" target="_blank" rel="noreferrer" href="https://nura-educadora-pecuariatech.pottedchant512.chatgpt.site">Abrir link público ↗</a>}
    </div>
  </section>;
}
