"use client";

import { useEffect, useState } from "react";

import type { MedicaoLote } from "@/app/services/nutricao/contextoIntegrado";
type Serie = {
  gmd_periodo_kg_dia: number | null;
  animal_dias_medidos: number;
  animais_medidos_periodo?: number;
  detalhe: { data: string; aplicacoes: { id: string; item: string; alvo: string; dose_dia: number; unidade_dose: string }[] } | null;
  animais_vinculados: number;
  dias: { data: string; gmd_kg_dia: number | null; animais_medidos: number; aplicacoes_planejadas: number }[];
};

const formatoGmd = (valor: number | null) => valor === null
  ? "—"
  : valor.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

export default function DiarioDieta({revisao,loteId,nomeLote,onMedicao}: {revisao:number;loteId:string;nomeLote:string;onMedicao:(value:MedicaoLote|null)=>void}) {
  const [consulta,setConsulta] = useState<{loteId:string;inicio:string;fim:string;dia:string;revisao:number}|null>(null);
  const [inicio, setInicio] = useState(() => new Date().toISOString().slice(0, 7) + "-01");
  const [fim, setFim] = useState(() => new Date().toISOString().slice(0, 10));
  const [serie, setSerie] = useState<Serie | null>(null);
  const [erroSerie, setErroSerie] = useState("");
  const [consultando, setConsultando] = useState(false);

  function limparConsulta(){
    setConsulta(null); setSerie(null); setErroSerie(""); onMedicao(null);
  }
  function solicitar(dia=""){
    if(!loteId || !inicio || !fim || inicio>fim) return;
    setSerie(null); setErroSerie(""); onMedicao(null);
    setConsulta({loteId,inicio,fim,dia,revisao});
  }
  useEffect(() => {
    setSerie(null); setErroSerie(""); setConsultando(false); onMedicao(null);
    if(!consulta||consulta.loteId!==loteId||consulta.revisao!==revisao) return;
    const controller=new AbortController();
    async function carregarSerie(){
      if (!consulta) return;
      setConsultando(true);
      try {
        const query=new URLSearchParams({engorda_id:consulta.loteId,inicio:consulta.inicio,fim:consulta.fim});
        if(consulta.dia) query.set("dia",consulta.dia);
        const response=await fetch(`/api/nutricao/aplicacoes?${query}`,{credentials:"include",cache:"no-store",signal:controller.signal});
        const body=await response.json();
        if(!response.ok||!body.ok||!Array.isArray(body.data?.dias)) throw new Error(body.error||"Não foi possível consultar.");
        if(!controller.signal.aborted){
          setSerie(body.data);
          onMedicao({loteId:consulta.loteId,inicio:consulta.inicio,fim:consulta.fim,revisao:consulta.revisao,
            gmd_periodo_kg_dia:body.data.gmd_periodo_kg_dia,animal_dias_medidos:body.data.animal_dias_medidos,
            animais_vinculados:body.data.animais_vinculados,animais_medidos_periodo:body.data.animais_medidos_periodo});
        }
      } catch(cause){
        if(!controller.signal.aborted)setErroSerie(cause instanceof Error?cause.message:"Falha ao consultar período.");
      } finally {if(!controller.signal.aborted)setConsultando(false);}
    }
    void carregarSerie();
    return ()=>controller.abort();
  },[consulta,loteId,revisao,onMedicao]);


  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-sm">
      <h3 className="font-bold text-slate-900">Dietas e ganho de peso por lote</h3>
      <p className="text-slate-600">O GMD diário usa pesagens de dias consecutivos. O GMD do período divide o ganho medido pelos dias de acompanhamento dos animais pesados.</p>
      <div className="flex flex-wrap gap-3">
        <p className="self-center text-slate-700">Lote da ficha: <strong>{nomeLote || "Selecione na ficha acima"}</strong></p>
        <label className="grid gap-1 font-medium">Início
          <input className="rounded border border-slate-300 px-2 py-1" type="date" value={inicio} onChange={event => { limparConsulta(); setInicio(event.target.value); }} />
        </label>
        <label className="grid gap-1 font-medium">Fim
          <input className="rounded border border-slate-300 px-2 py-1" type="date" value={fim} onChange={event => { limparConsulta(); setFim(event.target.value); }} />
        </label>
        <button type="button" disabled={consultando||!loteId||!inicio||!fim||inicio>fim} onClick={()=>solicitar()} className="self-end rounded-lg bg-emerald-800 px-3 py-2 font-semibold text-white disabled:opacity-50">Consultar período</button>
      </div>
      <p className="text-xs text-slate-500">A consulta só é executada quando solicitada; após mudar lote, datas ou importar dieta, consulte novamente.</p>
      {erroSerie && <p className="text-red-800" role="alert">{erroSerie}</p>}
      {consultando && <p role="status">Consultando os registros do lote...</p>}
      {serie && consulta?.loteId===loteId && consulta.revisao===revisao && (
        <>
          <p className="font-semibold">GMD do período · {serie.gmd_periodo_kg_dia === null
            ? "Aguardando pesagens comparáveis"
            : `${formatoGmd(serie.gmd_periodo_kg_dia)} kg/animal/dia · ${serie.animal_dias_medidos} dias somados de medição por animal`}</p>
          {typeof serie.animais_medidos_periodo==="number" && <p>Cobertura das pesagens comparáveis: {serie.animais_medidos_periodo} de {serie.animais_vinculados} animais vinculados no período. Não representa consumo real.</p>}
          {!serie.animais_vinculados && <p>O lote ainda não tem animais vinculados nesse período.</p>}
          <div className="max-h-80 overflow-auto">
            <table className="w-full min-w-[26rem] text-left">
              <thead className="sticky top-0 bg-slate-100">
                <tr><th className="p-2">Data</th><th>Aplicações planejadas</th><th>GMD (kg/animal/dia)</th><th>Animais medidos</th></tr>
              </thead>
              <tbody>
                {serie.dias.map(dia => <tr className="border-b border-slate-100" key={dia.data}>
                  <td className="p-2">{dia.data.split("-").reverse().join("/")}</td>
                  <td>
                    {dia.aplicacoes_planejadas > 0 ? (
                      <button type="button" className="underline" onClick={() => solicitar(dia.data)}
                        aria-label={`Ver dietas de ${dia.data.split("-").reverse().join("/")}`}>
                        {dia.aplicacoes_planejadas} · Ver dietas
                      </button>
                    ) : "—"}
                  </td><td>{formatoGmd(dia.gmd_kg_dia)}</td><td>{dia.animais_medidos}</td>
                </tr>)}
              </tbody>
            </table>
          </div>
          {serie.detalhe && (
            <div role="region" aria-label="Dietas planejadas no dia" className="rounded-lg border border-emerald-100 bg-emerald-50 p-3">
              <h4 className="font-semibold">Dietas planejadas em {serie.detalhe.data.split("-").reverse().join("/")}</h4>
              <ul className="mt-2 space-y-1">
                {serie.detalhe.aplicacoes.map(aplicacao => (
                  <li key={aplicacao.id}>{aplicacao.alvo} · {aplicacao.item} · {aplicacao.dose_dia} {aplicacao.unidade_dose}/dia</li>
                ))}
              </ul>
              {!serie.detalhe.aplicacoes.length && <p className="mt-2">Nenhuma dieta planejada para o dia.</p>}
            </div>
          )}
        </>
      )}
    </section>
  );
}
