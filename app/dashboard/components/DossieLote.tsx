"use client";

import { useEffect, useState } from "react";
import { csvDossieLote, montarDossieLote, type VinculoRastreavel } from "@/app/lib/rastreabilidade-lote";

type Lote = { id: string; lote: string | null };
type Resultado = ReturnType<typeof montarDossieLote>;
type Pagina = { associations: VinculoRastreavel[]; proximo_cursor: string | null };

const textos = {
  pt: {
    titulo: "Dossiê do lote",
    descricao: "A cobertura conta animais distintos vinculados ao lote. Cada vínculo precisa ter brinco, origem registrada e data de entrada.",
    selecione: "Selecione o lote",
    semLotes: "Cadastre um lote na Engorda para gerar o dossiê.",
    semVinculos: "Nenhum animal vinculado a este lote.",
    consultar: "Conferir cobertura",
    cancelar: "Cancelar consulta",
    lendo: "Vínculos lidos",
    erro: "Não foi possível completar a consulta do lote. Tente novamente.",
    completos: "animais com os registros exigidos",
    pendentes: "Animais com pendências",
    baixar: "Baixar dossiê CSV (PT/EN)",
    escopo: "O dossiê reúne registros da fazenda para conferência. Certificações e medições de frigorífico seguem seus próprios documentos.",
  },
  es: {
    titulo: "Dossier del lote",
    descricao: "La cobertura cuenta animales distintos vinculados al lote. Cada vínculo requiere arete, origen registrado y fecha de entrada.",
    selecione: "Selecciona el lote",
    semLotes: "Registra un lote en Engorde para generar el dossier.",
    semVinculos: "Este lote no tiene animales vinculados.",
    consultar: "Consultar cobertura",
    cancelar: "Cancelar consulta",
    lendo: "Vínculos consultados",
    erro: "No se pudo completar la consulta del lote. Inténtalo de nuevo.",
    completos: "animales con los registros requeridos",
    pendentes: "Animales con datos pendientes",
    baixar: "Descargar dossier CSV (PT/EN)",
    escopo: "El dossier reúne registros de la finca para revisión. Las certificaciones y las mediciones del frigorífico requieren sus propios documentos.",
  },
} as const;

const botao = "rounded-lg border border-emerald-400/50 px-3 py-2 text-sm font-bold text-emerald-100 hover:bg-emerald-900 disabled:opacity-50";

export default function DossieLote({ lang, lotes }: { lang: "pt" | "es"; lotes: Lote[] }) {
  const texto = textos[lang];
  const [loteId, setLoteId] = useState("");
  const [consulta, setConsulta] = useState<{ loteId: string } | null>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [lidos, setLidos] = useState(0);
  const carregando = Boolean(consulta && !resultado && !falhou);

  useEffect(() => {
    if (!consulta) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ visao: "meat-intelligence", lote_id: consulta.loteId });

    async function carregar() {
      const vinculos = new Map<string, VinculoRastreavel>();
      const cursores = new Set<string>();
      try {
        do {
          const resposta = await fetch("/api/engorda/animais?" + params, {
            signal: controller.signal,
            cache: "no-store",
          });
          if (!resposta.ok) throw new Error("traceability_query_failed");

          const pagina: Pagina = await resposta.json();
          if (controller.signal.aborted) return;
          if (!Array.isArray(pagina.associations) ||
              pagina.associations.some(vinculo => !vinculo.id || !vinculo.animal_id)) {
            throw new Error("invalid_traceability_page");
          }
          for (const vinculo of pagina.associations) vinculos.set(vinculo.id, vinculo);
          setLidos(vinculos.size);

          const cursor = pagina.proximo_cursor;
          if (cursor === null) break;
          if (!cursor || cursores.has(cursor) || pagina.associations.length === 0) {
            throw new Error("invalid_traceability_cursor");
          }
          cursores.add(cursor);
          params.set("cursor", cursor);
        } while (!controller.signal.aborted);

        if (!controller.signal.aborted) setResultado(montarDossieLote([...vinculos.values()]));
      } catch {
        if (!controller.signal.aborted) setFalhou(true);
      }
    }

    void carregar();
    return () => controller.abort();
  }, [consulta]);

  function consultar() {
    setResultado(null);
    setFalhou(false);
    setLidos(0);
    setConsulta({ loteId });
  }

  function baixar() {
    if (!resultado?.total || !consulta) return;
    const arquivo = new Blob([csvDossieLote(resultado, new Date().toISOString())], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(arquivo);
    const link = document.createElement("a");
    link.href = url;
    link.download = "pecuariatech-dossie-" + consulta.loteId + ".csv";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section id="meat-dossie" className="scroll-mt-20 space-y-4 rounded-2xl border border-emerald-800 bg-[#173828] p-6 text-emerald-50">
      <h2 className="text-xl font-bold text-white">{texto.titulo}</h2>
      <p className="text-sm text-emerald-100/80">{texto.descricao}</p>
      {lotes.length === 0 ? <p className="text-sm">{texto.semLotes}</p> : (
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm font-semibold">
            {texto.selecione}
            <select value={loteId} className="rounded-lg border border-emerald-700 bg-[#102d21] px-3 py-2"
              onChange={event => {
                setLoteId(event.target.value);
                setConsulta(null);
                setResultado(null);
                setFalhou(false);
              }}>
              <option value="">—</option>
              {lotes.map(lote => <option key={lote.id} value={lote.id}>{lote.lote || lote.id}</option>)}
            </select>
          </label>
          <button type="button" className={botao} disabled={!loteId || carregando} onClick={consultar}>
            {texto.consultar}
          </button>
          {carregando && <button type="button" className={botao} onClick={() => setConsulta(null)}>{texto.cancelar}</button>}
        </div>
      )}
      {carregando && <p role="status" className="text-sm">{texto.lendo} · {lidos}</p>}
      {consulta && falhou && <p role="alert" className="text-sm text-amber-200">{texto.erro}</p>}
      {consulta && resultado?.total === 0 && <p role="status" className="text-sm">{texto.semVinculos}</p>}
      {consulta && resultado && resultado.total > 0 && (
        <div className="space-y-3">
          <p className="text-lg font-bold">
            {resultado.completos}/{resultado.total} {texto.completos}
            {" · "}{new Intl.NumberFormat(lang, { style: "percent", maximumFractionDigits: 1 }).format(resultado.completos / resultado.total)}
          </p>
          {resultado.pendentes.length > 0 && (
            <p className="break-words text-sm text-amber-200">
              {texto.pendentes} ({resultado.pendentes.length}) · {resultado.pendentes.slice(0, 10).map(animal => animal.brinco || animal.id.slice(0, 8)).join(", ")}
              {resultado.pendentes.length > 10 && "…"}
            </p>
          )}
          <p className="text-xs text-emerald-100/80">{texto.escopo}</p>
          <button type="button" className={botao} onClick={baixar}>{texto.baixar}</button>
        </div>
      )}
    </section>
  );
}
