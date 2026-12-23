"use client";

import Qualidade from "./Qualidade";
import CopiaTemporaria from "@/app/dashboard/components/CopiaTemporaria";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import MeatIntelligencePanel from "@/app/dashboard/components/MeatIntelligencePanel";
import DossieLote from "@/app/dashboard/components/DossieLote";
import {
  validarApuracao, indicadoresCarcaca, type ApuracaoCarcaca, type TipoFoto, TIPOS_FOTO,
} from "@/app/lib/carcacas";

type Lote = { id: string; lote: string | null };
type Fotos = Partial<Record<TipoFoto, string>> & { erro?: boolean };
type Resposta = { lotes: Lote[]; registros: ApuracaoCarcaca[]; fotos: Record<string, Fotos> };
const API = "/api/engorda/carcacas";
const card = "space-y-4 rounded-2xl border border-emerald-800 bg-[#173828] p-5";
const campo = "rounded-lg border border-emerald-700 bg-[#102d21] px-3 py-2 text-sm text-emerald-50";
const botao = "rounded-lg bg-emerald-400 px-4 py-2 text-sm font-bold text-emerald-950 disabled:opacity-50";
const numero = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

const campos = [
  ["data_abate", "Data do abate", "date"],
  ["frigorifico", "Frigorífico", "text"],
  ["referencia", "Referência do romaneio", "text"],
  ["fazenda_total", "Cabeças avaliadas na fazenda", "number"],
  ["descarte_fazenda", "Cabeças descartadas na fazenda", "number"],
  ["recebidos", "Cabeças recebidas no frigorífico", "number"],
  ["descarte_frigorifico", "Cabeças descartadas no frigorífico", "number"],
  ["peso_saida_fazenda_kg", "Peso do grupo na saída da fazenda (kg, opcional)", "number"],
  ["peso_recepcao_kg", "Peso do mesmo grupo na recepção (kg, opcional)", "number"],
  ["peso_vivo_kg", "Peso vivo do grupo processado (kg)", "number"],
  ["carcaca_kg", "Peso de carcaça quente do mesmo grupo (kg)", "number"],
  ["valor_liquido_brl", "Valor líquido do grupo (R$, opcional)", "number"],
] as const;

const opcionais = ["valor_liquido_brl", "peso_saida_fazenda_kg", "peso_recepcao_kg"];
const abas = ["Comparar lotes", "Dados e fotos", "Qualidade", "Rastreabilidade", "Dossiê"] as const;
const nomeFoto: Record<TipoFoto, string> = { carcaca: "Carcaça", carne: "Carne" };

async function chamar(url: string, init?: RequestInit) {
  const resposta = await fetch(url, { cache: "no-store", ...init });
  const dados = await resposta.json().catch(() => null);
  if (!resposta.ok || !dados) throw new Error(dados?.erro ?? "Meat Intelligence indisponível.");
  return dados;
}

function converterNumero(valor: FormDataEntryValue | null) {
  const texto = String(valor ?? "").trim();
  return texto ? Number(texto.replace(",", ".")) : null;
}

async function prepararFoto(arquivo: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(arquivo.type) || arquivo.size > 12 * 1024 * 1024) {
    throw new Error("Use JPG, PNG ou WebP de até 12 MB.");
  }
  const bitmap = await createImageBitmap(arquivo);
  try {
    const escala = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * escala));
    canvas.height = Math.max(1, Math.round(bitmap.height * escala));
    const contexto = canvas.getContext("2d");
    if (!contexto) throw new Error("Não foi possível preparar a foto.");
    contexto.fillStyle = "#fff";
    contexto.fillRect(0, 0, canvas.width, canvas.height);
    contexto.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(
      blob => blob ? resolve(blob) : reject(new Error("Não foi possível converter a foto.")), "image/jpeg", 0.8,
    ));
  } finally {
    bitmap.close();
  }
}

