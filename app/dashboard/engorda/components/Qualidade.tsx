"use client";

import {useState, useRef} from "react";
import type {ApuracaoCarcaca} from "@/app/lib/carcacas";

const campos = [
 ["escala","Escala de marmoreio"], ["nota","Nota conforme o laudo"],
 ["gordura","Gordura subcutânea (mm)",1000], ["area","Área de olho de lombo (cm²)",10000],
 ["acabamento","Acabamento"], ["ph","pH registrado",14],
 ["fria","Carcaça fria do mesmo grupo (kg)",1e9], ["horas","Horas pós-abate na leitura do pH",1e4],
 ["sistema","Sistema de classificação do laudo"], ["classe","Classe conforme laudo"],
 ["conformacao","Conformação SEUROP"], ["cobertura","Cobertura europeia (1 a 5)",5],
 ["maturidade","Maturidade fisiológica"], ["cor","Cor da carne e da gordura"],
 ["dieta","Dieta do lote"], ["raca","Raça ou cruzamento"],
 ["bonus","Bonificações já incluídas no líquido (R$)",1e9],
 ["penal","Penalizações já descontadas (R$)",1e9],
 ["custo","Custo total do grupo processado (R$)",1e10]
] as const;
const lista:readonly (readonly [typeof campos[number][0],string,number?])[]=campos;
type Ficha=Partial<Record<typeof campos[number][0],string>>;
const estilo="rounded-lg border border-emerald-600 bg-[#0b291f] p-2 text-white";
const real=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});
function validar(f:Ficha, quente:number){


 for(const [k,label,max] of lista){
  const v=f[k];
  if(v===undefined||v==="")continue;
  if(typeof v!=="string"||!v.trim()||v.length>90)return "Confira o campo "+label;
  if(max && (!/^\d+(\.\d{1,4})?$/.test(v)||Number(v)>max||(["custo","bonus","penal"].includes(k)&&!/^\d+(\.\d{1,2})?$/.test(v))||(["custo","area","ph"].includes(k)&&Number(v)===0)))return "Confira o campo "+label;
 }
 if(Boolean(f.nota)!==Boolean(f.escala))return "Informe a nota junto com a escala do laudo.";
 const escala=f.escala?.trim().toUpperCase();
 const nota=Number(f.nota);
 if(escala&&/\b(BMS|JMGA|MSA)\b/.test(escala)&&!/^\d+$/.test(f.nota??""))return "Use apenas números inteiros na escala indicada.";
 if(escala && /\b(BMS|JMGA)\b/.test(escala) && (!Number.isInteger(nota)||nota<1||nota>12))return "BMS japonês exige um inteiro de 1 a 12.";
 if(escala && /\bMSA\b/.test(escala) && (nota<100||nota>1190||nota%10!==0))return "MSA exige 100 a 1190, de 10 em 10.";
 if(escala && /SEUROP|EUROP/.test(escala))return "Use os campos de conformação e cobertura para SEUROP.";
 if(f.conformacao&&!/^[SEUROP][+-]?$/i.test(f.conformacao))return "Confira a conformação SEUROP.";
 if(f.cobertura&&!/^[1-5]$/.test(f.cobertura))return "Confira a cobertura de gordura.";
 if(f.fria&&(+f.fria<=0||+f.fria>quente))return "Confira os pesos frio e quente do mesmo grupo.";
 if(f.horas&&!f.ph)return "Informe o pH medido.";
 return "";
}

