"use client";

import { useEffect, useState, type ReactNode } from "react";

type Leitura = {
  analysis_status?: string;
  diagnostico?: {
    score_estrutural?: number | null;
    risco?: string | null;
  } | null;
  advisory?: string[];
};

const formatar = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const painel = "scroll-mt-20 rounded-2xl border border-emerald-800 bg-[#173828] p-5 sm:p-6";
const campo = "mt-1 w-full rounded-lg border border-emerald-700 bg-[#102d21] px-3 py-2 text-white";

export function calcularAutonomiaForrageira(
  areaHa: number,
  massaKgHa: number,
  residuoKgHa: number,
  consumoKgDia: number,
) {
  if (![areaHa, massaKgHa, residuoKgHa, consumoKgDia].every(Number.isFinite) ||
      areaHa <= 0 || massaKgHa < 0 || residuoKgHa < 0 || consumoKgDia <= 0) {
    return null;
  }

  const estoqueUtil = Math.max(0, massaKgHa - residuoKgHa) * areaHa;
  const dias = estoqueUtil / consumoKgDia;
  return Number.isFinite(dias) ? { estoqueUtil, dias } : null;
}

const camposAutonomia = [
  ["area", "Área útil do piquete (ha)"],
  ["massa", "Massa medida (kg de MS/ha)"],
  ["residuo", "Resíduo a preservar (kg de MS/ha)"],
  ["consumo", "Consumo diário de pasto do lote (kg de MS/dia)"],
] as const;