export default function MeatWorkspace({ lang, titular }: { lang: "pt" | "es"; titular?:string }) {
  const [aba, setAba] = useState<(typeof abas)[number]>("Comparar lotes");
  const [selecao, setSelecao] = useState(["", "", ""]);
  const [dados, setDados] = useState<Resposta | null>(null);
  const [erro, setErro] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [loteEdicao, setLoteEdicao] = useState("");
  const [previa, setPrevia] = useState<Record<string, string> | null>(null);
  const [revisao, setRevisao] = useState(0);
  const ids = selecao.filter(Boolean);
  const query = new URLSearchParams(ids.map(id => ["lote", id])).toString();
  const loteAtual = ids.includes(loteEdicao) ? loteEdicao : ids[0];
  const registroAtual = dados?.registros.find(r => r.engorda_id === loteAtual);
  const nomeLote = (id: string) => dados?.lotes.find(lote => lote.id === id)?.lote || id;

  useEffect(() => {
    const controller = new AbortController();
    setCarregando(true);
    setErro("");
    chamar(API + "?" + query, { signal: controller.signal }).then((resposta: Resposta) => {
      if (resposta.registros.some(r=>!validarApuracao(r))) {
        resposta.registros=resposta.registros.filter(validarApuracao);
        if (!controller.signal.aborted) setErro("Apuração inválida omitida. Confira o romaneio em Dados e fotos.");
      }
      if (!controller.signal.aborted) setDados(resposta);
    }).catch(cause => {
      if (!controller.signal.aborted) {
        setDados(null);
        setErro(cause.message);
      }
    }).finally(() => {
      if (!controller.signal.aborted) setCarregando(false);
    });
    return () => controller.abort();
  }, [query, revisao]);

  async function salvar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!loteAtual || ocupado) return;
    const form = new FormData(event.currentTarget);
    const valores = Object.fromEntries(campos.map(([chave, , tipo]) => [
      chave, tipo === "number" ? converterNumero(form.get(chave)) : String(form.get(chave) ?? "").trim(),
    ]));
    await executar(async () => {
      await chamar(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...valores, engorda_id: loteAtual }),
      });
      setPrevia(null);
    }, "Apuração salva.");
  }

  async function executar(acao: () => Promise<void>, sucesso: string, atualizar = true) {
    setOcupado(true);
    setErro("");
    setMensagem("");
    try {
      await acao();
      setMensagem(sucesso);
      if (atualizar) setRevisao(n => n + 1);
    } catch (cause) {
      setErro(cause instanceof Error ? cause.message : "Não foi possível concluir.");
    } finally {
      setOcupado(false);
    }
  }

  async function importar(arquivo: File) {
    await executar(async () => {
      if (!/\.(csv|xlsx|xls)$/i.test(arquivo.name) || arquivo.size > 1024 * 1024) {
        throw new Error("Use CSV ou Excel de até 1 MB.");
      }
      const xlsx = await import("xlsx");
      const livro = xlsx.read(await arquivo.arrayBuffer(), { type: "array" });
      const linhas = xlsx.utils.sheet_to_json<Record<string, string | number>>(livro.Sheets[livro.SheetNames[0]], { raw: false });
      if (linhas.length !== 1 || campos.some(([chave]) =>
        !opcionais.includes(chave) && !Object.hasOwn(linhas[0], chave))) {
        throw new Error("Importe uma linha por lote e mantenha os nomes das colunas do modelo.");
      }
      setPrevia(Object.fromEntries(campos.map(([chave, , tipo]) => {
        const texto = String(linhas[0][chave] ?? "").trim();
        const valor = tipo === "number" ? texto.replace(",", ".") : texto;
        if (tipo === "number" && valor && !/^\d+(\.\d+)?$/.test(valor)) {
          throw new Error("Use números sem separador de milhares na coluna " + chave + ".");
        }
        return [chave, valor];
      })));
    }, "Prévia carregada. Confira os dados e salve para vincular ao lote.", false);
  }

  async function enviarFoto(tipo: TipoFoto, arquivo: File) {
    if (!loteAtual || ocupado) return;
    await executar(async () => {
      const foto = await prepararFoto(arquivo);
      const form = new FormData();
      form.set("lote", loteAtual);
      form.set("tipo", tipo);
      form.set("foto", foto, tipo + ".jpg");
      await chamar(API, { method: "POST", body: form });
    }, "Foto vinculada ao lote.", false);
  }

  const registros = selecao.flatMap((id, i) => {
    const registro = dados?.registros.find(item => item.engorda_id === id);
    return registro ? [{ registro, bloco: "ABC"[i], ...indicadoresCarcaca(registro) }] : [];
  });

  const [destino,verDestino]=useState(false);
  const [novo,retorno]=useState("");
  useEffect(()=>{
    if(!dados)return;
    const url=new URL(window.location.href);
    const id=url.searchParams.get("novo");
    if(!id||!dados.lotes.some(l=>l.id===id))return;
    url.searchParams.delete("novo");
    window.history.replaceState(window.history.state,"",url);
    retorno(id);setSelecao([id,"",""]);setAba("Qualidade");verDestino(true);
  },[dados]);
  const vivo=registros.reduce((s,x)=>s+x.registro.peso_vivo_kg,0);
  const quente=registros.reduce((s,x)=>s+x.registro.carcaca_kg,0);
  const processados=registros.reduce((s,x)=>s+x.registro.recebidos-x.registro.descarte_frigorifico,0);
  return (
    <main className="min-h-screen bg-[#102d21] p-4 text-emerald-50 sm:p-6">
      <div className="mx-auto grid max-w-[1480px] gap-5 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className={card + " self-start lg:sticky lg:top-5"}>
          <Link href={"/" + lang + "/dashboard/engorda"} className="text-sm font-bold text-emerald-200 underline">Voltar à Engorda</Link>
          <Link href={"/" + lang + "/dashboard/pastagem#planejamento-regional"} className="block text-sm font-bold text-emerald-200 underline">Planejar desenvolvimento de carcaça</Link>
          <nav aria-label="Meat Intelligence" className="grid gap-1">
            {abas.map(item => <button key={item} type="button" onClick={() => {
              setAba(item);
              if (item === "Comparar lotes" && aba !== item) setRevisao(n => n + 1);
            }} aria-current={aba === item ? "page" : undefined}
              className={"rounded-lg px-3 py-2 text-left text-sm font-semibold hover:bg-emerald-900 " + (aba === item ? "bg-emerald-900" : "")}>{item}</button>)}
          </nav>
        </aside>
        <div className="min-w-0 space-y-5">
          <header className={card}>
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-300">NURA · Engorda</p>
            <h1 className="text-3xl font-black">Meat Intelligence 360°</h1>
            {dados && !carregando && aba==="Comparar lotes" && <>
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                {[
                  ["Lotes disponíveis",String(dados.lotes.length)],
                  ["Processados",processados?numero.format(processados):"—"],
                  ["Carcaça quente",quente?numero.format(quente)+" kg":"—"],
                  ["Rendimento conjunto",vivo?numero.format(100*quente/vivo)+"%":"—"]
                ].map(([titulo,valor])=><div className="rounded-xl border border-emerald-800 bg-[#0b291f] p-4" key={titulo}>
                  <p className="text-sm text-emerald-100">{titulo}</p>
                  <p className="mt-2 text-2xl font-bold text-emerald-300">{valor}</p>
                </div>)}
              </div>
              <p className="text-sm">{registros.length?registros.length+" de "+ids.length+" lotes selecionados com apuração. O rendimento usa a soma dos pesos de carcaça dividida pela soma dos pesos vivos.":"Os indicadores aparecem após selecionar um lote com romaneio salvo."}</p>
            </>}
          </header>
          {erro && <p role="alert" className="text-amber-200">{erro}</p>}
          {mensagem && <p role="status">{mensagem}</p>}
          {carregando && <p role="status">Consultando lotes…</p>}
          {dados && (aba === "Comparar lotes" || aba === "Dados e fotos" || aba === "Qualidade") && (
            <section className={card}>
              {dados.lotes.length>0 ? <>
              <h2 className="font-bold">Selecione até três lotes</h2>
              <div className="grid gap-3 sm:grid-cols-3">
                {selecao.map((id, i) => <label key={i} className="grid gap-1 text-sm">
                  Lote {"ABC"[i]}
                  <select className={campo} value={id} disabled={ocupado} onChange={ev => {
                    setPrevia(null);
                    setSelecao(atual => atual.map((valor, j) => i === j ? ev.target.value : valor));
                  }}>
                    <option value="">Selecione</option>
                    {dados.lotes.filter(lote => lote.id === id || !ids.includes(lote.id)).map(lote =>
                      <option key={lote.id} value={lote.id}>{lote.lote || lote.id}</option>)}
                  </select>
                </label>)}
              </div>
              </> : <>
                <p>Você ainda não tem lotes na Engorda. Para conferir uma foto do corte ou a escala do laudo, não precisa cadastrar bovinos.</p>
                <div className="flex flex-wrap gap-3">
                  {aba!=="Qualidade" && <button type="button" className={botao} onClick={()=>setAba("Qualidade")}>Conferir marmoreio sem lote</button>}
                  <Link href={"/dashboard/engorda/novo?meat="+lang} className="rounded-lg border border-emerald-500 px-4 py-2 text-sm font-bold">Cadastrar lote na Engorda →</Link>
                </div>
              </>}
              {aba==="Qualidade" && !carregando && ids.some(id=>!registros.some(x=>x.registro.engorda_id===id)) &&
                <div className="space-y-2">
                  <p>Para vincular a ficha ao lote, salve o romaneio em Dados e fotos.</p>
                  {ids.filter(id=>!registros.some(x=>x.registro.engorda_id===id)).map(id=>
                    <button className={botao+" mr-2"} key={id} type="button" onClick={()=>{setLoteEdicao(id);setPrevia(null);setAba("Dados e fotos")}}>Preencher romaneio · {nomeLote(id)}</button>)}
                </div>}
              {aba==="Dados e fotos" && !loteAtual && dados.lotes.length>0 && <p>Escolha um lote acima para preencher o romaneio.</p>}
            </section>
          )}
          {dados && !carregando && aba==="Comparar lotes" && <section className={card}>
            <h2 className="text-xl font-bold">Do lote ao resultado</h2>
            <div className="grid gap-3 md:grid-cols-3">
              {([["Dados e fotos","01 · Romaneio","Pesos, descartes e fotos da carcaça e do corte."],["Qualidade","02 · Laudo e marmoreio","Escala, nota, peso frio, pH e resultado sobre o custo."],["Dossiê","03 · Origem do lote","Confira brincos, origem e datas de entrada."]] as const).map(([destino,titulo,detalhe])=>
                <button key={titulo} type="button" className="rounded-xl border border-emerald-700 p-4 text-left hover:bg-emerald-900" onClick={()=>{setAba(destino);window.scrollTo(0,0)}}>
                  <strong className="text-emerald-300">{titulo} →</strong>
                  <span className="mt-2 block text-sm">{detalhe}</span>
                </button>)}
            </div>
          </section>}
          {dados && !carregando && aba === "Comparar lotes" && !!ids.length && (
            <section className={card}>
              <h2 className="text-xl font-bold">Rendimento e descarte por lote</h2>
              <p className="text-sm text-emerald-100">Confira as diferenças de contagem e as etapas com descarte registrado. Peso, composição do lote e critérios do frigorífico precisam ser considerados ao investigar as causas.</p>
              {!registros.length && <p>Registre a apuração dos lotes selecionados em Dados e fotos.</p>}
              {(["rendimento", "descarteFazendaPct", "descarteFrigorificoPct"] as const).map((chave, i) => registros.length > 0 && (
                <div key={chave} className="space-y-2">
                  <h3 className="font-semibold">{["Rendimento de carcaça quente", "Descarte na fazenda · sobre avaliados", "Descarte no frigorífico · sobre recebidos"][i]}</h3>
                  {registros.map(item => <div key={item.bloco} className="grid grid-cols-[minmax(6rem,1fr)_2fr_auto] items-center gap-3 text-sm">
                    <span className="break-words">{item.bloco} · {nomeLote(item.registro.engorda_id)}</span>
                    <progress className="h-3 w-full accent-emerald-400" max={100} value={item[chave]} aria-label={nomeLote(item.registro.engorda_id)} />
                    <span>{numero.format(item[chave])}%</span>
                  </div>)}
                </div>
              ))}
              <div className="grid gap-3 xl:grid-cols-3">
                {ids.map(id => {
                  const item = registros.find(r => r.registro.engorda_id === id);
                  const fotos = dados.fotos[id];
                  return <article key={id} className="space-y-2 rounded-xl border border-emerald-700 p-4 text-sm">
                    <h3 className="font-bold">{nomeLote(id)}</h3>
                    {item ? <>
                      <p>{item.registro.frigorifico} · {item.registro.data_abate} · {item.registro.referencia}</p>
                      <p>Descartados · fazenda {item.registro.descarte_fazenda} / frigorífico {item.registro.descarte_frigorifico}</p>
                      <p>Recebidos menos enviados · {item.divergencia > 0 ? "+" : ""}{item.divergencia}</p>
                      {item.diferencaPesoTransporte !== null && <p>Recepção menos saída da fazenda · {item.diferencaPesoTransporte > 0 ? "+" : ""}{numero.format(item.diferencaPesoTransporte)} kg</p>}
                      <p>Carcaça quente · {numero.format(item.registro.carcaca_kg)} kg · {numero.format(item.kgPorAnimal)} kg/animal</p>
                      {item.valorPorKg !== null && <p>Líquido informado · {moeda.format(item.registro.valor_liquido_brl!)} · {moeda.format(item.valorPorKg)}/kg</p>}
                    </> : <p>Apuração pendente.</p>}
                    {fotos?.erro && <p>Fotos indisponíveis nesta consulta.</p>}
                    {TIPOS_FOTO.map(tipo => fotos?.[tipo] && <figure key={tipo}>
                      <img src={fotos[tipo]} alt={nomeFoto[tipo] + " · " + nomeLote(id)} loading="lazy" referrerPolicy="no-referrer" className="h-40 w-full rounded object-contain" />
                      <figcaption>{nomeFoto[tipo]}</figcaption>
                    </figure>)}
                  </article>;
                })}
              </div>
              <button type="button" onClick={() => setRevisao(n => n + 1)} className="text-sm font-bold underline">Atualizar registros e fotos</button>
            </section>
          )}
          {dados && !carregando && aba === "Dados e fotos" && loteAtual && (
            <section className={card}>
              <h2 className="text-xl font-bold">Apuração do lote</h2>
              <label className="grid gap-1 text-sm">Lote a editar
                <select value={loteAtual} disabled={ocupado} className={campo} onChange={ev => {
                  setLoteEdicao(ev.target.value); setPrevia(null);
                }}>{ids.map(id => <option key={id} value={id}>{nomeLote(id)}</option>)}</select>
              </label>
              <p className="text-sm text-emerald-100">Informe descartes de cabeças inteiras, com zero quando medido. Use o mesmo conjunto de animais no peso vivo e na carcaça quente. O rendimento é peso da carcaça dividido pelo peso vivo.</p>
              <div className="flex flex-wrap items-center gap-3">
                <label className="grid gap-1 text-sm">Importar apuração · CSV ou Excel
                  <input type="file" accept=".csv,.xlsx,.xls" disabled={ocupado} onChange={ev => {
                    const arquivo = ev.target.files?.[0];
                    if (arquivo) void importar(arquivo);
                    ev.target.value = "";
                  }} />
                </label>
                <a className="text-sm font-bold underline" download="modelo-apuracao.csv"
                  href={"data:text/csv;charset=utf-8," + encodeURIComponent(campos.map(c => c[0]).join(";") + "\r\n")}>Baixar modelo CSV</a>
              </div>
              <CopiaTemporaria key={loteAtual} formatos={["csv", "xlsx", "xls"]} limiteMB={1}
                bloqueado={ocupado || !!previa} revisar={importar} />
              <p className="text-xs text-emerald-100">Uma linha por lote. Informe a data no formato AAAA-MM-DD.</p>
              <form key={loteAtual + ":" + revisao + ":" + JSON.stringify(previa)} onSubmit={salvar} className="grid gap-3 sm:grid-cols-2">
                {campos.map(([chave, rotulo, tipo]) => <label key={chave} className="grid gap-1 text-sm">
                  {rotulo}
                  <input name={chave} type={tipo} defaultValue={previa?.[chave] ?? registroAtual?.[chave] ?? ""}
                    className={campo} maxLength={tipo === "text" ? 120 : undefined} min={tipo === "number" ? 0 : undefined}
                    step={tipo === "number" ? "any" : undefined} required={!opcionais.includes(chave)} />
                </label>)}
                <div className="sm:col-span-2"><button className={botao} disabled={ocupado}>Salvar apuração</button></div>
              </form>
              <div className="grid gap-4 border-t border-emerald-800 pt-4 sm:grid-cols-2">
                {TIPOS_FOTO.map(tipo => <label key={tipo} className="grid gap-1 text-sm">
                  {nomeFoto[tipo]} · adicionar ou substituir foto
                  <input type="file" accept="image/jpeg,image/png,image/webp" disabled={ocupado} onChange={event => {
                    const arquivo = event.target.files?.[0];
                    if (arquivo) void enviarFoto(tipo, arquivo);
                    event.target.value = "";
                  }} />
                </label>)}
              </div>
            </section>
          )}
          {dados && <section hidden={aba!=="Qualidade"&&aba!=="Comparar lotes"} className={card}>
            <button type="button" className="text-left text-lg font-bold text-emerald-200" aria-expanded={destino}
             onClick={()=>verDestino(!destino)}>{destino?"−":"+"} Meta de venda · mercado, corte e qualidade</button>
            <p className="text-sm">Defina o que seu comprador exige antes do abate. Você pode começar sem lote.</p>
            <div hidden={!destino}><Meta novo={novo} key={titular} titular={titular} lotes={dados.lotes} lang={lang}
              selecionar={id=>{setPrevia(null);setLoteEdicao(id);setSelecao([id,"",""]);setAba("Qualidade");window.scrollTo(0,0)}}/></div>
          </section>}
          {dados && <div hidden={aba !== "Qualidade" || carregando}>
            <Qualidade registros={registros.map(t=>t.registro)} nome={nomeLote}/>
          </div>}
          {dados && aba === "Rastreabilidade" && <MeatIntelligencePanel lang={lang} expandido />}
          {dados && aba === "Dossiê" && <DossieLote lang={lang} lotes={dados.lotes} />}
        </div>
      </div>
    </main>
  );
}

