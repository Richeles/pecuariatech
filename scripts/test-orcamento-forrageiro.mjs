import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calcularOrcamentoForrageiro, OrcamentoInvalido, camposOrcamento } from "../app/services/pastagem/orcamentoForrageiro.ts";

// Casos sintéticos exclusivamente locais, não gravam dados de produção.
const p = {area_ha:5,massa_ms_kg_ha:3000,residuo_ms_kg_ha:1500,aproveitamento_percent:60,animais:30,peso_medio_kg:450,consumo_pasto_ms_kg_dia:8,dias:20};
let r = calcularOrcamentoForrageiro(p);
assert.equal(r.oferta_util_ms_kg,4500);
assert.equal(r.demanda_ms_kg_dia,240);
assert.equal(r.demanda_periodo_ms_kg,4800);
assert.equal(r.deficit_ms_kg,300);
assert.equal(r.saldo_ms_kg,-300);
assert.equal(r.lotacao_ua_ha,6);
assert.equal(r.dias_cobertura_teorica,18.75);
assert.equal(r.situacao,"deficit_no_cenario");
assert.equal(r.natureza,"simulacao_nao_contabilizada");
assert.equal(calcularOrcamentoForrageiro({...p,dias:10}).situacao,"cobertura_no_cenario");
assert.equal(calcularOrcamentoForrageiro({...p,dias:10}).deficit_ms_kg,0);
assert.equal(calcularOrcamentoForrageiro({...p,massa_ms_kg_ha:0}).dias_cobertura_teorica,0);
assert.equal(calcularOrcamentoForrageiro({...p,massa_ms_kg_ha:1400}).massa_abaixo_residuo,true);
assert.equal(calcularOrcamentoForrageiro({...p,aproveitamento_percent:0}).oferta_util_ms_kg,0);
assert.equal(calcularOrcamentoForrageiro({...p,massa_ms_kg_ha:1500}).oferta_util_ms_kg,0);
for (const [k] of camposOrcamento) {
  for (const v of [null,undefined,"", "5", true,NaN,Infinity,-1]) {
    assert.throws(() => calcularOrcamentoForrageiro({...p,[k]:v}),OrcamentoInvalido);
  }
}
for (const bad of [null,[],{},false, { ...p, area_ha:0 },{...p, animais:0},{...p, animais:1.5},{...p,dias:91},{...p,dias:1.5},{...p,consumo_pasto_ms_kg_dia:0},{...p,aproveitamento_percent:101}]) {
  assert.throws(() => calcularOrcamentoForrageiro(bad),OrcamentoInvalido);
}
const route=readFileSync(new URL("../app/api/pastagem/orcamento/route.ts",import.meta.url),"utf8");
assert.match(route,/requireNonRtvOperationalAccess\(\)/);
assert.match(route,/requireBenefitSSR\("pastagem", req\)/);
assert.match(route,/private, no-store/);
assert.doesNotMatch(route,/\.insert\(|\.update\(|\.upsert\(|\.rpc\(|fetch\(/);
console.log("Orçamento: 94 verificações de cálculo, validação de entrada e contrato estático aprovadas.");
