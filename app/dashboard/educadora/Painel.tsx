"use client";

import { useEffect, useRef, useState } from "react";
import { modulos } from "./guia";
import { abrirEducadora, campanha, type biblioteca } from "./acoes";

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
const perfis = ["Básico","Profissional","Ultra","Empresarial","Dominus 360°","Cooperativa","RTV","Admin Master"];

function Video({perfil,id}:{perfil:Perfil;id:number}){
 const [url,setUrl]=useState("");
 const [falha,erro]=useState(false);
 const [tentativa,repetir]=useState(0);
 useEffect(()=>{
  let src="";
  const c=new AbortController();
  setUrl("");erro(false);
  async function carregar(){
   const ticket=await abrirEducadora(perfil);
   if(!ticket)throw Error();
   const origem=new URL(ticket);
   const r=await fetch(origem.origin+"/conteudo",{method:"POST",credentials:"omit",cache:"no-store",
    signal:c.signal,headers:{"Content-Type":"application/json"},
    body:JSON.stringify({n:100+id,chave:origem.hash.slice(1)})});
   if(!r.ok||!r.headers.get("content-type")?.startsWith("video/mp4"))throw Error();
   const file=await r.blob();
   if(!c.signal.aborted){src=URL.createObjectURL(file);setUrl(src)}
  }
  carregar().catch(()=>{if(!c.signal.aborted)erro(true)});
  return ()=>{c.abort();if(src)URL.revokeObjectURL(src)};
 },[perfil,id,tentativa]);
 if(falha)return <div className="space-y-2 p-4"><p role="status">Vídeo indisponível nesta sessão. Você pode seguir os passos abaixo.</p>
  <button type="button" className="underline" onClick={()=>repetir(tentativa+1)}>Tentar novamente</button>
  <Central perfil={perfil} id={id}/></div>;
 return url?<video controls playsInline preload="metadata" aria-label="Videoaula da NURA" src={url} onError={()=>erro(true)} className="aspect-video w-full rounded-xl bg-black"/>:<p className="p-6" role="status">Carregando vídeo…</p>
}

type Item = {id:number; titulo:string; minimo:number; passos?:string[]};

