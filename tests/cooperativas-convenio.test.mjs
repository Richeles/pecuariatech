import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

function loadTypeScript(path, dependencies = {}) {
  const code = readFileSync(new URL(path, import.meta.url), "utf8");
  const js = ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function("exports", "require", js)(exports, dependency => {
    if (dependency in dependencies) return dependencies[dependency];
    throw new Error("Dependência inesperada: " + dependency);
  });
  return exports;
}

const lib = loadTypeScript("../app/lib/cooperativas/pacotes.ts");
const pagamento = loadTypeScript("../app/services/cooperativas/pagamento.ts", {
  "@/app/lib/cooperativas/pacotes": lib,
  mercadopago: {},
});
const pacote = "c4c92b15-aa85-4604-9cec-cf3f39271b87";
const aprovado = {
  id: 517,
  status: "approved",
  currency_id: "BRL",
  transaction_amount: 692979,
  live_mode: true,
};

test("as sugestões aceitam qualquer quantidade e o valor negociado é lido em centavos", () => {
  assert.equal(lib.descontoSugerido(50, 12), 15);
  assert.equal(lib.descontoSugerido(150, 6), 20);
  assert.equal(lib.descontoSugerido(225, 12), 28);
  assert.equal(lib.descontoSugerido(400, 12), 32);
  assert.equal(lib.descontoSugerido(500, 12), 33);
  assert.equal(lib.descontoSugerido(1200, 12), 35);
  assert.equal(lib.lerReais("9000,00"), 900000);
  assert.equal(lib.lerReais("9000.00"), 900000);
  assert.equal(lib.lerReais("1.234"), null);
});

test("a referência do pacote não captura Pix, promoções ou upgrades normais", () => {
  assert.equal(pagamento.identificarPagamentoCooperativa("cooperativa:" + pacote), pacote);
  assert.equal(pagamento.identificarPagamentoCooperativa(pacote + "|premium_dominus|anual"), null);
  assert.equal(pagamento.identificarPagamentoCooperativa("upgrade:" + pacote), null);
  assert.equal(pagamento.identificarPagamentoCooperativa("cooperativa:acesso"), null);
  assert.equal(lib.conviteCooperativaPath("pt", "//fora.example"), null);
});

test("somente aprovação BRL no ambiente correspondente segue para a conciliação", async () => {
  const chamadas = [];
  const db = { async rpc(fn, args) { chamadas.push([fn, args]); return { data: true }; } };
  assert.equal(await pagamento.processarPagamentoCooperativa(db, pacote, { ...aprovado, status: "pending" }, true), true);
  assert.equal(await pagamento.processarPagamentoCooperativa(db, pacote, { ...aprovado, currency_id: "USD" }, true), false);
  assert.equal(await pagamento.processarPagamentoCooperativa(db, pacote, { ...aprovado, live_mode: false }, true), false);
  assert.deepEqual(chamadas, []);

  assert.equal(await pagamento.processarPagamentoCooperativa(db, pacote, aprovado, true), true);
  assert.deepEqual(chamadas, [["cooperativa_confirmar_pagamento", {
    p_pacote: pacote, p_meio: "mercadopago", p_referencia: "517", p_total_centavos: 69297900,
  }]]);
  assert.equal(await pagamento.processarPagamentoCooperativa({
    rpc: async () => ({ data: false }),
  }, pacote, { ...aprovado, transaction_amount: 10 }, true), false);
});

test("estorno suspende somente o pacote e a referência da cobrança afetada", async () => {
  const filtros = [];
  const query = {
    update(values) { assert.ok(typeof values.suspenso_em === "string"); return this; },
    eq(campo, valor) { filtros.push([campo, valor]); return this; },
    or(valor) { assert.match(valor, /pagamento_referencia\.eq\.517$/); return this; },
    is() { return Promise.resolve({ error: null }); },
  };
  const db = { from(tabela) { assert.equal(tabela, "cooperativa_pacotes"); return query; } };
  assert.equal(await pagamento.processarPagamentoCooperativa(db, pacote, { ...aprovado, status: "refunded" }, true), true);
  assert.deepEqual(filtros, [["id", pacote], ["meio_pagamento", "mercadopago"], ["total_centavos", 69297900]]);
});
