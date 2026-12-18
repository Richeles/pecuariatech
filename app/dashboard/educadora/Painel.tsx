"use client";

import { useEffect, useState } from "react";
import { abrirEducadora, campanha, biblioteca } from "./acoes";

function Central({ perfil, es = false, id }: { perfil: Parameters<typeof abrirEducadora>[0]; es?: boolean; id:number }) {
  const [ocupado,aguarde] = useState(false);
  const [falha,erro] = useState(false);
  const texto = perfil === "cooperativa" ? "NURA · Cooperativa" : perfil === "master" ? "Abrir central completa" : "Ouvir ou assistir na central";
  return <div>
    <button type="button" disabled={ocupado} className="flex min-h-12 w-full items-center gap-3 rounded-xl px-4 py-3 text-left font-semibold text-emerald-200 hover:bg-[#214734]"
      onClick={async () => {
        aguarde(true); erro(false);
        try {
          const url = await abrirEducadora(perfil);
          if (url) {
            const destino=new URL(url);
            destino.searchParams.set("aula",String(id+100));
            window.location.assign(destino.toString());
            return;
          }
          erro(true);
        } catch { erro(true); } finally { aguarde(false); }
      }}>{ocupado ? "…" : "▷"} {texto}{es ? " (PT)" : ""}</button>
    {falha && <p role="status" className="px-4 text-sm">{es ? "Acceso no confirmado. Inténtelo de nuevo." : "Acesso não confirmado. Confira o perfil e tente novamente."}</p>}
  </div>;
}


type Perfil = Parameters<typeof biblioteca>[0];
type Props = { perfil: Exclude<Perfil,"master">; es?: boolean };
const perfis = ["Básico","Profissional","Ultra","Empresarial","Dominus 360°","Cooperativa","RTV","Admin Master"];

function Biblioteca({perfil, es=false}: {perfil:Perfil; es?:boolean}) {
  const [previa, mudar] = useState(6);
  const [aulas, carregar] = useState<Awaited<ReturnType<typeof biblioteca>> | null>(null);
  const [indice, selecionar] = useState(0);
  const [passo, avancar] = useState(0);
  useEffect(() => {
    let atual=true;
    carregar(null);
    biblioteca(perfil,perfil==="master"?previa:undefined)
      .then(lista=>{ if(atual) carregar(lista); })
      .catch(()=>{ if(atual) carregar([]); });
    return ()=>{atual=false};
  },[perfil,previa]);
  const aula=aulas?.[indice];
  const campo="block min-w-0 mt-1 w-full rounded-lg bg-[#f3f8f2] text-[#102d1e] p-2";
  const botao="rounded-lg border border-emerald-200/50 px-3 py-2 text-sm disabled:opacity-40";
  return <div className="mt-4 min-w-0 break-words space-y-3 rounded-xl bg-[#092d23] p-4 text-white" lang="pt-BR">
    {perfil==="master" && <label className="block">Prévia por perfil
      <select className={campo} value={previa} onChange={e=>{mudar(+e.target.value);selecionar(0);avancar(0);}}>
        {perfis.map((nome,i)=><option key={nome} value={i+2}>{nome}</option>)}
      </select>
    </label>}
    {aulas===null ? <p role="status">Consultando aulas…</p> : !aula ?
      <p role="status">Aulas indisponíveis para esta sessão. Confira o acesso do perfil.</p> :
      <>
        <label className="block">Biblioteca de aulas
          <select className={campo} value={indice} onChange={e=>{selecionar(+e.target.value);avancar(0);}}>
            {aulas.map((item,i)=><option key={item.id} value={i}>{i+1}. {item.titulo}</option>)}
          </select>
        </label>
        <div aria-live="polite">
          <p className="text-sm font-bold text-emerald-200">{aula.titulo} · Passo {passo+1} de {aula.passos.length}</p>
          <p className="mt-2 max-w-prose leading-relaxed">{aula.passos[passo]}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={botao} disabled={!passo} onClick={()=>avancar(passo-1)}>Voltar</button>
          <button type="button" className={botao} onClick={()=>avancar((passo+1)%aula.passos.length)}>
            {passo+1===aula.passos.length?"Recomeçar":"Próximo passo"}
          </button>
        </div>
        {perfil==="master" && <p className="text-xs text-emerald-100">Roteiro v{aula.versao} · Atualização por revisão no GitHub</p>}
        <Central perfil={perfil} id={aula.id} es={es}/>
      </>}
  </div>;
}

