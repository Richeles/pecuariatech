"use client";
import { useCallback, useEffect, useState } from "react";

type Scope = "all" | "admin_master" | "other_tenants" | "legacy";
type Status = "available" | "empty" | "partial" | "unavailable";
type Movement = {
  recordRef:string|null; holderRef:string|null; scope:"admin_master"|"other_tenants";
  date:string|null; type:string|null; value:number|null; category:string|null;
  description:string|null; origin:string; createdAt:string|null;
};
type LegacyMovement = {
  recordRef:string|null; holderRef:string|null;
  ownerStatus:"profile_found"|"profile_missing"|"not_available";
  scope:"legacy_unreconciled"; source:string; date:string|null; type:string|null;
  rawType:string|null; value:number|null; category:string|null; description:string|null;
  createdAt:string|null;
};
type GatewayEvent = {
  eventRef:string|null; holderRef:string|null; source:string|null; event:string|null;
  plan:string|null; period:string|null; value:number|null; currency:string|null;
  occurredAt:string|null; validated:boolean|null; invalidationReason:string|null;
};
type Report = {
  authorized:true; generatedAt:string; scope:Scope; complete:boolean;
  period:{firstDate:string|null;lastDate:string|null};
  page:{current:number;pageSize:number;totalPages:number;totalRecords:number};
  officialLedger:{source:string;status:Status;totalRecords:number|null;pageRecords:number;complete:boolean;records:Movement[];note:string};
  summary:{
    adminMaster:{records:number;receipts:number;expenses:number;result:number;receiptsCount:number;expensesCount:number};
    otherTenants:{records:number;holders:number;receipts:number;expenses:number;result:number;receiptsCount:number;expensesCount:number};
    combinedPlatform:{records:number;receipts:number;expenses:number;result:number};
  };
  legacy:{status:Status;totalRecords:number;receipts:number;expenses:number;result:number;records:LegacyMovement[];
    sources:Array<{source:string;status:Status;totalRecords:number|null;includedRecords:number;note:string}>;note:string};
  gateway:{status:Status;totalEvents:number|null;validatedEvents:number|null;unvalidatedEvents:number|null;records:GatewayEvent[];note:string};
  notes:string[];
};

const money=(v:number|null|undefined)=>v===null||v===undefined?"Não consolidado":v.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const dateText=(v:string|null|undefined)=>v?new Date(v.slice(0,10)+"T12:00:00").toLocaleDateString("pt-BR"):"Sem data";
const statusText:Record<Status,string>={available:"Consulta concluída",empty:"Sem registros",partial:"Parcial",unavailable:"Indisponível"};
const pill:Record<Status,string>={available:"bg-emerald-100 text-emerald-900",empty:"bg-stone-100 text-stone-700",partial:"bg-amber-100 text-amber-900",unavailable:"bg-rose-100 text-rose-900"};
const scopeLabel:Record<Scope,string>={all:"Todas as movimentações oficiais",admin_master:"Somente Admin Master",other_tenants:"Outros titulares",legacy:"Fontes legadas não conciliadas"};

