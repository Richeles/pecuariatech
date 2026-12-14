import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

import { beneficiosDoNivel } from "../app/lib/assinaturas/beneficiosDoNivel.ts";
import { resolverAmbienteMercadoPago, resolverLinkCheckout } from "../app/lib/mercadopago/ambiente.ts";

const links = {
  init_point: "https://checkout.example/compra",
  sandbox_init_point: "https://sandbox.example/compra-teste",
};

test("produção usa a credencial e o link de produção", () => {
  const ambiente = resolverAmbienteMercadoPago({
    VERCEL_ENV: "production",
    MERCADOPAGO_ACCESS_TOKEN: "credencial-fixture-producao",
    MERCADOPAGO_ACCESS_TOKEN_TESTE: "credencial-fixture-teste",
  });
  assert.equal(ambiente.token, "credencial-fixture-producao");
  assert.equal(ambiente.bancoConfigurado, true);
  assert.equal(resolverLinkCheckout(ambiente.producao, links), links.init_point);
});

test("preview usa a credencial, o banco e o link isolados", () => {
  const ambiente = resolverAmbienteMercadoPago({
    VERCEL_ENV: "preview",
    VERCEL_URL: "pecuariatech-teste.example",
    MERCADOPAGO_ACCESS_TOKEN: "credencial-fixture-producao",
    MERCADOPAGO_ACCESS_TOKEN_TESTE: "credencial-fixture-teste",
    NEXT_PUBLIC_SUPABASE_URL: "https://supabase-teste.example",
    MERCADOPAGO_TEST_SUPABASE_URL: "https://supabase-teste.example",
  });
  assert.equal(ambiente.token, "credencial-fixture-teste");
  assert.equal(ambiente.bancoConfigurado, true);
  assert.equal(ambiente.origemTeste, "https://pecuariatech-teste.example");
  assert.equal(resolverLinkCheckout(ambiente.producao, links), links.sandbox_init_point);
});

test("teste sem configuração isolada não reaproveita credencial nem link de produção", () => {
  const ambiente = resolverAmbienteMercadoPago({
    VERCEL_ENV: "preview",
    MERCADOPAGO_ACCESS_TOKEN: "credencial-fixture-producao",
    NEXT_PUBLIC_SUPABASE_URL: "https://supabase-producao.example",
    MERCADOPAGO_TEST_SUPABASE_URL: "https://supabase-teste.example",
    MERCADOPAGO_TEST_SITE_URL: "http://sem-https.example",
  });
  assert.equal(ambiente.token, undefined);
  assert.equal(ambiente.bancoConfigurado, false);
  assert.equal(ambiente.origemTeste, null);
  assert.equal(resolverLinkCheckout(ambiente.producao, { init_point: links.init_point }), undefined);
});

test("aprovação simulada registra e libera os cinco planos nos três ciclos", () => {
  const fixture = fileURLToPath(new URL("./mercadopago-ativacao.sql", import.meta.url));
  const compras = JSON.parse(execFileSync(
    "psql", ["-XqAt", "-v", "ON_ERROR_STOP=1", "-f", fixture],
    { encoding: "utf8" },
  ).trim());

  const esperados = {
    basico: [false, false, false],
    profissional: [true, false, false],
    ultra: [true, true, false],
    empresarial: [true, true, true],
    premium_dominus: [true, true, true],
  };
  assert.equal(compras.length, 15);
  assert.equal(new Set(compras.map(({ plano, periodo }) => `${plano}/${periodo}`)).size, 15);

  for (const { plano, nivel } of compras) {
    const { engorda_base, engorda_ultra, multiusuario, financeiro } = beneficiosDoNivel(nivel);
    assert.equal(financeiro, true);
    assert.deepEqual([engorda_base, engorda_ultra, multiusuario], esperados[plano]);
  }
});