export function Aula({perfil,es=false}:Props){
  const [aberta, abrir]=useState(false);
  return <div className="min-w-0">
    <button type="button" aria-expanded={aberta} onClick={()=>abrir(!aberta)}
      className="rounded-lg px-3 py-3 text-left text-sm font-bold text-emerald-200 hover:bg-emerald-900">
      {aberta?"−":"▷"} NURA Educadora{es?" (PT)":""}
    </button>
    {aberta && <Biblioteca perfil={perfil} es={es}/>}
  </div>;
}

export function CardEducadora({perfil,es=false}:Props) {
  const [aberta, abrir]=useState(false);
  if(process.env.NEXT_PUBLIC_NURA_EDUCADORA!=="1") return null;
  return <section className="rounded-2xl border border-emerald-700 bg-[#103729] p-4 text-white">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="font-bold">{es?"Aprende con NURA":"Aprenda com a NURA"}</h2>
        <p className="text-sm text-emerald-100">{es?"Guía paso a paso en portugués":perfil==="rtv"?"Da indicação à carteira de clientes":perfil==="cooperativa"?"Pacotes, convites e ativações":"Do cadastro do primeiro animal à importação do lote"}</p>
      </div>
      <button type="button" aria-expanded={aberta} onClick={()=>abrir(!aberta)} className="rounded-xl bg-emerald-200 px-4 py-2 text-sm font-bold text-emerald-950">
        {aberta?(es?"Cerrar":"Fechar"):(es?"Ver guía":"Ver passo a passo")}
      </button>
    </div>
    {aberta && <Biblioteca perfil={perfil} es={es}/>}
  </section>;
}

function Estudio(){
  const [url, definir]=useState("");
  useEffect(()=>()=>{if(url) URL.revokeObjectURL(url)},[url]);
  return <details open className="mt-4">
    <summary className="cursor-pointer font-bold">Estúdio audiovisual · revisão</summary>
    <label className="my-3 block text-sm">Prévia de MP4 neste dispositivo. O arquivo não é enviado.
      <input type="file" accept="video/mp4" className="mt-2 block w-full" onChange={e=>{
        const arquivo=e.target.files?.[0];
        definir(arquivo?.type==="video/mp4"?URL.createObjectURL(arquivo):"");
      }}/>
    </label>
    {url && <video key={url} src={url} controls playsInline preload="metadata" className="w-full max-w-3xl rounded-xl"/>}
  </details>
}

export function PainelCampanha(){
  const [publica,estado]=useState<boolean|null>(null);
  const [ocupado,aguarde]=useState(true);
  useEffect(()=>{
    let vivo=true;
    campanha("consultar").then(v=>{if(vivo)estado(v)}).catch(()=>{}).finally(()=>{if(vivo)aguarde(false)});
    return ()=>{vivo=false};
  },[]);
  async function atualizar(publicar=false){
    if(publicar && !window.confirm("Publicar somente o vídeo institucional para quem tiver o link?")) return;
    aguarde(true);
    try {estado(await campanha(publicar?"publicar":publica?"privar":"consultar"))} catch {estado(null)} finally {aguarde(false)}
  }
  return <section className="rounded-2xl border border-emerald-700 bg-[#103729] p-5 text-white">
    <h2 id="educadora" className="scroll-mt-8 text-xl font-bold">NURA Educadora 360°</h2>
    <p className="text-sm text-emerald-100">Governança audiovisual e capacitação</p>
    <Biblioteca perfil="master"/>
    <Estudio/>
    <div className="mt-4 border-t border-emerald-700 pt-4">
      <h3 className="font-bold">Controle de publicação · campanha institucional</h3>
      <p role="status" className="my-2 text-sm">{ocupado?"Consultando…":publica===null?"Estado indisponível":publica?"Campanha pública · confira o acesso externo.":"Privada · acesso por perfil"}</p>
      <p className="mb-2 text-sm">A publicação exige uma central com separação entre campanha e aulas privadas.</p>
      <button type="button" disabled={ocupado} onClick={()=>atualizar()} className="rounded-xl bg-emerald-200 px-4 py-2 font-bold text-emerald-950">{publica?"Tornar privada":"Verificar estado"}</button>
      {publica===false && <button type="button" disabled={ocupado} className="ml-3 rounded-lg border border-emerald-200 px-3 py-2" onClick={()=>atualizar(true)}>Publicar institucional</button>}
      {publica && <a target="_blank" rel="noreferrer" className="ml-3 underline" href="https://nura-educadora-pecuariatech.pottedchant512.chatgpt.site">Ver campanha</a>}
    </div>
  </section>;
}