export function Biblioteca({perfil,itens,lang}:{perfil:Perfil;itens:Item[];lang:"pt"|"es"}) {
  const [previa,mudar] = useState(0);
  const [escolha,selecionar] = useState(0);
  const [passo,ler] = useState(-1);
  const player = useRef<HTMLDivElement>(null);
  const mestre = perfil === "master";
  const nivel = mestre ? previa : perfil === "rtv" ? 8 : perfil === "cooperativa" ? 7 : 0;
  const lista = itens.filter(x => !mestre || !nivel || x.minimo <= 6 || x.minimo === nivel);
  const mod = modulos.filter(m => m.aulas.some(id => lista.some(x => x.id === id)));
  const destaque = nivel === 7 ? 14 : nivel === 8 ? 15 : nivel === 9 ? 16 : 1;
  const aula = lista.find(x => x.id === escolha) ?? lista.find(x => x.id === destaque) ?? lista[0];
  if (!aula) return <p role="status">Não há aulas para este perfil.</p>;
  const grupo = mod.find(m => m.aulas.includes(aula.id))!;
  const acesso = (x:Item) => !!x.passos && (!mestre || !nivel || x.minimo <= nivel);
  const outras = lista.filter(x => grupo.aulas.includes(x.id));
  const guia = grupo.guia[passo];
  const relacionadas = (grupo.relacionadas ?? []).filter(id => lista.some(x => x.id === id));
  const nome = (x:Item) => x.titulo.split(" · ").at(-1);
  function escolher(id:number, indice=-1) {
    if(indice>=0) player.current?.querySelector("video")?.pause();
    selecionar(id); ler(indice);
    window.scrollTo(0,0);
  }
  const cor = (ativo:boolean) => ativo ? "bg-emerald-200 text-emerald-950" : "text-emerald-50 hover:bg-emerald-900";
  return <div className="grid min-w-0 gap-5 lg:grid-cols-[17rem_minmax(0,1fr)]">
    <aside className="min-w-0 space-y-3">
      {mestre && <label className="block text-sm font-semibold">Prévia por perfil
        <select className="mt-2 block w-full rounded-lg border border-emerald-700 bg-[#103729] p-2 text-white"
          aria-label="Prévia por perfil" value={previa} onChange={ev=>{selecionar(0);ler(-1);mudar(Number(ev.target.value))}}>
          <option value={0}>Todas as aulas</option>
          {perfis.map((n,i)=><option key={n} value={i+2}>{n}</option>)}
        </select>
      </label>}
      <div className="grid gap-2 sm:grid-cols-2 lg:hidden">
        <label className="min-w-0 text-sm font-bold">Módulo
          <select className="mt-1 block w-full rounded-lg bg-emerald-100 p-3 text-emerald-950"
            aria-label="Módulo" value={grupo.nome} onChange={ev=>escolher(mod.find(m=>m.nome===ev.target.value)!.aulas[0])}>
            {mod.map(m=><option key={m.nome}>{m.nome}</option>)}
          </select>
        </label>
        <label className="min-w-0 text-sm font-bold">Função
          <select className="mt-1 block w-full rounded-lg bg-emerald-100 p-3 text-emerald-950"
            aria-label="Função" value={guia?-passo-1:aula.id} onChange={ev=>{const v=Number(ev.target.value);v>0?escolher(v):escolher(aula.id,-v-1)}}>
            {outras.map(x=><option key={x.id} value={x.id}>{acesso(x)?"Vídeo":"Plano"} · {nome(x)}</option>)}
            {grupo.guia.map(([n],i)=><option key={n} value={-i-1}>Guia · {n}</option>)}
          </select>
        </label>
      </div>
      <nav aria-label="Módulos e funções" className="hidden space-y-1 lg:block">
        {mod.map(m=><div key={m.nome}>
          <button type="button" aria-pressed={m===grupo} onClick={()=>escolher(m.aulas[0])}
            className={"flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm font-bold "+cor(m===grupo)}>
            {m.nome}<span aria-hidden="true">{m===grupo?"▾":"›"}</span>
          </button>
          {m===grupo && <div className="ml-3 border-l border-emerald-800 py-1 pl-2 text-sm">
            {outras.map(x=><button key={x.id} type="button" aria-pressed={!guia && x.id===aula.id}
              onClick={()=>escolher(x.id)} className={"block w-full rounded-lg p-2 text-left "+cor(!guia&&aula.id===x.id)}>
              {acesso(x)?"▷ Vídeo":"Plano"} · {nome(x)}</button>)}
            {grupo.guia.map(([titulo],i)=><button type="button" key={titulo} aria-pressed={i===passo}
              onClick={()=>escolher(aula.id,i)} className={"block w-full rounded-lg p-2 text-left "+cor(i===passo)}>
              {i+1}. {titulo}</button>)}
          </div>}
        </div>)}
      </nav>
    </aside>
    <section className="min-w-0 space-y-4 pb-5 lg:sticky lg:top-4 lg:self-start" aria-label="Aula selecionada">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-2xl font-bold">{grupo.nome}</h2>
        {acesso(aula) && grupo.rota && (perfil==="plano" || mestre && !nivel) &&
          <a target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-emerald-200 underline underline-offset-4" href={`/${lang}/${grupo.rota}`}>Abrir módulo em outra aba ↗</a>}
      </div>
      <p className="max-w-3xl leading-relaxed text-emerald-100">{grupo.resumo}</p>
      {(nivel===7 || nivel===8) && <p className="rounded-lg bg-[#143c30] p-3 text-sm">Para apresentar ao pecuarista, escolha a tarefa e confira o plano indicado em cada aula. Confirme as condições comerciais antes de oferecer.</p>}
      <div className="flex flex-wrap gap-2">
        {outras.map(x=><button key={x.id} type="button" aria-pressed={!guia && x.id===aula.id}
          onClick={()=>escolher(x.id)} className={"rounded-lg border border-emerald-700 px-3 py-2 text-left text-sm font-medium first-letter:uppercase "+cor(!guia&&x.id===aula.id)}>
          {nome(x)} · {perfis[x.minimo-2]}
        </button>)}
      </div>
      {guia && <article aria-live="polite" className="space-y-4 rounded-2xl border border-emerald-800 bg-[#103729] p-5 sm:p-8">
        <p className="text-xs font-bold uppercase tracking-widest text-emerald-300">Guia · {passo+1} de {grupo.guia.length}</p>
        <h3 className="text-2xl font-bold">{guia[0]}</h3>
        <ol className="list-decimal space-y-3 pl-5 leading-relaxed marker:text-emerald-300">{guia[1].split(/(?<=\.) /).map((s,i)=><li key={i}>{s}</li>)}</ol>
        <div className="flex flex-wrap gap-5 text-sm font-bold text-emerald-200">
          {passo>0 && <button onClick={()=>escolher(aula.id,passo-1)}>← Anterior</button>}
          {passo+1<grupo.guia.length && <button onClick={()=>escolher(aula.id,passo+1)}>Próxima função →</button>}
          {acesso(aula)&&<button onClick={()=>escolher(aula.id)}>▷ Voltar à aula</button>}
        </div>
      </article>}
      {acesso(aula) && <div ref={player} hidden={!!guia} className="space-y-4">
        <div className="mx-auto max-w-[900px]"><Video key={perfil+"-"+previa+"-"+aula.id} perfil={perfil} id={aula.id}/></div>
        <h3 className="text-lg font-bold">Passo a passo</h3>
        <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed marker:font-bold marker:text-emerald-300">
          {aula.passos?.map((p,i)=><li key={i}>{p}</li>)}
        </ol>
      </div>}
      {!acesso(aula) && <div className="space-y-3 rounded-xl border border-emerald-700 bg-[#103729] p-5">
        <p>O vídeo “{aula.titulo}” está disponível a partir do plano {perfis[aula.minimo-2]}. Os guias deste módulo estão abertos para consulta.</p>
        <a href={`/${lang}/planos`} className="inline-block rounded-lg bg-emerald-200 px-4 py-2 font-bold text-emerald-950">Comparar planos</a>
      </div>}
      {!guia && <button className="rounded-lg border border-emerald-600 px-4 py-2 text-sm font-semibold text-emerald-100" onClick={()=>escolher(aula.id,0)}>Abrir guia · {grupo.guia[0][0]} →</button>}
      {!!relacionadas.length && <div className="flex flex-wrap items-center gap-3 border-t border-emerald-800 pt-4 text-sm">
        <strong>Aulas relacionadas</strong>
        {relacionadas.map(id=>{
          const x=lista.find(a=>a.id===id)!;
          const titulo=id===17?"Vacinação e clima · NURA Preventiva":id===18?"Pastagem · clima e lotação":mod.find(m=>m.aulas.includes(id))!.nome;
          return <button key={id} type="button" onClick={()=>escolher(id)} className="font-semibold text-emerald-200 underline underline-offset-4">
            {titulo}{!acesso(x)&&" · "+perfis[x.minimo-2]} →
          </button>
        })}
      </div>}
    </section>
  </div>;
}

function Estudio(){
  const [url, definir]=useState("");
  useEffect(()=>()=>{if(url) URL.revokeObjectURL(url)},[url]);
  return <details className="mt-4">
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
    <h2 className="text-xl font-bold">Revisão e campanha institucional</h2>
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
