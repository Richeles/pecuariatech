"use client";

import { useEffect, useState } from "react";

type Lote = { id: string; lote: string | null };
type Serie = {
  gmd_periodo_kg_dia: number | null;
  animal_dias_medidos: number;
  detalhe: { data: string; aplicacoes: { id: string; item: string; alvo: string; dose_dia: number; unidade_dose: string }[] } | null;
  animais_vinculados: number;
  dias: { data: string; gmd_kg_dia: number | null; animais_medidos: number; aplicacoes_planejadas: number }[];
};

const formatoGmd = (valor: number | null) => valor === null
  ? "—"
  : valor.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

export default function DiarioDieta({ revisao }: { revisao: number }) {
  const [lotes, setLotes] = useState<Lote[]>([]);
  const [loteId, setLoteId] = useState("");
  const [diaDetalhe, setDiaDetalhe] = useState("");
  const [inicio, setInicio] = useState(() => new Date().toISOString().slice(0, 7) + "-01");
  const [fim, setFim] = useState(() => new Date().toISOString().slice(0, 10));
  const [serie, setSerie] = useState<Serie | null>(null);
  const [erroLotes, setErroLotes] = useState("");
  const [erroSerie, setErroSerie] = useState("");
  const [consultando, setConsultando] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function carregarLotes() {
      try {
        const response = await fetch("/api/nutricao/ficha-lote", { cache: "no-store", signal: controller.signal });
        const body = await response.json();
        if (!response.ok || !body.ok) throw new Error(body.error || "Não foi possível carregar os lotes.");
        setLotes(body.data.lotes);
        setLoteId(body.data.lotes[0]?.id ?? "");
      } catch (cause) {
        if (!controller.signal.aborted) setErroLotes(cause instanceof Error ? cause.message : "Falha ao consultar lotes.");
      }
    }
    void carregarLotes();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    setSerie(null);
    setErroSerie("");
    setConsultando(false);
    if (!loteId || !inicio || !fim) return;
    const controller = new AbortController();
    async function carregarSerie() {
      setConsultando(true);
      try {
        const query = new URLSearchParams({ engorda_id: loteId, inicio, fim });
        if (diaDetalhe) query.set("dia", diaDetalhe);
        const response = await fetch(`/api/nutricao/aplicacoes?${query}`, { cache: "no-store", signal: controller.signal });
        const body = await response.json();
        if (!response.ok || !body.ok) throw new Error(body.error || "Não foi possível carregar o acompanhamento.");
        if (!controller.signal.aborted) setSerie(body.data);
      } catch (cause) {
        if (!controller.signal.aborted) setErroSerie(cause instanceof Error ? cause.message : "Falha ao consultar o período.");
      } finally {
        if (!controller.signal.aborted) setConsultando(false);
      }
    }
    void carregarSerie();
    return () => controller.abort();
  }, [loteId, inicio, fim, diaDetalhe, revisao]);

  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-sm">
      <h3 className="font-bold text-slate-900">Dietas e ganho de peso por lote</h3>
      <p className="text-slate-600">O GMD diário usa pesagens de dias consecutivos. O GMD do período divide o ganho medido pelos dias de acompanhamento dos animais pesados.</p>
      <div className="flex flex-wrap gap-3">
        <label className="grid gap-1 font-medium">Lote
          <select className="rounded border border-slate-300 px-2 py-1" value={loteId} onChange={event => { setDiaDetalhe(""); setLoteId(event.target.value); }}>
            <option value="">Selecione o lote</option>
            {lotes.map(lote => <option key={lote.id} value={lote.id}>{lote.lote || lote.id}</option>)}
          </select>
        </label>
        <label className="grid gap-1 font-medium">Início
          <input className="rounded border border-slate-300 px-2 py-1" type="date" value={inicio} onChange={event => { setDiaDetalhe(""); setInicio(event.target.value); }} />
        </label>
        <label className="grid gap-1 font-medium">Fim
          <input className="rounded border border-slate-300 px-2 py-1" type="date" value={fim} onChange={event => { setDiaDetalhe(""); setFim(event.target.value); }} />
        </label>
      </div>
      {(erroLotes || erroSerie) && <p className="text-red-800" role="alert">{erroLotes || erroSerie}</p>}
      {consultando && <p role="status">Consultando os registros do lote...</p>}
      {serie && (
        <>
          <p className="font-semibold">GMD do período · {serie.gmd_periodo_kg_dia === null
            ? "Aguardando pesagens comparáveis"
            : `${formatoGmd(serie.gmd_periodo_kg_dia)} kg/animal/dia · ${serie.animal_dias_medidos} dias somados de medição por animal`}</p>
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
                      <button type="button" className="underline" onClick={() => setDiaDetalhe(dia.data)}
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
