"use client";
import { useState } from "react";

type Conta = { apelido:string; banco:string; final:string; criado_em:string };
const campo="w-full rounded-lg border border-emerald-400/25 bg-[#0F2A1A] p-2 text-white";
export default function ContasBancarias() {
  const [contas,setContas]=useState<Conta[]|null>(null);
  const [arquivo,setArquivo]=useState<File|null>(null);
  const [apelido,setApelido]=useState("");
  const [codificacao,setCodificacao]=useState("auto");
  const [confirmar,setConfirmar]=useState(false);
  const [mensagem,setMensagem]=useState("");
  const [ocupado,setOcupado]=useState(false);
  async function carregar() {
    const r=await fetch("/api/financeiro/contas-bancarias",{cache:"no-store"});
    const data=await r.json();
    if (!r.ok||!Array.isArray(data.contas)) throw new Error(r.status===401?"Entre na sua conta.":r.status===403?"Cadastro bancário disponível conforme o plano Profissional ou superior.":"Cadastro bancário indisponível.");
    setContas(data.contas);
  }
  async function consultar() {
    setOcupado(true); setMensagem("");
    try { await carregar(); } catch(e) { setContas(null); setMensagem(e instanceof Error?e.message:"Consulta indisponível."); }
    finally { setOcupado(false); }
  }
  async function salvar(e:React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); if(ocupado||!arquivo||!confirmar||!apelido.trim())return;
    setOcupado(true);setMensagem("");
    try {
      const f=new FormData();
      f.set("extrato",arquivo);f.set("apelido",apelido);f.set("confirmar","sim");f.set("codificacao",codificacao);
      const r=await fetch("/api/financeiro/contas-bancarias",{method:"POST",body:f,cache:"no-store"});
      const d=await r.json();
      if(!r.ok||d.ok!==true)throw new Error(typeof d.erro==="string"?d.erro:"Cadastro não confirmado.");
      setArquivo(null);setApelido("");setConfirmar(false);
      setMensagem(d.status==="existente"?"Conta já cadastrada. Nenhum duplicado criado.":"Conta cadastrada.");
      try { await carregar(); } catch { setMensagem("Cadastro confirmado. Atualize a lista quando a conexão voltar."); }
    }catch(e){setMensagem(e instanceof Error?e.message:"Cadastro não confirmado.");}
    finally {setOcupado(false);}
  }
  return <section className="space-y-3 rounded-xl border border-emerald-400/20 p-4 text-emerald-50">
    <h2 className="text-lg font-bold">Contas bancárias</h2>
    <p className="text-sm">Cadastre uma conta própria pelo extrato OFX, QFX ou QBO em BRL. Não é necessário informar senha bancária. O extrato é lido para identificação; este cadastro não arquiva nem contabiliza transações.</p>
    <button type="button" disabled={ocupado} className="rounded-lg bg-emerald-400 px-3 py-2 font-semibold text-[#0F2A1A] disabled:opacity-50" onClick={()=>void consultar()}>{contas===null?"Consultar minhas contas":"Atualizar contas"}</button>
    {contas!==null&&<>
      <ul className="space-y-1 text-sm">{contas.map((c,i)=><li key={i}>{c.apelido} · Banco {c.banco} · Final {c.final}</li>)}</ul>
      {contas.length===0&&<p className="text-sm">Nenhuma conta cadastrada.</p>}
      <form onSubmit={salvar} className="grid gap-2">
        <label className="text-sm">Apelido da conta<input className={campo} value={apelido} onChange={e=>setApelido(e.target.value)} required maxLength={80}/></label>
        <label className="text-sm">Extrato da conta (até 2 MB)<input className={campo} type="file" accept=".ofx,.qfx,.qbo" onChange={e=>{setArquivo(e.target.files?.[0]??null);setConfirmar(false);e.target.value="";}} required={arquivo===null}/></label>
        {arquivo&&<p className="text-xs">Arquivo selecionado: {arquivo.name}</p>}
        <label className="text-sm">Codificação<select className={campo} value={codificacao} onChange={e=>setCodificacao(e.target.value)}><option value="auto">Automática</option><option value="utf-8">UTF-8</option><option value="windows-1252">Windows-1252</option></select></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={confirmar} onChange={e=>setConfirmar(e.target.checked)} required/> Declaro que esta conta pertence à minha atividade e autorizo sua identificação pelo extrato.</label>
        <button disabled={ocupado||!arquivo||!confirmar||!apelido.trim()} className="rounded-lg bg-emerald-400 px-3 py-2 font-bold text-[#0F2A1A] disabled:opacity-50">Cadastrar conta bancária</button>
      </form>
    </>}
    {mensagem&&<p role="status" className="text-sm">{mensagem}</p>}
  </section>;
}
