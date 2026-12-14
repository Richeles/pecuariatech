import assert from "node:assert/strict";
import test from "node:test";

import { dataPlanilha, dosePlanilha, cabecalhoPlanilha } from "../app/lib/importacao-operacional.ts";
import { serieGmd } from "../app/services/engorda/serieGmd.ts";

test("aceita datas brasileiras e ISO e rejeita data impossível", () => {
  assert.equal(dataPlanilha("29/02/2024"), "2024-02-29");
  assert.equal(dataPlanilha("2026-12-12"), "2026-12-12");
  assert.equal(dataPlanilha("29/02/2025"), null);
  assert.equal(dataPlanilha("2026-04-31"), null);
});

test("normaliza cabeçalhos e doses de planilha sem presumir unidade", () => {
  assert.equal(dosePlanilha("2,75"), 2.75);
  assert.equal(dosePlanilha("2.75"), 2.75);
  for (const invalida of ["", "-1", "0", "2 kg"]) assert.equal(dosePlanilha(invalida), null);
  assert.equal(cabecalhoPlanilha(" Data de Aplicação "), "data_de_aplicacao");
});

const associacao = {
  animal_id: "nelore",
  data_entrada: "2026-12-01",
  data_saida: "2026-12-04",
  peso_entrada_kg: 400,
  peso_saida_kg: 404,
};

test("GMD diário exige pesagem consecutiva e GMD de período usa os dias medidos", () => {
  const resultado = serieGmd([associacao], [
    { animal_id: "nelore", data: "2026-12-02", peso_kg: 402 },
    { animal_id: "fora-do-lote", data: "2026-12-02", peso_kg: 600 },
    { animal_id: "nelore", data: "2026-12-04", peso_kg: 500 },
  ], "2026-12-01", "2026-12-04");
  assert.deepEqual(resultado.dias.map(dia => dia.gmd_kg_dia), [null, 2, null, null]);
  assert.equal(resultado.animal_dias_medidos, 3);
  assert.equal(resultado.gmd_periodo_kg_dia, 4 / 3);
});

test("não cruza fases ou presume ganho sem duas pesagens dentro do período", () => {
  const primeiro = { ...associacao, data_saida: "2026-12-03", peso_saida_kg: null };
  const segundo = { ...associacao, data_entrada: "2026-12-03", peso_entrada_kg: null };
  const resultado = serieGmd([primeiro, segundo], [], "2026-12-01", "2026-12-04");
  assert.equal(resultado.gmd_periodo_kg_dia, null);
  assert.deepEqual(resultado.dias.map(dia => dia.gmd_kg_dia), [null, null, null, null]);
});

test("perda real de peso mantém o sinal no GMD", () => {
  const resultado = serieGmd([{ ...associacao, data_saida: "2026-12-02", peso_saida_kg: 398 }], [],
    "2026-12-01", "2026-12-02");
  assert.equal(resultado.gmd_periodo_kg_dia, -2);
  assert.equal(resultado.dias[1].gmd_kg_dia, -2);
});