export default function NuraFinancialLedger(){
  const [scope,setScope]=useState<Scope>("all");
  const [page,setPage]=useState(1);
  const [report,setReport]=useState<Report|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState<string|null>(null);

  const load=useCallback(async()=>{
    setLoading(true);setError(null);
    try{
      const query=new URLSearchParams({mode:"finance",page:String(page),pageSize:"50",scope});
      const response=await fetch("/api/admin/nura?"+query.toString(),{
        method:"GET",credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}
      });
      const payload=await response.json().catch(()=>null);
      if(!response.ok||!payload?.ok)throw new Error(payload?.error||"Não foi possível consultar o razão financeiro.");
      setReport(payload as Report);
    }catch(cause){
      setError(cause instanceof Error?cause.message:"Falha ao consultar o razão financeiro.");setReport(null);
    }finally{setLoading(false);}
  },[page,scope]);
  useEffect(()=>{void load();},[load]);

  const totalRecords=scope==="legacy"?(report?.legacy.totalRecords??0):(report?.page.totalRecords??0);
  const totalPages=report?.page.totalPages??1;
  const rows=scope==="legacy"?(report?.legacy.records??[]):(report?.officialLedger.records??[]);

  return <section className="overflow-hidden rounded-3xl border border-[#cddfc4] bg-[#edf4ed] shadow-sm">
    <header className="bg-gradient-to-r from-[#e4efdc] via-[#edf5e7] to-[#dcebd3] px-6 py-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.22em] text-[#557b4d]">Controladoria · razão financeiro</p>
          <h2 className="mt-2 text-2xl font-black text-[#173b27]">Movimentações históricas</h2>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#526b50]">Consulta sem filtro de datas. O razão oficial reúne as fontes financeiras atuais; origens legadas e eventos de gateway permanecem separados até conciliação.</p>
        </div>
        <button type="button" onClick={()=>void load()} disabled={loading} className="rounded-xl border border-[#b9ceb0] bg-[#edf4ed] px-4 py-2 text-xs font-bold text-[#214b2f] hover:bg-[#dfeadf] disabled:opacity-50">{loading?"Atualizando…":"Atualizar razão"}</button>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-[#557564]">
        <span className={"rounded-full px-3 py-1 font-bold "+(report?.officialLedger.complete?"bg-emerald-100 text-emerald-900":"bg-amber-100 text-amber-900")}>{report?.officialLedger.complete?"Razão oficial integralmente consultado":"Razão oficial parcial"}</span>
        {report?.legacy.status==="partial"?<span className="rounded-full bg-amber-100 px-3 py-1 font-bold text-amber-900">Fontes legadas aguardam conciliação</span>:null}
        <span>{report?.period.firstDate&&report?.period.lastDate?"Período: "+dateText(report.period.firstDate)+" a "+dateText(report.period.lastDate):"Período não consolidado"}</span>
        {report?<span>Leitura: {new Date(report.generatedAt).toLocaleString("pt-BR",{timeZone:"America/Cuiaba"})}</span>:null}
      </div>
    </header>

    {error?<div className="m-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900" role="alert">{error}</div>:null}

    {report?<div className="space-y-6 p-5 sm:p-6">
      <div className="grid gap-3 md:grid-cols-3">
        <SummaryCard title="Admin Master" amount={report.summary.adminMaster.result} detail={report.summary.adminMaster.records+" movimentos · "+money(report.summary.adminMaster.receipts)+" entradas · "+money(report.summary.adminMaster.expenses)+" saídas"}/>
        <SummaryCard title="Outros titulares" amount={report.summary.otherTenants.result} detail={report.summary.otherTenants.records+" movimentos · "+report.summary.otherTenants.holders+" titulares"} note="Não representa receita da PecuariaTech."/>
        <div className="rounded-2xl border border-[#d4e2cb] bg-[#e1ebe2] p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-[#617b5b]">Total da plataforma</p>
          <p className="mt-2 text-2xl font-black text-[#173b27]">{report.summary.combinedPlatform.records.toLocaleString("pt-BR")} movimentos</p>
          <p className="mt-1 text-xs text-[#617b5b]">{money(report.summary.combinedPlatform.receipts)} entradas · {money(report.summary.combinedPlatform.expenses)} saídas</p>
          <p className="mt-1 text-[11px] font-semibold text-[#617b5b]">Visão combinada; não é caixa ou faturamento corporativo.</p>
        </div>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h3 className="text-lg font-black text-[#173b27]">{scopeLabel[scope]}</h3><p className="mt-1 text-xs text-[#617b5b]">{scope==="legacy"?"Fontes fora do razão unificado; não somar automaticamente.":totalRecords.toLocaleString("pt-BR")+" registro(s) na fonte filtrada."}</p></div>
        <label className="flex flex-col gap-1 text-xs font-bold text-[#526b50]">Escopo da consulta
          <select value={scope} onChange={e=>{setScope(e.target.value as Scope);setPage(1);}} className="rounded-xl border border-[#cddfc4] bg-[#eff5ef] px-3 py-2 text-sm text-[#173b27]">
            <option value="all">Todas as movimentações oficiais</option>
            <option value="admin_master">Admin Master</option>
            <option value="other_tenants">Outros titulares</option>
            <option value="legacy">Fontes legadas não conciliadas</option>
          </select>
        </label>
      </div>

      {scope==="legacy"?<LegacyTable records={rows as LegacyMovement[]}/>:<div className="overflow-x-auto rounded-2xl border border-[#d4e2cb]">
        <table className="min-w-full border-collapse text-left text-xs">
          <thead className="bg-[#dfeadf] text-[#31533a]"><tr><th className="px-3 py-3 font-black">Data</th><th className="px-3 py-3 font-black">Movimentação</th><th className="px-3 py-3 font-black">Titular</th><th className="px-3 py-3 font-black">Origem</th><th className="px-3 py-3 text-right font-black">Valor</th></tr></thead>
          <tbody>{report.officialLedger.records.map((row,i)=><tr key={row.recordRef??i} className="border-t border-[#e0ead9] odd:bg-[#edf4ed] even:bg-[#e3ede4]">
            <td className="whitespace-nowrap px-3 py-3 text-[#526b50]">{dateText(row.date)}</td>
            <td className="min-w-[220px] px-3 py-3"><p className="font-bold text-[#173b27]">{row.description??"Sem descrição"}</p><p className="mt-1 text-[10px] text-[#71866b]">{row.category??"Sem categoria"} · {row.type??"Tipo não classificado"}</p></td>
            <td className="whitespace-nowrap px-3 py-3 text-[#526b50]">{row.scope==="admin_master"?"Admin Master":row.holderRef??"Titular não identificado"}</td>
            <td className="whitespace-nowrap px-3 py-3 text-[#526b50]">{row.origin}</td>
            <td className={"whitespace-nowrap px-3 py-3 text-right font-black "+(row.type==="receita"?"text-emerald-800":"text-[#8a4e38]")}>{money(row.value)}</td>
          </tr>)}</tbody>
        </table>
        {report.officialLedger.records.length===0?<p className="p-5 text-sm text-[#617b5b]">Nenhum registro nesta página. Isso não equivale a falha de consulta.</p>:null}
      </div>}

      {scope!=="legacy"?<p className="rounded-xl bg-[#e6efe6] p-3 text-xs leading-relaxed text-[#526b50]">{report.officialLedger.note}</p>:null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[#617b5b]">Página {report.page.current} de {report.page.totalPages} · {totalRecords.toLocaleString("pt-BR")} registro(s)</p>
        <div className="flex gap-2">
          <button type="button" onClick={()=>setPage(p=>Math.max(1,p-1))} disabled={loading||page<=1} className="rounded-xl border border-[#cddfc4] bg-[#eff5ef] px-4 py-2 text-xs font-bold text-[#31533a] disabled:opacity-40">Anterior</button>
          <button type="button" onClick={()=>setPage(p=>Math.min(totalPages,p+1))} disabled={loading||page>=totalPages} className="rounded-xl border border-[#cddfc4] bg-[#eff5ef] px-4 py-2 text-xs font-bold text-[#31533a] disabled:opacity-40">Próxima</button>
        </div>
      </div>

      {scope!=="admin_master"&&scope!=="other_tenants"?<section className="rounded-2xl border border-amber-200 bg-[#fff9e9] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-black text-amber-950">Fontes históricas legadas</h3><StatusPill status={report.legacy.status}/></div>
        <p className="mt-2 text-xs leading-relaxed text-amber-950">{report.legacy.note}</p>
        <p className="mt-3 text-sm font-black text-amber-950">{report.legacy.totalRecords} registro(s) · {money(report.legacy.result)} resultado matemático não conciliado</p>
        {scope==="all"?<LegacyTable records={report.legacy.records}/>:null}
        <div className="mt-3 space-y-2">{report.legacy.sources.map(source=><div key={source.source} className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-200 pt-2 text-[11px] text-amber-950"><span>{source.source}</span><span>{source.totalRecords??"n/d"} · {statusText[source.status]}</span></div>)}</div>
      </section>:null}

      <section className="rounded-2xl border border-[#d4e2cb] bg-[#e5eee5] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-black text-[#173b27]">Eventos Mercado Pago</h3><StatusPill status={report.gateway.status}/></div>
        <p className="mt-2 text-xs leading-relaxed text-[#526b50]">{report.gateway.note}</p>
        <p className="mt-3 text-sm font-black text-[#173b27]">{report.gateway.totalEvents??"n/d"} evento(s) · {report.gateway.validatedEvents??"n/d"} validados · {report.gateway.unvalidatedEvents??"n/d"} não validados</p>
        {report.gateway.records.map((event,i)=><div key={event.eventRef??i} className="mt-3 rounded-xl border border-[#d4e2cb] bg-[#edf4ed] p-3 text-xs"><p className="font-bold text-[#173b27]">{event.source} · {event.event}</p><p className="mt-1 text-[#526b50]">{dateText(event.occurredAt)} · {event.plan??"Plano n/d"} · {money(event.value)}</p><p className="mt-1 font-semibold text-amber-800">{event.validated===true?"Marcado como validado":"Não validado; não tratar como recebimento conciliado"}</p>{event.invalidationReason?<p className="mt-1 text-[#526b50]">{event.invalidationReason}</p>:null}</div>)}
      </section>
      <div className="rounded-xl border border-[#d4e2cb] bg-[#e3ede4] p-4"><h3 className="font-black text-[#173b27]">Regras de leitura executiva</h3>{report.notes.map((note,i)=><p key={i} className="mt-2 text-xs leading-relaxed text-[#526b50]">• {note}</p>)}</div>
    </div>:!loading&&!error?<p className="p-6 text-sm text-[#617b5b]">Aguardando consulta financeira.</p>:<p className="p-6 text-sm text-[#617b5b]">Lendo o histórico oficial e as fontes auxiliares…</p>}
  </section>;
}

function SummaryCard({title,amount,detail,note}:{title:string;amount:number;detail:string;note?:string}){
  return <article className="rounded-2xl border border-[#d4e2cb] bg-[#e3ede4] p-4"><p className="text-xs font-bold uppercase tracking-wide text-[#617b5b]">{title}</p><p className="mt-2 text-2xl font-black text-[#173b27]">{money(amount)}</p><p className="mt-1 text-xs text-[#617b5b]">{detail}</p>{note?<p className="mt-1 text-[11px] text-[#617b5b]">{note}</p>:null}</article>;
}
function StatusPill({status}:{status:Status}){
  return <span className={"rounded-full px-3 py-1 text-[10px] font-black "+pill[status]}>{statusText[status]}</span>;
}
function LegacyTable({records}:{records:LegacyMovement[]}){
  if(records.length===0)return <p className="mt-3 text-xs text-amber-900">Nenhuma linha legada foi carregada nesta visualização.</p>;
  return <div className="mt-3 max-h-[420px] overflow-auto rounded-xl border border-amber-200"><table className="min-w-full border-collapse text-left text-[11px]"><thead className="sticky top-0 bg-[#f7edcf] text-amber-950"><tr><th className="px-3 py-2 font-black">Data</th><th className="px-3 py-2 font-black">Fonte/Descrição</th><th className="px-3 py-2 font-black">Titularidade</th><th className="px-3 py-2 text-right font-black">Valor</th></tr></thead><tbody>{records.map((row,i)=><tr key={row.recordRef??i} className="border-t border-amber-100 bg-[#fffdf6]"><td className="whitespace-nowrap px-3 py-2 text-amber-950">{dateText(row.date)}</td><td className="px-3 py-2 text-amber-950"><strong>{row.source}</strong><p className="mt-1">{row.description??"Sem descrição"}</p><p className="text-[10px]">{row.category??row.rawType??row.type??"Não classificado"}</p></td><td className="whitespace-nowrap px-3 py-2 text-amber-950">{row.ownerStatus==="profile_missing"?"Perfil não localizado":row.ownerStatus==="profile_found"?"Perfil localizado":"Não disponível"}</td><td className="whitespace-nowrap px-3 py-2 text-right font-bold text-amber-950">{money(row.value)}</td></tr>)}</tbody></table></div>;
}