function Amostra({aberta=false}:{aberta?:boolean}){
 const tela=useRef<HTMLCanvasElement>(null);
 const [aviso,msg]=useState("");
 const [pts,pontos]=useState<number[][]>([]);
 const [pronta,pronto]=useState(false);
 const seq=useRef(0);
 async function carregar(file:File){
  const n=++seq.current;
  pontos([]);pronto(false);msg("");
  try{
   if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>12*1024*1024)throw Error();
   const img=await createImageBitmap(file);
   try{
    const c=tela.current;
    if(!c||n!==seq.current)return;
    const escala=Math.min(1,900/img.width,700/img.height);
    c.width=Math.round(img.width*escala);c.height=Math.round(img.height*escala);
    if(Math.min(c.width,c.height)<60)throw Error();
    c.getContext("2d")!.drawImage(img,0,0,c.width,c.height);pronto(true);
   }finally{img.close()}
  }catch{if(n===seq.current)msg("Use JPG, PNG ou WebP nítido de até 12 MB.")}
 }
 return <details open={aberta} className="mt-4 space-y-3">
  <summary className="cursor-pointer font-semibold">Foto do corte · leitura experimental</summary>
  <p>Use a imagem original sem reflexos. Toque no centro do músculo, longe da borda. A janela quadrada mede apenas pixels claros com pouca variação de cor. Luz e tecido conjuntivo interferem. Sem calibração para classificar marmoreio.</p>
  <label>Imagem local, sem envio<input className="block max-w-full" type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{const file=e.target.files?.[0];if(file)void carregar(file);e.target.value=""}}/></label>
  <div className="relative w-fit max-w-full">
   <canvas ref={tela} hidden={!pronta} className="max-w-full cursor-crosshair" onClick={e=>{
    const c=e.currentTarget,b=c.getBoundingClientRect(),x=(e.clientX-b.left)/b.width,y=(e.clientY-b.top)/b.height;
    const lado=Math.floor(Math.min(c.width,c.height)*0.25);
    const left=Math.floor(x*c.width-lado/2),top=Math.floor(y*c.height-lado/2);
    pontos([]);
    if(left<0||top<0||left+lado>c.width||top+lado>c.height)return msg("Escolha uma região mais central.");
    const d=c.getContext("2d")!.getImageData(left,top,lado,lado).data;
    let claros=0,validos=0;
    for(let i=0;i<d.length;i+=4){
     if(d[i+3]<250)continue;
     validos++;
     const min=Math.min(d[i],d[i+1],d[i+2]);
     if(min>=160&&Math.max(d[i],d[i+1],d[i+2])-min<60)claros++;
    }
    if(validos<lado*lado*0.95)return msg("Seleção com transparência. Escolha outra região.");
    if(claros===validos)return msg("Área inteiramente clara. Evite reflexos e a borda.");
    pontos([[left/c.width,top/c.height,lado/c.width,lado/c.height]]);
    msg((100*claros/validos).toFixed(1).replace(".",",")+"% de pixels claros na seleção. Não use como teor de gordura, nota ou base de pagamento.");
   }}/>
   {pts.map(([x,y,w,h])=><span key="amostra" className="pointer-events-none absolute border-2 border-yellow-300" style={{left:x*100+"%",top:y*100+"%",width:w*100+"%",height:h*100+"%"}}/>)}
  </div><p role="status">{aviso}</p>
 </details>
}

