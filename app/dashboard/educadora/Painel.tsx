"use client";

import { useEffect, useState } from "react";
import { abrirEducadora, campanha, biblioteca, vitrine } from "./acoes";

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

const grupos=["","Início","Início","Rebanho","Pastagem","Financeiro","Financeiro","Engorda","Nutrição","CFO","Planilha","Linha do Tempo","Gestão","Meat Intelligence","Cooperativa","RTV","Admin Master","Rebanho","Pastagem","Diretoria","Meat Intelligence","Nutrição","Meat Intelligence","Meat Intelligence"];
type Item={id:number;titulo:string;minimo:number;passos?:string[]};
const descricoes=["","","","","","","Compare o resultado do mês com a receita e confira a margem antes de exportar.","Acompanhe as pesagens e o ganho médio diário do lote.","Consulte a NURA sobre dietas, aplicações e custos.","Interprete o radar financeiro e as recomendações do CFO.","Importe uma planilha e confira quantos registros entraram.","Reconstrua a sequência de eventos da propriedade.","Cruze indicadores operacionais e financeiros na revisão da gestão.","Compare o peso vivo e o peso de carcaça quente por lote.","","","","","","","Diferencie fotos de carcaça e de corte e confira o marmoreio.","Organize o catálogo de insumos e confira o custo das aplicações.","Registre a escala, a nota e os dados do laudo do frigorífico.","Calcule o retorno do grupo sem somar bonificações duas vezes."];
function Biblioteca({perfil,es=false}:{perfil:Perfil;es?:boolean}){
 const [previa,mudar]=useState(6);
 const [lista,carregar]=useState<Item[]|null>(null);
 const [id,selecionar]=useState(0);
 useEffect(()=>{
  let atual=true;
  carregar(null);selecionar(0);
  Promise.all([biblioteca(perfil,perfil==="master"?previa:undefined),perfil==="plano"?vitrine(perfil):Promise.resolve([])])
   .then(([a,b])=>{
    if(!atual)return;
    const itens:Item[]=[...a,...b.filter(x=>!a.some(y=>y.id===x.id))];
    const destaque=itens.find(x=>x.minimo===7||x.minimo===8);
    carregar(itens);selecionar(destaque?.id??a[0]?.id??0);
   }).catch(()=>{if(atual)carregar([])});
  return ()=>{atual=false}
 },[perfil,previa]);
 const aula=lista?.find(x=>x.id===id);
 const comercial=perfil==="rtv"||perfil==="cooperativa"||(perfil==="master"&&[7,8].includes(previa));
 const secoes=Array.from(new Set(lista?.map(x=>grupos[x.id])));
 return <div lang="pt-BR" className="mt-4 min-w-0 space-y-4 rounded-xl bg-[#092d23] p-3 text-white">
  {perfil==="master"&&<label className="block text-sm">Prévia por perfil
    <select className="mt-1 block w-full rounded-lg bg-white p-2 text-emerald-950" value={previa} onChange={ev=>{carregar(null);mudar(+ev.target.value)}}>
     {perfis.map((nome,i)=><option key={nome} value={i+2}>{nome}</option>)}
    </select></label>}
  {comercial&&<div className="space-y-2 text-sm"><strong>Como apresentar os planos ao pecuarista</strong>
   <p>Comece pela tarefa que ele quer resolver. Escolha o módulo e mostre o vídeo. A etiqueta indica o primeiro plano com essa aula. Confirme os benefícios na página de planos antes de oferecer.</p>
   <p>{(perfil==="rtv"||perfil==="master"&&previa===8)?"Use seu link de indicação e confira o funil após a contratação.":"Confira as vagas do pacote e os convites já enviados antes de chamar um cooperado."}</p></div>}
  {!lista?<p role="status">Consultando aulas…</p>:!aula?<p role="status">Não foi possível confirmar as aulas deste perfil.</p>:
   <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(10rem,14rem)_minmax(0,1fr)]">
    <nav aria-label="Módulos de vídeo" className="max-h-48 space-y-3 overflow-y-auto pr-1 lg:max-h-[34rem]">
     {secoes.map(g=><div key={g}>
       <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-emerald-300">{g}</h3>
       {lista.filter(x=>grupos[x.id]===g).map(x=><button type="button" key={x.id} aria-pressed={id===x.id}
         onClick={()=>selecionar(x.id)} className={"block w-full rounded-lg p-2 text-left text-sm "+(id===x.id?"bg-emerald-200 text-emerald-950":"hover:bg-emerald-900")}>
         {x.passos?"▷ ":""}{x.titulo.split(" · ").at(-1)}
         <span className="block text-xs opacity-90">{x.passos?"":"Disponível a partir de "}{perfis[x.minimo-2]}</span>
       </button>)}
     </div>)}
    </nav>
    <div className="min-w-0 space-y-3">
     <h3 className="text-lg font-bold">{aula.titulo}</h3>
     {aula.passos?<><Video key={perfil+"-"+previa+"-"+id} perfil={perfil} id={id}/>
      <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed">{aula.passos.map((p,i)=><li key={i}>{p}</li>)}</ol>
      {id===22&&<p className="text-sm">Sem lote, use Conferir marmoreio sem lote para consultar uma foto ou verificar a faixa da nota.</p>}</>:
      <div className="space-y-4 rounded-xl border border-emerald-700 p-5">
       <p>{descricoes[id]}</p><p>Esta aula faz parte do plano {perfis[aula.minimo-2]} e dos planos superiores.</p>
       <a href={es?"/es/planos":"/pt/planos"} className="inline-block rounded-lg bg-emerald-200 p-3 font-bold text-emerald-950">Comparar planos</a>
      </div>}
    </div>
   </div>}
 </div>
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
      <div><h2 className="font-bold">{es?"Aprende con NURA":"NURA Audiovisual · Aprenda a usar o painel"}</h2>
        <p className="text-sm text-emerald-100">{es?"Guía paso a paso en portugués":perfil==="rtv"?"Da indicação à carteira de clientes":perfil==="cooperativa"?"Pacotes, convites e ativações":"Escolha um módulo e assista à demonstração passo a passo."}</p>
      </div>
      <button type="button" aria-expanded={aberta} onClick={()=>abrir(!aberta)} className="rounded-xl bg-emerald-200 px-4 py-2 text-sm font-bold text-emerald-950">
        {aberta?(es?"Cerrar":"Fechar"):(es?"Ver guía":"Assistir às aulas")}
      </button>
    </div>
    {aberta && <Biblioteca perfil={perfil} es={es}/>}
  </section>;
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
    <h2 id="educadora" className="scroll-mt-8 text-xl font-bold">NURA Educadora 360°</h2>
    <p className="text-sm text-emerald-100">NURA Audiovisual · Selecione um perfil e uma aula para assistir à demonstração.</p>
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
