"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ambientes, areas, categorias, drenagens, fertilidades, opcoesUF, perfilUF, sistemas, situacoes, type PlanejamentoRegional as Plano } from "@/app/services/pastagem/planejamentoRegional";

const cls="w-full rounded-xl border border-emerald-400/25 bg-[#0F2A1A] px-3 py-2 text-sm text-white";
const links = [
  ["/dashboard/pastagem#orcamento-forrageiro", "Orçamento forrageiro"],
  ["/dashboard/rebanho", "Registros do rebanho"],
  ["/dashboard/engorda", "Lotes e pesagens"],
  ["/dashboard/engorda/nutricao", "Nutrição NURA"],
] as const;
type Previsao = { temperature_c:number; relative_humidity:number; time:string };
type Props = { estado?:string|null; municipio?:string|null; previsao?:Previsao|null; precisao?:string|null };

export default function PlanejamentoRegional({estado, municipio, previsao, precisao}:Props) {
  const [form,setForm]=useState({uf:perfilUF(estado)?.uf ?? "",ambiente:"desconhecido",situacao:"desconhecida",drenagem:"desconhecida",fertilidade:"desconhecida",area:"desconhecida",categoria:"desconhecida",sistema:"desconhecido"});
  const [plano,setPlano]=useState<Plano|null>(null), [erro,setErro]=useState(""), [ocupado,setOcupado]=useState(false);
  const perfil=perfilUF(form.uf);
  function alterar(chave:keyof typeof form,valor:string) {
    setForm(atual=>({...atual,[chave]:valor,...(chave==="uf"?{ambiente:"desconhecido"}:{})}));
    setPlano(null); setErro("");
  }
  async function consultar(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if(ocupado || !perfil) return;
    setOcupado(true);setErro("");setPlano(null);
    try {
      const res=await fetch("/api/pastagem/planejamento-regional?"+new URLSearchParams(form),{credentials:"same-origin",cache:"no-store"});
      const payload=await res.json().catch(()=>null);
      if(!res.ok || !payload?.ok || payload.data?.natureza!=="planejamento_orientativo_sem_gravacao") {
        throw new Error(res.status===401||res.status===403?"Recurso disponível para contas com acesso à Pastagem.":payload?.error||"Planejamento indisponível.");
      }
      setPlano(payload.data);
    } catch(e) {setErro(e instanceof Error?e.message:"Não foi possível consultar.");} finally {setOcupado(false);}
  }
  const campos: Array<{key:Exclude<keyof typeof form,"uf">;label:string;options:Array<[string,string]>}>=[
    {key:"ambiente",label:"Ambiente da área (confirmar em campo)",options:[["desconhecido","Não confirmado"],...(perfil?.ambientes??[]).map(z=>[z,ambientes[z]] as [string,string])]},
    {key:"situacao",label:"Condição local observada",options:Object.entries(situacoes)},
    {key:"drenagem",label:"Drenagem do solo",options:Object.entries(drenagens)},
    {key:"fertilidade",label:"Fertilidade (análise de solo)",options:Object.entries(fertilidades)},
    {key:"area",label:"Uso atual da área",options:Object.entries(areas)},
    {key:"categoria",label:"Fase do rebanho",options:Object.entries(categorias)},
    {key:"sistema",label:"Sistema produtivo",options:Object.entries(sistemas)},
  ];
  return (
    <section id="planejamento-regional" className="scroll-mt-6 rounded-3xl border border-emerald-400/20 bg-[#102f20] p-5 text-emerald-50 md:p-6">
      <h2 className="text-2xl font-black">Planejamento regional do rebanho</h2>
      <p className="mt-2 text-sm text-emerald-100/80">27 UFs · adaptação forrageira, suplementação, acabamento e seleção de longo prazo. O estado orienta a triagem; confirme as condições reais da propriedade.</p>
      {estado && form.uf===estado && municipio && <p className="mt-2 text-sm text-emerald-200">Localidade cadastrada: {municipio} / {estado}</p>}
      {estado && form.uf===estado && previsao && (
        <p className="mt-2 rounded-xl border border-emerald-400/15 p-3 text-xs text-emerald-100/80">
          UltraClima · previsão MET Norway ({precisao==="property"?"coordenada cadastrada":precisao==="municipality"?"referência municipal":"referência regional"}): {previsao.temperature_c.toLocaleString("pt-BR")} °C, umidade {previsao.relative_humidity.toLocaleString("pt-BR")}%. Data da previsão: {previsao.time}. Não representa medição de campo nem determina a estação.
        </p>
      )}
      <form onSubmit={consultar} className="mt-5 space-y-4">
        <fieldset disabled={ocupado} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="flex flex-col gap-1 text-sm font-semibold">UF
            <select required className={cls} value={form.uf} onChange={e=>alterar("uf",e.target.value)}>
              <option value="">Selecione o estado</option>
              {opcoesUF.map(u=><option key={u.sigla} value={u.sigla}>{u.nome} ({u.sigla})</option>)}
            </select>
          </label>
          {campos.map(c=><label key={c.key} className="flex flex-col gap-1 text-sm font-semibold">{c.label}
            <select className={cls} value={form[c.key]} onChange={e=>alterar(c.key,e.target.value)}>
              {c.options.map(([k,v])=><option key={k} value={k}>{v}</option>)}
            </select>
          </label>)}
        </fieldset>
        {perfil && <p className="text-sm text-emerald-100/80"><strong>{perfil.regiao}:</strong> {perfil.foco}</p>}
        <button type="submit" disabled={ocupado||!perfil} className="rounded-xl bg-emerald-400 px-5 py-3 font-bold text-[#0F2A1A] disabled:opacity-50">{ocupado?"Consultando...":"Gerar plano orientativo"}</button>
      </form>
      {erro && <p role="alert" className="mt-4 text-red-200">{erro}</p>}
      {plano && <div aria-live="polite" className="mt-6 space-y-5">
        <div className="rounded-xl border border-emerald-400/25 p-4">
          <h3 className="font-bold">Triagem de forrageiras — aptidão ainda não confirmada</h3>
          {plano.candidatos.length?<ul className="mt-2 list-disc space-y-2 pl-5 text-sm">{plano.candidatos.map(v=><li key={v}>{v}</li>)}</ul>:<p className="mt-2 text-sm text-amber-200">Nenhuma nova forrageira indicada nas condições informadas.</p>}
          {plano.alertas.length>0&&<ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-amber-200">{plano.alertas.map(v=><li key={v}>{v}</li>)}</ul>}
        </div>
        <div>
          <h3 className="font-bold">Suplementação e adaptação</h3>
          <ul className="mt-2 list-disc space-y-2 pl-5 text-sm">{plano.suplementacao.map(v=><li key={v}>{v}</li>)}</ul>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {plano.horizontes.map(h=><article className="rounded-xl border border-emerald-400/20 bg-[#173d2a] p-4" key={h.prazo}>
            <p className="text-xs font-semibold text-emerald-300">{h.prazo}</p>
            <h3 className="mt-1 font-bold">{h.titulo}</h3>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{h.acoes.map(a=><li key={a}>{a}</li>)}</ul>
            <p className="mt-3 text-xs text-emerald-100/80">Indicadores a registrar: {h.indicadores.join(" · ")}</p>
          </article>)}
        </div>
        <nav aria-label="Módulos de acompanhamento" className="flex flex-wrap gap-2">
          {links.map(([url,label])=><Link className="rounded-lg border border-emerald-400/20 px-3 py-2 text-sm font-semibold text-emerald-200" key={url} href={url}>{label}</Link>)}
        </nav>
        <details className="rounded-xl border border-emerald-400/20 p-4 text-sm">
          <summary className="cursor-pointer font-semibold">Fontes e limitações ({plano.fontes.length} referências)</summary>
          <ul className="my-3 list-disc space-y-1 pl-5">{plano.limites.map(v=><li key={v}>{v}</li>)}</ul>
          <ul className="list-disc space-y-1 pl-5">{plano.fontes.map(f=><li key={f.id}><a href={f.url} target="_blank" rel="noreferrer" className="underline text-emerald-300">{f.nome}</a></li>)}</ul>
          <p className="mt-2 text-xs">Versão: {plano.versao}. Referências comerciais não representam parceria nem indicação de compra.</p>
        </details>
        <p className="text-xs text-emerald-100/75">Nenhum dado deste planejamento foi gravado. Não é prescrição de dieta, cultivar ou acasalamento.</p>
      </div>}
    </section>
  );
}