export default function PastagemAnalise({
  onVoltar,
  children,
}: {
  onVoltar: () => void;
  children: ReactNode;
}) {
  const [leitura, setLeitura] = useState<Leitura | null>(null);
  const [erro, setErro] = useState(false);
  const [revisao, setRevisao] = useState(0);
  const [area, setArea] = useState("");
  const [unidades, setUnidades] = useState("");
  const [medicao, setMedicao] = useState({ area: "", massa: "", residuo: "", consumo: "", data: "" });

  useEffect(() => {
    const controller = new AbortController();
    async function carregar() {
      try {
        const response = await fetch("/api/ai/pastagem", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("pasture_analysis_failed");
        const resultado: Leitura = await response.json();
        if (!controller.signal.aborted) setLeitura(resultado);
      } catch {
        if (!controller.signal.aborted) setErro(true);
      }
    }

    void carregar();
    return () => controller.abort();
  }, [revisao]);

  const areaHa = Number(area);
  const unidadesAnimais = Number(unidades);
  const lotacao = Number.isFinite(areaHa) && areaHa > 0 && unidades !== "" && unidadesAnimais >= 0
    ? unidadesAnimais / areaHa
    : null;
  const cenarioValido = lotacao !== null && Number.isFinite(lotacao);
  const hoje = new Date().toISOString().slice(0, 10);
  const autonomia = medicao.data && medicao.data <= hoje && camposAutonomia.every(([chave]) => medicao[chave] !== "")
    ? calcularAutonomiaForrageira(Number(medicao.area), Number(medicao.massa), Number(medicao.residuo), Number(medicao.consumo))
    : null;
  const diagnostico = leitura?.analysis_status === "available" ? leitura.diagnostico : null;
  const score = diagnostico?.score_estrutural;
  const orientacoes = leitura?.advisory ?? [];

  return (
    <div className="mx-auto grid max-w-7xl gap-5 p-4 text-emerald-50 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="self-start rounded-2xl border border-emerald-800 bg-[#173828] p-4 lg:sticky lg:top-5">
        <button autoFocus type="button" onClick={onVoltar}
          className="rounded-lg px-3 py-2 text-sm font-bold text-emerald-200 hover:bg-emerald-900">
          Voltar aos piquetes
        </button>
        <nav aria-label="Análise da Pastagem" className="mt-3 grid gap-1 text-sm font-semibold text-emerald-100">
          <a href="#pastagem-diagnostico" className="rounded-lg px-3 py-2 hover:bg-emerald-900">Diagnóstico</a>
          <a href="#pastagem-forragem" className="rounded-lg px-3 py-2 hover:bg-emerald-900">Clima e forrageiras</a>
          <a href="#pastagem-lotacao" className="rounded-lg px-3 py-2 hover:bg-emerald-900">Simulação de lotação</a>
          <a href="#pastagem-autonomia" className="rounded-lg px-3 py-2 hover:bg-emerald-900">Autonomia forrageira</a>
          <a href="#pastagem-suplementacao" className="rounded-lg px-3 py-2 hover:bg-emerald-900">Suplementação</a>
        </nav>
      </aside>

      <div className="min-w-0 space-y-5">
        <header className={painel}>
          <h1 className="text-3xl font-black text-white">Análise da Pastagem</h1>
          <p className="mt-2 text-emerald-100/80">Diagnóstico dos piquetes, referências forrageiras e cenários de lotação.</p>
        </header>

        <section id="pastagem-diagnostico" className={painel}>
          <h2 className="text-xl font-bold text-white">Diagnóstico do Motor π</h2>
          {erro ? (
            <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 text-sm text-amber-200">
              A análise está indisponível.
              <button type="button" onClick={() => {
                setErro(false);
                setLeitura(null);
                setRevisao(valor => valor + 1);
              }} className="font-bold underline">Tentar novamente</button>
            </div>
          ) : (
            <p role="status" className="mt-3 text-sm text-emerald-100">
              {!leitura ? "Consultando os dados da propriedade…" :
                diagnostico && typeof score === "number" && Number.isFinite(score)
                  ? "Score estrutural: " + formatar.format(score) + (diagnostico.risco ? " · Risco " + diagnostico.risco : "")
                  : leitura.analysis_status === "insufficient_data"
                    ? "Dados insuficientes para calcular o score e o risco."
                    : "A análise do Motor π está indisponível no momento."}
            </p>
          )}
          {orientacoes.length > 0 && (
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-emerald-100/90">
              {orientacoes.map((item, indice) => <li key={indice}>{item}</li>)}
            </ul>
          )}
        </section>

        <div id="pastagem-forragem" className="scroll-mt-20">{children}</div>

        <section id="pastagem-lotacao" className={painel}>
          <h2 className="text-xl font-bold text-white">Simulação de lotação</h2>
          <p className="mt-2 text-sm text-emerald-100/80">Informe as unidades animais (UA) e a área útil do mesmo cenário. O resultado é a lotação simulada.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-semibold">
              Área útil em hectares
              <input className={campo} type="number" min="0" step="any" value={area} onChange={event => setArea(event.target.value)} />
            </label>
            <label className="text-sm font-semibold">
              Unidades animais
              <input className={campo} type="number" min="0" step="any" value={unidades} onChange={event => setUnidades(event.target.value)} />
            </label>
          </div>
          <output aria-live="polite" className="mt-3 block text-lg font-bold">
            {cenarioValido ? formatar.format(lotacao) + " UA/ha" : "Preencha a área útil e as unidades animais."}
          </output>
        </section>

        <section id="pastagem-autonomia" className={painel}>
          <h2 className="text-xl font-bold text-white">Autonomia forrageira</h2>
          <p className="mt-2 text-sm text-emerald-100/80">
            Informe a medição de matéria seca (MS) e o consumo estimado de pasto do lote. O cálculo desconta o resíduo e considera o estoque medido na data informada, sem projeção de rebrota.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-semibold">
              Data da medição
              <input className={campo} type="date" max={hoje} value={medicao.data}
                onChange={event => setMedicao({ ...medicao, data: event.target.value })} />
            </label>
            {camposAutonomia.map(([chave, rotulo]) => (
              <label key={chave} className="text-sm font-semibold">
                {rotulo}
                <input className={campo} type="number" min="0" step="any" value={medicao[chave]}
                  onChange={event => setMedicao({ ...medicao, [chave]: event.target.value })} />
              </label>
            ))}
          </div>
          <output aria-live="polite" className="mt-4 block font-bold">
            {autonomia
              ? `${formatar.format(autonomia.dias)} dia(s) estimado(s) · ${formatar.format(autonomia.estoqueUtil)} kg de MS utilizável`
              : "Informe a data, a massa, o resíduo, a área útil e um consumo diário positivo."}
          </output>
        </section>

        <section id="pastagem-suplementacao" className={painel}>
          <h2 className="text-xl font-bold">Suplementação</h2>
          <p className="mt-2 text-sm text-emerald-100/90">
            Para avaliar a suplementação do lote, reúna categoria e peso dos animais, meta de ganho, disponibilidade e qualidade da forragem, além dos suplementos disponíveis. Use esses dados na NURA Nutrição da Engorda conforme o acesso do plano.
          </p>
        </section>
      </div>
    </div>
  );
}
