import assert from "node:assert/strict";
import test from "node:test";

import { campanhaAplica, precoComDescontoCentavos } from "../app/lib/promocoes/campanha.ts";
import { assinarOfertaCheckout, validarOfertaPaga } from "../app/lib/promocoes/ofertaCheckout.ts";
import { compararEntitlements, concessaoGratuitaVigente } from "../app/lib/promocoes/acesso.ts";

const meioDaCampanha = "2026-12-02T12:00:00.000Z";
const campanha = {
  id: "campanha-de-teste",
  desconto: 20,
  planos: ["premium_dominus"],
  periodos: ["trimestral"],
  data_inicio: "2026-12-01T12:00:00.000Z",
  data_fim: "2026-12-03T12:00:00.000Z",
};

test("dashboard e checkout aplicam desconto apenas no plano, ciclo e janela da campanha", () => {
  const aplica = (plano, periodo, agora) => campanhaAplica(campanha, plano, periodo, Date.parse(agora));
  assert.equal(aplica("premium_dominus", "trimestral", meioDaCampanha), true);
  assert.equal(aplica("premium_dominus", "anual", meioDaCampanha), false);
  assert.equal(aplica("empresarial", "trimestral", meioDaCampanha), false);
  assert.equal(aplica("premium_dominus", "trimestral", "2026-11-30T12:00:00Z"), false);
  assert.equal(aplica("premium_dominus", "trimestral", "2026-12-04T12:00:00Z"), false);
  assert.equal(campanhaAplica({ ...campanha, desconto: 100 }, "premium_dominus", "trimestral", Date.parse(meioDaCampanha)), false);
});

test("preço promocional arredonda uma vez em centavos", () => {
  assert.equal(precoComDescontoCentavos(51292, 20), 41034);
  assert.equal(precoComDescontoCentavos(989970, 15), 841475);
  assert.equal(precoComDescontoCentavos(18997, 0), 18997);
});

const segredo = "segredo-exclusivo-dos-testes-do-contrato";
const oferta = {
  referencia: "titular-teste|premium_dominus|trimestral",
  campanhaId: campanha.id,
  aplicadaEm: meioDaCampanha,
  desconto: campanha.desconto,
  baseCentavos: 267292,
  finalCentavos: precoComDescontoCentavos(267292, campanha.desconto),
};
const metadata = {
  promocao_id: oferta.campanhaId,
  promocao_aplicada_em: oferta.aplicadaEm,
  desconto_percentual: oferta.desconto,
  preco_base_centavos: oferta.baseCentavos,
  preco_final_centavos: oferta.finalCentavos,
  promocao_assinatura: assinarOfertaCheckout(oferta, segredo),
};

test("confirma a oferta emitida durante a campanha mesmo após o encerramento", () => {
  assert.equal(campanhaAplica(campanha, "premium_dominus", "trimestral", Date.parse("2026-12-04T12:00:00Z")), false);
  assert.equal(validarOfertaPaga(metadata, oferta.referencia, oferta.finalCentavos, segredo), true);
});

test("nega a confirmação promocional quando o valor ou os dados da oferta divergem", () => {
  assert.equal(validarOfertaPaga(metadata, oferta.referencia, oferta.finalCentavos - 1, segredo), false);
  assert.equal(validarOfertaPaga({ ...metadata, desconto_percentual: 15 }, oferta.referencia, oferta.finalCentavos, segredo), false);
  assert.equal(validarOfertaPaga({ ...metadata, promocao_assinatura: null }, oferta.referencia, oferta.finalCentavos, segredo), false);
});

test("vincula a confirmação promocional ao titular, plano e ciclo da compra", () => {
  for (const referencia of [
    "outra-conta|premium_dominus|trimestral",
    "titular-teste|empresarial|trimestral",
    "titular-teste|premium_dominus|anual",
  ]) {
    assert.equal(validarOfertaPaga(metadata, referencia, oferta.finalCentavos, segredo), false);
  }
});

test("gratuidade só vale com concessão ativa de 100% dentro da janela", () => {
  const concessao = { ativo: true, desconto: 100, data_inicio: campanha.data_inicio, data_fim: campanha.data_fim };
  assert.equal(concessaoGratuitaVigente(concessao, Date.parse(campanha.data_inicio)), true);
  assert.equal(concessaoGratuitaVigente(concessao, Date.parse(campanha.data_fim)), false);
  assert.equal(concessaoGratuitaVigente(concessao, Date.parse(campanha.data_inicio) - 1), false);
  assert.equal(concessaoGratuitaVigente({ ...concessao, ativo: false }, Date.parse(meioDaCampanha)), false);
  assert.equal(concessaoGratuitaVigente({ ...concessao, desconto: 20 }, Date.parse(meioDaCampanha)), false);
});

test("uma concessão menor não reduz plano pago e uma Dominus vigente supera o trial", () => {
  const dominus = { plano: "premium_dominus", nivel: 5, origem: "concessao_gratuita", expires_at: campanha.data_fim, desconto_percentual: 100 };
  const basico = { ...dominus, plano: "basico", nivel: 1, origem: "trial" };
  const ultraPago = { ...dominus, plano: "ultra", nivel: 3, origem: "assinatura", desconto_percentual: 0 };
  assert.equal([ultraPago, dominus, basico].sort(compararEntitlements)[0], dominus);
  assert.equal([basico, { ...basico, origem: "concessao_gratuita" }, ultraPago].sort(compararEntitlements)[0], ultraPago);
  const dominusPago = { ...dominus, origem: "assinatura", desconto_percentual: 0 };
  assert.equal([dominus, dominusPago].sort(compararEntitlements)[0], dominusPago);
});
