"use client";

import { useState } from "react";

const campos = [
  ["consumo_ms_kg", "Consumo total medido de matéria seca (kg)"],
  ["animal_dias", "Total de animal-dias"],
  ["ganho_kg", "Ganho total de peso vivo (kg)"],
  ["custo_alimentar_rs", "Custo alimentar do período (R$, opcional)"],
] as const;
type Campo = typeof campos[number][0];
type Resultado = { consumo_real_ms_kg_dia: number; conversao_alimentar_real: number | null; custo_por_kg_ganho: number | null };

export default function EficienciaMedida({ nomeLote }: { nomeLote: string }) {
  const [valores, setValores] = useState<Record<Campo,string>>({consumo_ms_kg:"",animal_dias:"",ganho_kg:"",custo_alimentar_rs:""});
  const [inicio,setInicio]=useState("");
  const [fim,setFim]=useState("");
  const [cobertura,setCobertura]=useState(false);
  const [resultado,setResultado]=useState<Resultado|null>(null);
  const [erro,setErro]=useState("");
  const [ocupado,setOcupado]=useState(false);
  async function calcular() {
    setErro(""); setResultado(null);
    if (!inicio || !fim || fim < inicio || !cobertura || campos.slice(0,3).some(([k])=>!valores[k].trim())) {
      setErro("Informe o período, os totais medidos e confirme a cobertura."); return;
    }
    const dados={consumo_ms_kg:Number(valores.consumo_ms_kg),animal_dias:Number(valores.animal_dias),ganho_kg:Number(valores.ganho_kg),custo_alimentar_rs:valores.custo_alimentar_rs.trim()?Number(valores.custo_alimentar_rs):null,cobertura_integral:cobertura};
    if (Object.values(dados).some(v=>typeof v==="number"&&!Number.isFinite(v)) || dados.consumo_ms_kg<0 || dados.animal_dias<=0 || (dados.custo_alimentar_rs!==null&&dados.custo_alimentar_rs<0)) {
      setErro("Confira os valores numéricos."); return;
    }
    setOcupado(true);
    try {
      const r=await fetch("/api/nura",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({pergunta:"Calcular eficiência nutricional informada",eficiencia_medida:dados})});
      const j=await r.json();
      if(!r.ok || !j.eficiencia_medida) throw new Error(j.error||"Motor indisponível.");
      setResultado(j.eficiencia_medida);
    } catch(e) {setErro(e instanceof Error?e.message:"Falha no cálculo.");}
    finally {setOcupado(false);}
  }
  const fmt=(n:number|null)=>n===null?"Indisponível":n.toLocaleString("pt-BR",{maximumFractionDigits:3});
  return <section className="rounded-xl border border-emerald-400/20 bg-[#1A3F2A] p-5 text-white space-y-4">
    <h2 className="text-lg font-semibold">Eficiência nutricional — {nomeLote}</h2>
    <p className="text-sm text-emerald-100">Simulação com totais medidos informados pelo produtor. Não salva registros nem audita evidências. Não use doses planejadas como consumo.</p>
    <fieldset disabled={ocupado} className="grid gap-3 md:grid-cols-2">
      <label>Início<input type="date" value={inicio} onChange={e=>{setInicio(e.target.value);setResultado(null);setCobertura(false);}} className="block w-full rounded bg-[#0F2A1A] p-2"/></label>
      <label>Fim<input type="date" value={fim} onChange={e=>{setFim(e.target.value);setResultado(null);setCobertura(false);}} className="block w-full rounded bg-[#0F2A1A] p-2"/></label>
      {campos.map(([k,label])=><label key={k}>{label}<input type="number" step="any" value={valores[k]} onChange={e=>{setValores(v=>({...v,[k]:e.target.value}));setResultado(null);setCobertura(false);}} className="block w-full rounded bg-[#0F2A1A] p-2"/></label>)}
      <label className="md:col-span-2"><input type="checkbox" checked={cobertura} onChange={e=>{setCobertura(e.target.checked);setResultado(null);}}/> Confirmo que os totais abrangem os mesmos animais e período, incluindo todo o consumo, sobras e perdas contabilizadas.</label>
      <button type="button" onClick={calcular} className="rounded bg-emerald-700 p-3 font-semibold">{ocupado?"Calculando...":"Calcular indicadores"}</button>
    </fieldset>
    {erro&&<p role="alert">{erro}</p>}
    {resultado&&<div aria-live="polite" className="space-y-2"><p>CMS: {fmt(resultado.consumo_real_ms_kg_dia)} kg MS/animal/dia</p><p>Conversão: {fmt(resultado.conversao_alimentar_real)} kg MS/kg ganho</p><p>Custo alimentar/kg ganho: {fmt(resultado.custo_por_kg_ganho)}</p><p>CAR: indisponível sem prova individual validada.</p></div>}
  </section>;
}