const mercados=["Brasil","União Europeia","Estados Unidos","Japão","Coreia do Sul","Outros mercados asiáticos","Outro mercado"];
const cortes=["Carcaça","Contrafilé","Ancho","Picanha","Filé-mignon","Outro corte"];
type Alvo={mercado:string;corte:string;padrao:string;criterio:string;lote:string;vinculo:string};
const vazio:Alvo={mercado:"",corte:"",padrao:"",criterio:"",lote:"",vinculo:""};
function Meta({novo,titular,lotes,lang,selecionar}:{novo:string;titular?:string;lotes:Lote[];lang:string;selecionar:(id:string)=>void}){
 const [meta,set]=useState(vazio);
 const [aviso,msg]=useState("");
 const [salva,marcar]=useState(false);
 const chave="meat:meta:"+titular;
 useEffect(()=>{
  if(!titular)return;
  try{
   const obj=JSON.parse(sessionStorage.getItem(chave)||"null");
   if(obj&&Object.keys(vazio).every(k=>typeof obj[k]==="string"&&obj[k].length<=150)){
    set(obj);marcar(true);
   }
  }catch{msg("O navegador não permite recuperar a meta nesta aba.")}
 },[chave,titular]);
 function alterar(k:keyof Alvo,v:string){set({...meta,[k]:v,...(k==="lote"?{vinculo:""}:{})});marcar(false);msg("")}
 useEffect(()=>{
  if(novo){set(m=>({...m,lote:novo,vinculo:""}));marcar(false);msg("Novo lote selecionado. Confira a meta e guarde para confirmar o vínculo.")}
 },[novo]);
 const [fontes,origens]=useState<{id:string;animal:string|null;origem:string|null}[]>([]);
 const [status,info]=useState("");
 useEffect(()=>{
  const c=new AbortController();
  origens([]);info("");
  if(!meta.lote)return;
  info("Consultando vínculos do lote…");
  fetch("/api/engorda/animais?visao=meat-intelligence&lote_id="+encodeURIComponent(meta.lote),{cache:"no-store",signal:c.signal})
   .then(async r=>{if(!r.ok)throw Error();return r.json()})
   .then(x=>{
    if(c.signal.aborted)return;
    if(!Array.isArray(x.associations))throw Error();
    origens(x.associations);
    info(x.proximo_cursor?"Exibindo os primeiros 100 vínculos. Confira os demais no Dossiê.":x.associations.length?"":"Sem vínculo individual registrado. É possível manter a meta para o lote.");
   }).catch(()=>{if(!c.signal.aborted)info("Vínculos indisponíveis. Confira o Dossiê.")});
  return ()=>c.abort();
 },[meta.lote]);
 const alvo=lotes.find(l=>l.id===meta.lote);
 function salvar(){
  if(!meta.mercado||!meta.corte||!meta.criterio.trim())return msg("Escolha o mercado e o corte e informe o objetivo de qualidade.");
  if(meta.vinculo&&!fontes.some(x=>x.id===meta.vinculo))return msg("Revise o vínculo do bovino com o lote.");
  if(meta.lote&&!alvo)return msg("Selecione um lote disponível.");
  try{
   if(titular)sessionStorage.setItem(chave,JSON.stringify(meta));
   marcar(true);msg(titular?"Meta guardada nesta aba.":"Meta mantida nesta tela.");
  }catch{msg("Armazenamento indisponível. Mantenha a tela aberta.")}
 }
 return <div className="space-y-3">
  <div className="grid gap-3 sm:grid-cols-2">
   {([["mercado","Mercado de destino",mercados],["corte","Carcaça ou corte",cortes]] as const).map(([k,label,opcoes])=>
    <label key={k} className="grid gap-1">{label}<select className={campo} value={meta[k]} onChange={e=>alterar(k,e.target.value)}>
     <option value="">Escolha</option>{opcoes.map(v=><option key={v}>{v}</option>)}</select></label>)}
   <label className="grid gap-1">Padrão solicitado pelo comprador<select className={campo} value={meta.padrao} onChange={e=>alterar("padrao",e.target.value)}>
    <option value="">A confirmar</option>{["Especificação brasileira","SEUROP","USDA","JMGA / BMS","KAPE","MSA","Outro"].map(x=><option key={x}>{x}</option>)}</select></label>
   <label className="grid gap-1">Qualidade desejada<input maxLength={150} value={meta.criterio} className={campo} placeholder="Ex. acabamento, peso, escala e faixa de marmoreio" onChange={e=>alterar("criterio",e.target.value)}/></label>
   <label className="grid gap-1">Lote da meta<select className={campo} value={alvo?meta.lote:""} onChange={e=>alterar("lote",e.target.value)}>
    <option value="">Vincular depois</option>{lotes.map(x=><option key={x.id} value={x.id}>{x.lote||x.id}</option>)}</select></label>
  </div>
  {alvo&&<div><p className="text-sm">{status}</p>
   {!!fontes.length&&<label className="grid gap-1">Rebanho e Pastagem · vínculo de referência
    <select value={meta.vinculo} className={campo} onChange={e=>alterar("vinculo",e.target.value)}>
     <option value="">Lote inteiro</option>
     {fontes.map(x=><option key={x.id} value={x.id}>{x.animal||"Sem brinco"} · {x.origem||"Origem pendente"}</option>)}
    </select></label>}
  </div>}
  <p className="text-sm">A meta fica nesta aba até você fechá-la. Uma nova meta substitui a anterior. Confirme os critérios com o comprador. A escolha não comprova a habilitação para exportar.</p>
  <div className="flex flex-wrap items-center gap-3">
   <button type="button" className={botao} onClick={salvar}>Guardar meta nesta aba</button>
   {salva&&alvo&&<button type="button" className={botao} onClick={()=>selecionar(alvo.id)}>Abrir qualidade de {alvo.lote||alvo.id}</button>}
   {salva&&!alvo&&<Link href={"/dashboard/engorda/novo?meat="+lang} className="underline">Cadastrar lote na Engorda</Link>}
   <button type="button" className="underline" onClick={()=>{set(vazio);marcar(false);msg("");try{if(titular)sessionStorage.removeItem(chave)}catch{msg("Feche a aba para apagar a meta.")}}}>Limpar meta</button>
  </div>
  <p role="status">{aviso}</p>
  {salva&&<p>{meta.mercado} · {meta.corte} · {meta.padrao||"Padrão a confirmar"} · {meta.criterio}. {alvo?"Em Qualidade, confira os animais e piquetes no histórico após salvar a apuração.":"Cadastre o lote pelo atalho para voltar com ele selecionado."}</p>}
 </div>
}