export default function Qualidade({registros,nome}:{registros:ApuracaoCarcaca[];nome:(id:string)=>string}){
 const [fichas,set]=useState<Record<string,Ficha>>({});
 const [erro,alertar]=useState("");
 const [escolha,escolher]=useState("");
 const chave=(r:ApuracaoCarcaca)=>JSON.stringify([r.engorda_id,r.referencia,r.data_abate,r.frigorifico,r.peso_vivo_kg,r.carcaca_kg,r.recebidos,r.descarte_frigorifico]);
 const r=registros.find(t=>chave(t)===escolha)??registros[0];
 if(!r)return <ConferenciaAvulsa/>;
 const id=chave(r), ficha=fichas[id]??{};
 const erroFicha=validar(ficha,r.carcaca_kg);
 async function abrir(file:File){
  try{
   if(file.size>16384)throw Error();
   const obj=JSON.parse(await file.text());
   if(obj.versao!==1||obj.lote!==id||!obj.ficha||typeof obj.ficha!=="object"||Array.isArray(obj.ficha))throw Error();
   const f:Ficha=Object.fromEntries(campos.map(([k])=>[k,obj.ficha[k]??""]));
   if(validar(f,r!.carcaca_kg)||!Object.values(f).some(Boolean))throw Error();
   if(Object.values(ficha).some(Boolean)&&!window.confirm("Substituir a ficha aberta deste lote?"))return;
   set(old=>({...old,[id]:f}));alertar("");
  }catch{alertar("Confira o arquivo, o lote e o romaneio. A ficha não foi aberta.")}
 }
 return <section className="space-y-4 rounded-2xl border border-emerald-800 bg-[#103729] p-5">
  <h2 className="text-xl font-bold">NURA Meat Intelligence 360°</h2>
  <p>Ficha local por romaneio. Baixe antes de sair ou atualizar a página. Os campos ficam apenas nesta sessão da tela e no arquivo. Guarde-o em local privado.</p>
  <label className="grid gap-1">Lote do laudo<select value={id} className={estilo} onChange={e=>{escolher(e.target.value);alertar("")}}>{registros.map(t=><option key={chave(t)} value={chave(t)}>{nome(t.engorda_id)} · {t.referencia} · {t.data_abate}</option>)}</select></label>
  <Contexto key={id} r={r}/>
  <p>Copie a classe USDA ou KAPE no campo Classe. Para marmoreio, use a escala do laudo, como JMGA BMS ou MSA. Não há conversão ou certificação.</p>
  <div className="grid gap-3 sm:grid-cols-2">
   {lista.map(([k,label,max])=><label key={k} className="grid gap-1 text-sm">{label}
   <input name={k} className={estilo} maxLength={90} inputMode={max?"decimal":"text"} value={ficha[k]??""} onChange={e=>{
    const v=max?e.target.value.replace(",","."):e.target.value;
    set(old=>({...old,[id]:{...old[id],[k]:v}}));alertar("");
   }}/></label>)}
  </div>
  <p>Transcreva os dados do laudo do mesmo grupo. Use vírgula ou ponto decimal, sem separador de milhar. Deixe em branco o que não foi medido.</p>
  {(erro||erroFicha)&&<p role="alert" className="text-amber-200">{erro||erroFicha}</p>}
  <div className="flex flex-wrap items-center gap-4">
   {!erroFicha&&Object.values(ficha).some(Boolean)&&<a className="rounded-lg bg-emerald-200 px-4 py-2 font-bold text-green-950" download={"laudo-"+r.engorda_id+".json"} href={"data:application/json;charset=utf-8,"+encodeURIComponent(JSON.stringify({versao:1,lote:id,ficha}))}>Baixar ficha</a>}
   <label>Abrir ficha<input className="block max-w-full" type="file" accept=".json" onChange={e=>{const f=e.target.files?.[0];if(f)void abrir(f);e.target.value=""}}/></label>
  </div>
  {new Set(registros.map(t=>fichas[chave(t)]?.escala?.trim().toUpperCase()).filter(Boolean)).size>1&&<p role="alert">Escalas diferentes. Não compare as notas de marmoreio.</p>}
  <h3 className="text-lg font-bold">Comparar dieta, genética e resultado</h3>
  <div className="grid gap-3 lg:grid-cols-3">{registros.map(t=>{
   const f=fichas[chave(t)]??{},liquido=t.valor_liquido_brl;
   const custo=Number(f.custo),ok=!validar(f,t.carcaca_kg);
   const resultado=ok&&t.recebidos===t.fazenda_total-t.descarte_fazenda&&liquido!=null&&custo>0?Math.round(liquido*100)-Math.round(custo*100):null;
   return <article key={chave(t)} className="space-y-2 break-words rounded-xl bg-[#08291f] p-4">
    <strong>{nome(t.engorda_id)} · {t.referencia}</strong>
    <p>Rendimento {(100*t.carcaca_kg/t.peso_vivo_kg).toFixed(2)}%</p>
    {ok?<>
    {f.fria&&<p>Perda no resfriamento {((1-Number(f.fria)/t.carcaca_kg)*100).toFixed(2)}%</p>}
    <p>{f.sistema} {f.classe} {f.conformacao} {f.cobertura} {f.maturidade} {f.cor}</p><p>{f.dieta||"Dieta pendente"} · {f.raca||"Raça pendente"}</p>
    <p>Marmoreio {f.nota?f.nota+" ("+f.escala+")":"sem nota"}</p>
    <p>Gordura {f.gordura?f.gordura+" mm":"—"} · AOL {f.area?f.area+" cm²":"—"} · pH {f.ph||"—"} {f.ph&&(f.horas?f.horas+" h após abate":"(horário pendente)")} · {f.acabamento||"Acabamento pendente"}</p>
    <p>{f.bonus&&f.penal?"Ajuste já incluído no líquido "+real.format(Number(f.bonus)-Number(f.penal)):"Confira bônus e penalizações no extrato."}</p>
    <p className="font-semibold text-emerald-200">CFO · {resultado===null?"Confira cabeças, líquido e custo total.":"Resultado "+real.format(resultado/100)+" · retorno sobre custo "+(resultado/Math.round(custo*100)*100).toFixed(1)+"%"}</p>
    {resultado!==null&&<p>{resultado<0?"NURA · Revise custos, descartes e descontos.":"NURA · Confira se todos os custos foram incluídos."}</p>}</>:<p>Revise os campos da ficha.</p>}
    {t.recebidos!==t.fazenda_total-t.descarte_fazenda&&<p>Confira a divergência de cabeças antes de comparar.</p>}
   </article>
  })}</div>
  <p>NURA · Compare a mesma escala e o mesmo padrão de abate. Diferenças entre lotes não isolam o efeito da dieta ou da genética. O cálculo local usa líquido menos custo, sem lançar valores no Financeiro.</p>
  <Amostra key={id}/>
 </section>
}

