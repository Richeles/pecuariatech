"use client";

import { useState, type FormEvent } from "react";
import { camposOrcamento, type ResultadoOrcamento } from "@/app/services/pastagem/orcamentoForrageiro";

const fmt = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

export default function OrcamentoForrageiro() {
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [resultado, setResultado] = useState<ResultadoOrcamento | null>(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  async function calcular(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ocupado) return;
    setResultado(null);
    setErro("");
    const payload: Record<string, number> = {};
    for (const [campo, rotulo] of camposOrcamento) {
      if (!campos[campo]?.trim()) {
        setErro("Preencha: " + rotulo);
        return;
      }
      payload[campo] = Number(campos[campo]);
    }
    setOcupado(true);
    try {
      const response = await fetch("/api/pastagem/orcamento", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(payload),
        cache: "no-store",
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || body?.ok !== true || body.data?.modelo !== "orcamento-forrageiro-estatico-v1") {
        throw new Error(response.status === 401 || response.status === 403
          ? "Recurso disponível para contas com acesso à Pastagem."
          : body?.error || "Não foi possível calcular o cenário.");
      }
      setResultado(body.data);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Orçamento indisponível.");
    } finally {
      setOcupado(false);
    }
  }
  return (
    <section id="orcamento-forrageiro" className="scroll-mt-6 rounded-3xl border border-emerald-400/20 bg-[#1A3F2A]/60 p-6">
      <h2 className="text-xl font-bold text-white">Orçamento forrageiro do lote</h2>
      <p className="mt-2 text-sm text-emerald-100/80">
        Planeje a oferta de matéria seca do piquete e a demanda do lote usando medições de campo.
        Simulação sem gravação, sem previsão de rebrota. Informe o consumo exclusivamente do pasto, não a dieta total.
      </p>
      <form onSubmit={calcular} className="mt-5 space-y-4">
        <fieldset disabled={ocupado} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {camposOrcamento.map(([campo, rotulo, min, max, inteiro]) => (
            <label className="flex flex-col gap-1 text-sm font-semibold text-emerald-100" key={campo}>
              {rotulo}
              <input type="number" required min={min} max={max} step={inteiro ? 1 : "any"}
                value={campos[campo] ?? ""}
                onChange={e => {
                  setCampos(atual => ({ ...atual, [campo]: e.target.value }));
                  setResultado(null);
                  setErro("");
                }}
                className="rounded-xl border border-emerald-400/30 bg-[#0F2A1A] px-3 py-2 text-white" />
            </label>
          ))}
        </fieldset>
        <button type="submit" disabled={ocupado} className="rounded-xl bg-emerald-400 px-5 py-3 font-bold text-[#0F2A1A] disabled:opacity-50">
          {ocupado ? "Calculando..." : "Calcular orçamento"}
        </button>
      </form>
      {erro && <p role="alert" className="mt-4 text-sm text-red-200">{erro}</p>}
      {resultado && (
        <div aria-live="polite" className="mt-6 space-y-4">
          <p className="font-bold text-white">{resultado.situacao === "deficit_no_cenario" ? "Déficit no cenário informado" : "Cobertura teórica no cenário informado"}</p>
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {([
              ["Lotação simulada", fmt(resultado.lotacao_ua_ha) + " UA/ha"],
              ["Oferta útil de matéria seca", fmt(resultado.oferta_util_ms_kg) + " kg"],
              ["Demanda diária do lote", fmt(resultado.demanda_ms_kg_dia) + " kg MS/dia"],
              ["Demanda no período", fmt(resultado.demanda_periodo_ms_kg) + " kg MS"],
              ["Saldo no período", fmt(resultado.saldo_ms_kg) + " kg MS"],
              ["Cobertura teórica", fmt(resultado.dias_cobertura_teorica) + " dias"],
            ] as const).map(([label, valor]) => (
              <div key={label} className="rounded-2xl border border-emerald-400/15 bg-[#0F2A1A]/60 p-4">
                <dt className="text-sm text-emerald-100/70">{label}</dt>
                <dd className="mt-1 text-xl font-bold text-white">{valor}</dd>
              </div>
            ))}
          </dl>
          {resultado.massa_abaixo_residuo && <p className="text-amber-200">A massa informada está abaixo do resíduo a preservar; não há oferta calculada.</p>}
          <p className="text-sm text-emerald-100/80">{resultado.limitacoes.join(" ")}</p>
        </div>
      )}
    </section>
  );
}