function Contexto({r}:{r:ApuracaoCarcaca}){
 const [texto,mostrar]=useState("");
 async function consultar(){
  mostrar("Consultando…");
  try{
   const res=await fetch("/api/engorda/carcacas?contexto=1&lote="+encodeURIComponent(r.engorda_id),{cache:"no-store"});
   const x=await res.json();
   if(!res.ok||x.referencia!==r.referencia||x.data!==r.data_abate)throw Error();
   mostrar("Histórico do lote até o abate · "+x.animais+" animais vinculados · Raças: "+(x.racas.join(", ")||"—")+
     " · Piquetes de origem: "+(x.piquetes.join(", ")||"—")+" · Aplicações nutricionais no período dos vínculos: "+(x.nutricao??"—")+
     " · Eventos financeiros: "+(x.eventos??"—")+". Confira quais animais compõem o romaneio. O histórico não substitui o custo do grupo.");
  }catch{mostrar("Histórico incompleto ou indisponível. Consulte o Dossiê e confira o romaneio.")}
 }
 return <div><button type="button" className={estilo} disabled={texto==="Consultando…"} onClick={consultar}>Conferir histórico do lote</button>
 <p role="status">{texto}</p></div>
}

function ConferenciaAvulsa(){
 const [escala,definirEscala]=useState("");
 const [nota,definirNota]=useState("");
 const aviso=validar({escala,nota},0);
 return <section className="space-y-4 rounded-2xl border border-emerald-700 bg-[#103729] p-5">
  <h2 className="text-xl font-bold">Marmoreio · conferência sem romaneio</h2>
  <p>Abra uma foto sem cadastrar bovino ou lote. A leitura experimental mostra pixels claros e não determina a nota de marmoreio.</p>
  <Amostra aberta/>
  <h3 className="font-bold">Conferir a nota do laudo</h3>
  <div className="grid gap-3 sm:grid-cols-2">
   <label className="grid gap-1">Escala do laudo
    <select className={estilo} value={escala} onChange={e=>{definirEscala(e.target.value);definirNota("")}}>
     <option value="">Escolha a escala</option><option>JMGA BMS</option><option>MSA</option>
    </select>
   </label>
   <label className="grid gap-1">Nota informada
    <input className={estilo} inputMode="numeric" maxLength={4} value={nota} onChange={e=>definirNota(e.target.value)}/>
   </label>
  </div>
  <p role="status" className="text-emerald-100">{aviso||(nota?"Nota dentro da faixa da escala selecionada. A conferência não certifica o laudo.":"Use a escala indicada pelo frigorífico.")}</p>
  <p className="text-sm">Foto e nota ficam somente nesta tela. Para preencher a ficha por lote, selecione um lote com apuração salva. A conferência avulsa não é transferida para a ficha.</p>
 </section>
}
