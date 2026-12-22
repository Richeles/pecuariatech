import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHmac, timingSafeEqual } from "node:crypto";
import ts from "typescript";

function loadTypeScript(path, dependencies = {}, env = {}, httpFetch = fetch) {
  const code = readFileSync(new URL(path, import.meta.url), "utf8");
  const js = ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  new Function("exports", "require", "process", "fetch", js)(exports, dependency => {
    if (dependency in dependencies) return dependencies[dependency];
    throw new Error("Dependência inesperada: " + dependency);
  }, { env }, httpFetch);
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
  external_reference: "cooperativa:" + pacote,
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
  assert.equal(lib.painelCooperativaPath("pt", pacote), `/pt/cooperativa?pacote=${pacote}`);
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
  const chamadas = [];
  const db = { async rpc(fn, args) { chamadas.push([fn, args]); return { data: true }; } };
  assert.equal(await pagamento.processarPagamentoCooperativa(db, pacote, { ...aprovado, status: "refunded" }, true), true);
  assert.equal(await pagamento.processarPagamentoCooperativa(db, pacote, { ...aprovado, external_reference: "outro" }, true), false);
  assert.deepEqual(chamadas, [["cooperativa_reverter_pagamento", {
    p_pacote: pacote, p_referencia: "517", p_total_centavos: 69297900,
  }]]);
});

const envTeste = {
  VERCEL_ENV: "production",
  NEXT_PUBLIC_SITE_URL: "https://pecuariatech.example",
  NEXT_PUBLIC_SUPABASE_URL: "https://supabase.example",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "chave-publica-ficticia",
  SUPABASE_SERVICE_ROLE_KEY: "chave-ficticia",
  MERCADOPAGO_ACCESS_TOKEN: "token-ficticio",
  MERCADOPAGO_WEBHOOK_SECRET: "segredo-ficticio",
};

test("o checkout oficial emite a cobrança do pacote apenas para o Admin Master da sessão", async () => {
  const usuario = "admin-sessao";
  const banco = {};
  const emitidos = [];
  const link = "https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=ficticio";
  let sessao = { id: usuario };
  let admin = { authorized: false, status: 403 };
  let rtv = false;
  let bancoConsultado = 0;
  const fluxo = loadTypeScript("../app/services/cooperativas/checkout.ts", {
    "@/app/lib/cooperativas/pacotes": lib,
    "@/app/services/admin/requireAdminMaster": { requireAdminMaster: async () => admin },
    "./contexto": {
      bancoCooperativa() { bancoConsultado++; return banco; },
      convenioJson: (body, status = 200) => Response.json(body, { status }),
    },
    "./pagamento": {
      async criarCheckoutCooperativa(...args) {
        emitidos.push(args);
        return args[1] === pacote ? link : null;
      },
    },
  });
  const rota = loadTypeScript("../app/api/checkout/preference/route.ts", {
    "next/server": { NextResponse: { json: (body, options) => Response.json(body, options) } },
    "next/headers": { cookies: async () => ({ getAll: () => [] }) },
    "@supabase/ssr": { createServerClient: () => ({ auth: { getUser: async () => ({ data: { user: sessao } }) } }) },
    "@/app/lib/rtv-membership": { isRtvRestricted: async () => rtv },
    "@/app/lib/planos/ofertas-comerciais": {},
    "@/app/services/planos/consultarOfertasComerciais": {},
    "@/app/services/assinaturas/migracao": {},
    "@/app/lib/planos/referencia-migracao": {},
    "@/app/lib/promocoes/ofertaCheckout": {},
    "@/app/services/cooperativas/checkout": fluxo,
    mercadopago: {},
  }, envTeste);
  const emitir = (args = {}) => rota.POST(new Request("https://pecuariatech.example/api/checkout/preference", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tipo: "cooperativa", pacote, ...args }),
  }));

  assert.equal((await emitir()).status, 403);
  admin = { authorized: true, userId: "outra-conta" };
  assert.equal((await emitir()).status, 403);
  admin = { authorized: true, userId: usuario };
  rtv = true;
  assert.equal((await emitir()).status, 403);
  rtv = false;
  sessao = null;
  assert.equal((await emitir()).status, 401);
  sessao = { id: usuario };
  assert.equal((await emitir({ pacote: "invalido" })).status, 400);
  assert.equal(bancoConsultado, 0);

  const resposta = await emitir({ preco: 0.01, plano: "basico", periodo: "mensal" });
  assert.equal(resposta.status, 200);
  assert.deepEqual(await resposta.json(), { ok: true, provider: "mercadopago", init_point: link });
  assert.deepEqual(emitidos, [[banco, pacote]]);
  assert.equal((await emitir({ pacote: "d4c92b15-aa85-4604-9cec-cf3f39271b87" })).status, 409);
});

test("checkout emite um link por pacote pelo valor persistido e recupera o mesmo link", async () => {
  const link = "https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=ficticio";
  const linha = { id: pacote, vagas: 100, meses: 12, total_centavos: 69297900, meio_pagamento: "mercadopago" };
  const emitidos = [];
  let salvo = false;
  let criado = false;
  let buscas = 0;
  const servico = loadTypeScript("../app/services/cooperativas/pagamento.ts", {
    "@/app/lib/cooperativas/pacotes": lib,
    mercadopago: {
      __esModule: true, default: class {},
      Preference: class {
        async create({ body }) { emitidos.push(body); return { init_point: link }; }
        async search({ options }) {
          buscas++;
          assert.equal(options.external_reference, aprovado.external_reference);
          return { elements: [{ id: "pref-1", external_reference: aprovado.external_reference }] };
        }
        async get({ preferenceId }) {
          assert.equal(preferenceId, "pref-1");
          return { init_point: link };
        }
      },
    },
  }, envTeste);
  const db = { from() {
    let operacao = "consulta";
    const query = {
      select() { return this; }, eq() { return this; }, is() { return this; },
      update(fields) {
        if (fields.checkout_url) {
          if (!salvo) { salvo = true; return this; } // Falha na gravação inicial, após criar a preferência.
          linha.checkout_url = fields.checkout_url;
        } else {
          operacao = "reserva";
        }
        return this;
      },
      async maybeSingle() {
        if (operacao === "consulta") return { data: linha };
        if (criado) return { data: null };
        criado = true;
        return { data: { id: pacote } };
      },
      then(resolve) {
        return resolve({ error: linha.checkout_url ? null : new Error("gravação indisponível") });
      },
    };
    return query;
  } };

  await assert.rejects(servico.criarCheckoutCooperativa(db, pacote), /gravação indisponível/);
  assert.equal(await servico.criarCheckoutCooperativa(db, pacote), link);
  assert.equal(await servico.criarCheckoutCooperativa(db, pacote), link);
  assert.equal(emitidos.length, 1);
  assert.equal(buscas, 1);
  assert.equal(emitidos[0].external_reference, aprovado.external_reference);
  assert.equal(emitidos[0].items[0].unit_price, 692979);
  assert.equal(new URL(emitidos[0].back_urls.success).searchParams.get("pacote"), pacote);
  assert.equal(new URL(emitidos[0].notification_url).pathname, "/api/webhook/mercadopago");
});

test("o checkout dos convênios em preview exige a credencial de teste", async () => {
  const servico = loadTypeScript("../app/services/cooperativas/pagamento.ts", {
    "@/app/lib/cooperativas/pacotes": lib,
    mercadopago: {
      __esModule: true,
      default: class { constructor() { assert.fail("Preview não pode criar o cliente com a credencial real"); } },
    },
  }, { ...envTeste, VERCEL_ENV: "preview" });
  const db = { from() {
    return {
      select() { return this; },
      eq() { return this; },
      async maybeSingle() { return { data: { id: pacote, meio_pagamento: "mercadopago", total_centavos: "800000" } }; },
    };
  } };
  await assert.rejects(servico.criarCheckoutCooperativa(db, pacote), /cooperativa_checkout_indisponivel/);
});

test("conferência no provedor relê o pagamento e sinaliza duas aprovações", async () => {
  let resultados = [];
  let pagamentoAtual = aprovado;
  let consultas = 0;
  const pagamentosAceitos = [];
  const servico = loadTypeScript("../app/services/cooperativas/pagamento.ts", {
    "@/app/lib/cooperativas/pacotes": lib,
    mercadopago: {
      __esModule: true, default: class {},
      Payment: class {
        async search({ options }) {
          assert.equal(options.external_reference, aprovado.external_reference);
          return { results: resultados, paging: { total: resultados.length } };
        }
        async get({ id }) {
          assert.equal(id, "517");
          consultas++;
          return pagamentoAtual;
        }
      },
    },
  }, envTeste);
  const pacoteEmAberto = { meio_pagamento: "mercadopago", checkout_iniciado_em: "2026-12-15" };
  const db = {
    from() { return { select() { return this; }, eq() { return this; }, async maybeSingle() { return { data: pacoteEmAberto }; } }; },
    async rpc(fn, args) { pagamentosAceitos.push([fn, args]); return { data: true }; },
  };
  assert.equal(await servico.conferirPagamentoCooperativa(db, pacote), "pendente");
  resultados = [aprovado, { ...aprovado, id: 518 }];
  assert.equal(await servico.conferirPagamentoCooperativa(db, pacote), "revisao");
  assert.equal(consultas, 0);
  resultados = [aprovado];
  pagamentoAtual = { ...aprovado, external_reference: "cooperativa:outro-pacote" };
  assert.equal(await servico.conferirPagamentoCooperativa(db, pacote), "revisao");
  pagamentoAtual = aprovado;
  assert.equal(await servico.conferirPagamentoCooperativa(db, pacote), "confirmado");
  assert.equal(consultas, 2);
  assert.equal(pagamentosAceitos.length, 1);
});

test("webhook habitual só entrega o pacote ao convênio após validar assinatura e consultar o provedor", async () => {
  const operacoes = [];
  const db = { async rpc(fn, args) { operacoes.push([fn, args]); return { data: true }; } };
  const webhook = loadTypeScript("../app/api/webhook/mercadopago/route.ts", {
    "node:crypto": { createHmac, timingSafeEqual },
    "next/server": { NextResponse: { json: (body, options) => Response.json(body, options) } },
    "@supabase/supabase-js": { createClient: () => db },
    "@/app/lib/planos/referencia-migracao": {},
    "@/app/lib/promocoes/ofertaCheckout": {},
    "@/app/services/cooperativas/pagamento": pagamento,
    mercadopago: {
      __esModule: true, default: class {},
      Payment: class {
        async get({ id }) {
          assert.equal(id, "517");
          return aprovado;
        }
      },
    },
  }, envTeste);
  const ts = "42";
  const requestId = "notificacao-ficticia";
  const digest = createHmac("sha256", envTeste.MERCADOPAGO_WEBHOOK_SECRET)
    .update(`id:517;request-id:${requestId};ts:${ts};`).digest("hex");
  function notificar(assinatura) {
    const url = new URL("https://pecuariatech.example/api/webhook/mercadopago?data.id=517");
    return webhook.POST(Object.assign(new Request(url, {
      method: "POST",
      headers: { "x-request-id": requestId, "x-signature": `ts=${ts},v1=${assinatura}` },
      body: JSON.stringify({ type: "payment", data: { id: "517" }, status: "pending" }),
    }), { nextUrl: url }));
  }
  assert.equal((await notificar("0".repeat(64))).status, 401);
  assert.deepEqual(operacoes, []);
  assert.equal((await notificar(digest)).status, 200);
  assert.equal(operacoes.length, 1);
  assert.equal(operacoes[0][0], "cooperativa_confirmar_pagamento");
});

test("Admin Master pode registrar dinheiro ou liberar gratuidade com operações distintas", async () => {
  const chamadas = [];
  const usuario = "admin-sessao";
  let autorizado = false;
  const rota = loadTypeScript("../app/api/admin/cooperativas/route.ts", {
    "@/app/lib/cooperativas/pacotes": lib,
    "@/app/services/admin/requireAdminMaster": {
      requireAdminMaster: async () => autorizado ? { authorized: true, userId: usuario } : { authorized: false, status: 403 },
    },
    "@/app/services/cooperativas/contexto": {
      bancoCooperativa: () => ({ async rpc(nome, args) {
        chamadas.push([nome, args]);
        return { data: nome === "cooperativa_criar_pacote" ? pacote : true };
      } }),
      convenioJson: (body, status = 200) => Response.json(body, { status }),
      emailConvenio: email => email,
    },
    "@/app/services/cooperativas/pagamento": {},
  });
  const enviar = body => rota.POST(new Request("https://pecuariatech.example/api/admin/cooperativas", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }));
  assert.equal((await enviar({ acao: "liberar_gratuidade", pacote })).status, 403);
  assert.deepEqual(chamadas, []);
  autorizado = true;

  assert.equal((await enviar({
    acao: "criar", nome: "Cooperativa", email: "coop@example.test", meio: "gratuidade",
    vagas: 100, meses: 6, desconto: 30, baseCentavos: 50000,
  })).status, 201);
  assert.deepEqual(chamadas.shift(), ["cooperativa_criar_pacote", {
    p_nome: "Cooperativa", p_email: "coop@example.test", p_admin: usuario, p_vagas: "100",
    p_meses: 6, p_desconto: 100, p_meio: "gratuidade", p_preco_base_centavos: null,
  }]);

  assert.equal((await enviar({ acao: "confirmar_banco", pacote, forma: "pix", centavos: 12500 })).status, 400);
  assert.equal((await enviar({ acao: "confirmar_banco", pacote, forma: "dinheiro", centavos: 0 })).status, 400);
  assert.deepEqual(chamadas, []);
  assert.equal((await enviar({ acao: "confirmar_banco", pacote, forma: "dinheiro", centavos: 12500 })).status, 200);
  assert.deepEqual(chamadas.shift(), ["cooperativa_confirmar_recebimento_direto", {
    p_pacote: pacote, p_admin: usuario, p_forma: "dinheiro", p_referencia: null, p_total_centavos: "12500",
  }]);

  assert.equal((await enviar({ acao: "liberar_gratuidade", pacote, admin: "outra-conta" })).status, 200);
  assert.deepEqual(chamadas.shift(), ["cooperativa_liberar_gratuidade", {
    p_pacote: pacote, p_admin: usuario,
  }]);
});

test("o acesso patrocinado tem os mesmos benefícios operacionais do Dominus pago", async () => {
  const vigencia = "2035-02-10";
  let userId = "cooperado-sessao";
  let patrocinado = true;
  let assinatura = "premium_dominus";
  let consultasVinculo = 0;
  const db = {
    rpc: async (name, args) => {
      assert.equal(name, "cooperativa_vigencia");
      assert.deepEqual(args, { p_usuario: userId });
      return { data: patrocinado ? vigencia : null };
    },
    from(table) {
      if (table === "cooperativa_pacotes") {
        consultasVinculo++;
        return {
          select(coluna) { assert.equal(coluna, "id"); return this; },
          eq(coluna, valor) {
            assert.equal(coluna, "operador_id");
            assert.equal(valor, userId);
            return this;
          },
          limit(quantidade) { assert.equal(quantidade, 1); return this; },
          async maybeSingle() { return { data: userId === "responsavel-sessao" ? { id: pacote } : null }; },
        };
      }
      const query = {
        select() { return this; }, eq() { return this; }, in() { return this; },
        lte() { return this; }, gte() { return this; }, gt() { return this; },
        order() { return this; }, limit() { return this; },
        async maybeSingle() {
          return { data: table === "assinaturas" && !patrocinado && assinatura
            ? { plano: assinatura, data_fim: vigencia, valor_pago: 47.49 } : null };
        },
        then(resolve) {
          assert.equal(table, "planos");
          return resolve({ data: [
            { codigo: "premium_dominus", nivel_ordem: 5 },
            { codigo: "basico", nivel_ordem: 1 },
          ] });
        },
      };
      return query;
    },
  };
  const rota = loadTypeScript("../app/api/assinaturas/status/route.ts", {
    "next/server": { NextResponse: { json: (body, options) => Response.json(body, options) } },
    "@supabase/supabase-js": { createClient: () => db },
    "@/app/lib/supabase-server": { createSupabaseServer: async () => ({ auth: {
      getUser: async () => ({ data: { user: { id: userId } } }),
    } }) },
    "@/app/lib/rtv-membership": { readRtvMembership: async () => ({ data: null }) },
    "@/app/services/admin/requireAdminMaster": { requireAdminMaster: async () => ({ authorized: false, status: 403 }) },
  }, envTeste);
  const convenio = await (await rota.GET()).json();
  patrocinado = false;
  const pago = await (await rota.GET()).json();

  assert.equal(convenio.ativo, true);
  assert.equal(convenio.plano, "premium_dominus");
  assert.equal(convenio.nivel, pago.nivel);
  assert.equal(convenio.origem, "patrocinio_cooperativa");
  assert.deepEqual(convenio.beneficios, pago.beneficios);
  assert.equal(pago.assinatura_paga_ativa, true);
  assert.equal(convenio.assinatura_paga_ativa, false);
  assert.equal(consultasVinculo, 0);
  assert.equal("gestor_cooperativa" in convenio, false);

  const entrada = new Request("https://pecuariatech.example/api/assinaturas/status?incluir_cooperativa=1");
  patrocinado = true;
  const cooperado = await (await rota.GET(entrada)).json();
  assert.equal(cooperado.gestor_cooperativa, false);
  assert.equal(cooperado.plano, "premium_dominus");

  userId = "responsavel-sessao";
  patrocinado = false;
  assinatura = "basico";
  const responsavel = await (await rota.GET(entrada)).json();
  assert.equal(responsavel.gestor_cooperativa, true);
  assert.equal(responsavel.ativo, true);
  assert.equal(responsavel.plano, "basico");
  assert.equal(responsavel.assinatura_paga_ativa, true);
  assert.equal(responsavel.beneficios.engorda_ultra, false);

  assinatura = null;
  const semPlano = await (await rota.GET(entrada)).json();
  assert.equal(semPlano.gestor_cooperativa, true);
  assert.equal(semPlano.ativo, false);
  assert.equal(semPlano.assinatura_paga_ativa, false);
});

test("o login comum oferece os dois painéis ao responsável que também tem plano", () => {
  const { destinoAposLogin, retornoInterno } = loadTypeScript("../app/lib/planos/fluxo-compra.ts");
  const doisPaineis = { ativo: true, gestor_cooperativa: true };

  assert.equal(destinoAposLogin(doisPaineis, false), "escolher-painel");
  assert.equal(destinoAposLogin({ ativo: false, gestor_cooperativa: true }, false), "cooperativa");
  assert.equal(destinoAposLogin({ ativo: true, gestor_cooperativa: false }, false), "dashboard");
  assert.equal(destinoAposLogin({ ativo: false }, false), "planos");
  assert.equal(destinoAposLogin(doisPaineis, true), "dashboard/rtv");
  assert.equal(destinoAposLogin({ ...doisPaineis, is_admin: true }, true), "dashboard");
  assert.equal(retornoInterno("/pt/cooperativa/resgatar?convite=teste"), "/pt/cooperativa/resgatar?convite=teste");
});

test("quantidades e recebimentos elevados preservam os centavos e rejeitam frações de vagas", () => {
  assert.equal(lib.inteiroDecimal("900719925474099312345"), "900719925474099312345");
  assert.equal(lib.inteiroDecimal("0.5"), null);
  assert.equal(lib.inteiroDecimal(9007199254740992), null);
  assert.equal(lib.lerReaisExatos("900719925474099312345,09"), "90071992547409931234509");
});

test("preços de convênio altos demais para preservar centavos não chegam ao Mercado Pago", async () => {
  const db = { from() {
    return {
      select() { return this; },
      eq() { return this; },
      async maybeSingle() {
        return { data: { id: pacote, meio_pagamento: "mercadopago", total_centavos: "90071992547409931" } };
      },
      update() { assert.fail("O checkout não deve ser reservado com valor impreciso"); },
    };
  } };
  await assert.rejects(pagamento.criarCheckoutCooperativa(db, pacote), /cooperativa_valor_checkout_invalido/);
});

test("somente o titular identificado pela sessão pode autorizar ou retirar a participação", async () => {
  const chamadas = [];
  let acesso = { allowed: true, actor: "produtor", userId: "titular" };
  const rota = loadTypeScript("../app/api/cooperativas/resgatar/route.ts", {
    "@/app/lib/cooperativas/pacotes": lib,
    "@/app/api/_lib/requireNonRtvOperationalAccess": { requireNonRtvOperationalAccess: async () => acesso },
    "@/app/services/cooperativas/contexto": {
      bancoCooperativa: () => ({ async rpc(nome, args) { chamadas.push([nome, args]); return { data: true }; } }),
      convenioJson: (body, status = 200) => Response.json(body, { status }),
    },
  });
  const enviar = autorizar => rota.POST(new Request("https://pecuariatech.example/api/cooperativas/resgatar", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ codigo: pacote, acao: "acompanhamento", autorizar, userId: "terceiro" }),
  }));
  assert.equal((await enviar("sim")).status, 400);
  assert.equal((await enviar(true)).status, 200);
  assert.equal((await enviar(false)).status, 200);
  acesso = { allowed: true, actor: "admin_master", userId: "admin" };
  assert.equal((await enviar(true)).status, 403);
  assert.deepEqual(chamadas, [true, false].map(p_autorizar => ["cooperativa_autorizar_acompanhamento", {
    p_codigo: pacote, p_usuario: "titular", p_autorizar,
  }]));
});

test("a tela de cooperativas abre apenas para Master e orienta os demais perfis", async () => {
  const PainelConvenio = () => null;
  const render = (type, props) => ({ type, props });
  const LoginLink = () => null;
  let acesso = { authorized: true, status: 200, userId: "master-sessao" };
  const { default: page } = loadTypeScript("../app/[lang]/dashboard/admin/cooperativas/page.tsx", {
    "react/jsx-runtime": { jsx: render, jsxs: render },
    "next/link": LoginLink,
    "next/navigation": { redirect(destino) { throw new Error(destino); } },
    "@/app/components/cooperativas/PainelConvenio": PainelConvenio,
    "@/app/lib/planos/fluxo-compra": loadTypeScript("../app/lib/planos/fluxo-compra.ts"),
    "@/app/services/admin/requireAdminMaster": { requireAdminMaster: async () => acesso },
  });
  const abrir = (lang = "pt") => page({ params: Promise.resolve({ lang }) });

  assert.deepEqual(await abrir(), { type: PainelConvenio, props: { admin: true, lang: "pt" } });
  acesso = { authorized: false, status: 403 };
  const bloqueio = await abrir("es");
  assert.match(bloqueio.props.children[0].props.children, /Acesso restrito/);
  assert.equal(bloqueio.props.children[2].type, LoginLink);
  assert.equal(bloqueio.props.children[2].props.href, "/es/login?next=%2Fes%2Fdashboard%2Fadmin%2Fcooperativas");
  acesso = { authorized: false, status: 401 };
  await assert.rejects(abrir(), /\/pt\/login\?next=%2Fpt%2Fdashboard%2Fadmin%2Fcooperativas/);
  acesso = { authorized: false, status: 500 };
  await assert.rejects(abrir(), /verificar o acesso/);
});

test("o proxy preserva o destino ao pedir login para o painel de cooperativas", async () => {
  const { proxy } = loadTypeScript("../proxy.ts", {
    "next/server": { NextResponse: { redirect: url => url.pathname + url.search } },
    "@supabase/ssr": {},
    "@/app/lib/planos/fluxo-compra": loadTypeScript("../app/lib/planos/fluxo-compra.ts"),
    "@/app/lib/rtv-membership": {},
  });
  const abrir = pathname => proxy({
    method: "GET", url: "https://pecuariatech.example" + pathname, nextUrl: { pathname },
    cookies: { getAll: () => [] },
  });
  assert.equal(await abrir("/pt/dashboard/admin/cooperativas"), "/pt/login?next=%2Fpt%2Fdashboard%2Fadmin%2Fcooperativas");
  assert.equal(await abrir("/es/dashboard/admin/cooperativas/"), "/es/login?next=%2Fes%2Fdashboard%2Fadmin%2Fcooperativas");
  assert.equal(await abrir("/pt/dashboard/admin"), "/pt/login");
});

test("a Engorda anuncia Meat Intelligence apenas ao Dominus e ao Admin Master", async () => {
  let actor = "non_rtv";
  let plano = "premium_dominus";
  const db = { from(table) {
    return {
      select() { return this; },
      eq(field, value) {
        assert.equal(field, "user_id");
        assert.equal(value, "titular");
        return this;
      },
      order() { assert.equal(table, "engorda"); return Promise.resolve({ data: [] }); },
      async maybeSingle() { assert.equal(table, "vw_engorda"); return { data: null }; },
    };
  } };
  const engorda = loadTypeScript("../app/api/engorda/route.ts", {
    "next/server": { NextResponse: { json: (body, options) => Response.json(body, options) } },
    "@/app/api/_lib/requireNonRtvOperationalAccess": {
      requireNonRtvOperationalAccess: async () => ({ allowed: true, actor, userId: "titular" }),
    },
    "@supabase/supabase-js": { createClient: () => db },
    "../../lib/supabase-server": { createSupabaseServer: async () => ({
      auth: { getUser: async () => ({ data: { user: { id: "titular" } } }) },
    }) },
    "../../lib/getStatusPlanoSSR": { requireBenefitSSR: async benefit => {
      assert.equal(benefit, "engorda_base");
      return { allowed: true, status: { plano } };
    } },
  }, envTeste, async () => Response.json([]));

  for (const perfil of [
    { actor: "non_rtv", plano: "premium_dominus", permitido: true },
    { actor: "non_rtv", plano: "empresarial", permitido: false },
    { actor: "non_rtv", plano: "ultra", permitido: false },
    { actor: "admin_master", plano: "master", permitido: true },
  ]) {
    ({ actor, plano } = perfil);
    const resposta = await engorda.GET(new Request("https://pecuariatech.example/api/engorda"));
    assert.equal(resposta.status, 200);
    const dados = await resposta.json();
    assert.deepEqual(dados.rows, []);
    assert.equal(dados.meat_intelligence_disponivel, perfil.permitido);
  }
});

test("o painel da cooperativa exibe apenas a carteira vinculada à sessão", async () => {
  const outro = "d4c92b15-aa85-4604-9cec-cf3f39271b87";
  const registros = [
    { id: pacote, operador_id: "operador-A" },
    { id: outro, operador_id: "operador-B" },
  ];
  let operador = "operador-A";
  const db = {
    from(table) {
      assert.equal(table, "cooperativa_pacotes");
      let linhas = registros;
      return {
        select() { return this; },
        eq(coluna, valor) { linhas = linhas.filter(linha => linha[coluna] === valor); return this; },
        order() { return this; },
        async limit() { return { data: linhas }; },
        async maybeSingle() { return { data: linhas[0] ?? null }; },
      };
    },
    async rpc(nome, parametros) {
      assert.equal(nome, "cooperativa_acompanhamento");
      assert.deepEqual(parametros, { p_pacote: pacote, p_operador: "operador-A" });
      return { data: "de_25_a_49" };
    },
  };
  const portal = loadTypeScript("../app/api/cooperativas/route.ts", {
    "@/app/api/_lib/requireNonRtvOperationalAccess": {
      requireNonRtvOperationalAccess: async () => ({ allowed: true, actor: "non_rtv", userId: operador }),
    },
    "@/app/lib/cooperativas/pacotes": lib,
    "@/app/services/cooperativas/contexto": {
      bancoCooperativa: () => db,
      convenioJson: (body, status = 200) => Response.json(body, { status }),
      listarConvites: async (_db, id) => {
        assert.equal(id, pacote);
        return { convites: [], total: 0, ativadas: 0 };
      },
    },
  });
  const consultar = (query = "") => portal.GET({ nextUrl: new URL("https://pecuariatech.example/api/cooperativas" + query) });
  assert.deepEqual((await (await consultar()).json()).pacotes.map(item => item.id), [pacote]);
  assert.equal((await consultar("?pacote=" + outro)).status, 404);
  assert.equal((await (await consultar("?pacote=" + pacote)).json()).acompanhamento, "de_25_a_49");
  operador = "sem-convenio";
  assert.equal((await consultar()).status, 403);
});

test("o Financeiro mantém zero registrado e não exibe classificações ou tendências sem série", () => {
  let data = { risco_estrutural: "indisponivel" };
  const render = (type, props) => ({ type, props });
  const Componente = () => null;
  const { default: Financeiro } = loadTypeScript("../app/dashboard/financeiro/components/FinanceiroClient.tsx", {
    "react/jsx-runtime": { jsx: render, jsxs: render },
    "next/link": Componente,
    "next/dynamic": () => Componente,
    react: { useState: inicial => [inicial, () => {}] },
    "@/app/lib/financeiro/acesso-importacao": loadTypeScript("../app/lib/financeiro/acesso-importacao.ts"),
    "../../DashboardContext": { useDashboard: () => ({ data, loading: false, dashboardRefreshKey: 0 }) },
    "../../components/UploadPlanilha": Componente,
    recharts: Object.fromEntries([
      "RadarChart", "PolarGrid", "PolarAngleAxis", "PolarRadiusAxis", "Radar", "ResponsiveContainer", "Tooltip",
    ].map(nome => [nome, Componente])),
  });
  const vazio = JSON.stringify(Financeiro());
  assert.match(vazio, /Indicador indisponível/);
  assert.match(vazio, /Resultado\/receita/);
  assert.match(vazio, /Aguardando dados dos pilares/);
  assert.doesNotMatch(vazio, /CAIXA SAUDÁVEL|RETORNO MODERADO|CRÍTICO|\+5%/);

  data = { roi: 0, margem: 14.3, ebitda: 2100, risco_estrutural: "baixo" };
  const comDados = JSON.stringify(Financeiro());
  assert.match(comDados, /"0%"/);
  assert.match(comDados, /14,3%/);
  assert.match(comDados, /2\.100,00/);
  assert.match(comDados, /"baixo"/);
  assert.doesNotMatch(comDados, /\+5%/);
});

test("a rota de rastreabilidade verifica plano, perfil e titular antes de ler os vínculos", async () => {
  let acesso = { allowed: true, actor: "non_rtv", userId: "produtor" };
  let status = { ativo: true, plano: "premium_dominus" };
  let consultas = 0;
  let filtroLote = null;
  const db = { from(table) {
    assert.equal(table, "engorda_animais");
    consultas++;
    return {
      select() { return this; },
      eq(campo, valor) {
        if (campo === "engorda_id") {
          filtroLote = valor;
        } else {
          assert.equal(campo, "user_id");
          assert.equal(valor, acesso.userId);
        }
        return this;
      },
      order() { return this; },
      limit() { return this; },
      async overrideTypes() { return { data: [] }; },
    };
  } };
  const rota = loadTypeScript("../app/api/engorda/animais/route.ts", {
    "next/server": { NextResponse: { json: (body, options) => Response.json(body, options) } },
    "@/app/api/_lib/requireNonRtvOperationalAccess": { requireNonRtvOperationalAccess: async () => acesso },
    "@/app/lib/supabase-server": {
      createSupabaseServer: async () => ({ auth: { getUser: async () => ({ data: { user: { id: acesso.userId } } }) } }),
    },
    "@/app/lib/getStatusPlanoSSR": { getStatusPlanoSSR: async () => status },
    "@supabase/supabase-js": { createClient: () => db },
  }, envTeste);
  const consultar = (query = "") => rota.GET({ nextUrl: new URL("https://pecuariatech.example/api/engorda/animais?visao=meat-intelligence" + query) });

  for (const plano of ["basico", "profissional", "ultra", "empresarial"]) {
    status = { ativo: true, plano };
    assert.equal((await consultar()).status, 403);
  }
  status = { ativo: false, plano: "premium_dominus" };
  assert.equal((await consultar()).status, 403);
  acesso = { allowed: false, status: 403, reason: "rtv_access_denied" };
  assert.equal((await consultar()).status, 403);
  assert.equal(consultas, 0);

  status = { ativo: true, plano: "premium_dominus", origem: "patrocinio_cooperativa" };
  acesso = { allowed: true, actor: "non_rtv", userId: "produtor" };
  assert.deepEqual(await (await consultar()).json(), { ok: true, associations: [], proximo_cursor: null });
  assert.equal(filtroLote, null);
  assert.equal((await consultar("&lote_id=invalido")).status, 400);
  assert.equal((await consultar("&lote_id=" + pacote)).status, 200);
  assert.equal(filtroLote, pacote);
  acesso = { allowed: true, actor: "admin_master", userId: "admin" };
  status = { ativo: false };
  assert.equal((await consultar()).status, 200);
  assert.equal(consultas, 3);
});

test("a simulação de Pastagem trabalha com a área e as UA informadas", () => {
  const render = (type, props) => ({ type, props });
  let proximoEstado = 0;
  const estados = [];
  const { default: Pastagem, calcularAutonomiaForrageira } = loadTypeScript("../app/dashboard/pastagem/components/PastagemAnalise.tsx", {
    "react/jsx-runtime": { jsx: render, jsxs: render },
    react: {
      useEffect() {},
      useState(inicial) {
        const indice = proximoEstado++;
        if (!(indice in estados)) estados[indice] = inicial;
        return [estados[indice], valor => { estados[indice] = valor; }];
      },
    },
  });
  function procurar(elemento, tipo) {
    if (Array.isArray(elemento)) return elemento.flatMap(filho => procurar(filho, tipo));
    if (!elemento?.props) return [];
    return elemento.type === tipo ? [elemento] : procurar(elemento.props.children, tipo);
  }
  function tela() {
    proximoEstado = 0;
    return Pastagem({ onVoltar() {} });
  }

  assert.deepEqual(calcularAutonomiaForrageira(6, 1000, 700, 450), { estoqueUtil: 1800, dias: 4 });
  assert.deepEqual(calcularAutonomiaForrageira(6, 500, 700, 450), { estoqueUtil: 0, dias: 0 });
  assert.equal(calcularAutonomiaForrageira(6, 1000, 700, 0), null);
  assert.equal(calcularAutonomiaForrageira(6, Number.NaN, 700, 450), null);
  assert.equal(calcularAutonomiaForrageira(6, 1000, -1, 450), null);

  const inicial = tela();
  assert.match(procurar(inicial, "output")[0].props.children, /Preencha/);
  const [area, unidades] = procurar(inicial, "input");
  area.props.onChange({ target: { value: "50" } });
  unidades.props.onChange({ target: { value: "75" } });
  assert.equal(procurar(tela(), "output")[0].props.children, "1,5 UA/ha");
  unidades.props.onChange({ target: { value: "0" } });
  assert.equal(procurar(tela(), "output")[0].props.children, "0 UA/ha");
  area.props.onChange({ target: { value: "0" } });
  assert.match(procurar(tela(), "output")[0].props.children, /Preencha/);
});

test("a cobertura do lote conta animais únicos e mantém pendências do histórico", () => {
  const { montarDossieLote, csvDossieLote } = loadTypeScript("../app/lib/rastreabilidade-lote.ts");
  const registro = {
    id: "vinculo-1", animal_id: "animal-1", animal: "Brinco 1", lote: "Lote 1",
    origem: 'Pasto "Norte", 1', data_entrada: "2026-11-01", data_saida: null,
  };
  const dossie = montarDossieLote([
    registro,
    { ...registro, id: "vinculo-2", animal_id: "animal-2", animal: "+ Brinco 2" },
    { ...registro, id: "vinculo-3", animal_id: "animal-2", animal: "+ Brinco 2", origem: null },
    { ...registro, id: "vinculo-4", animal_id: "animal-3", animal: " ", data_entrada: "" },
  ]);

  assert.equal(dossie.total, 3);
  assert.equal(dossie.completos, 1);
  assert.deepEqual(dossie.pendentes.map(animal => animal.id), ["animal-2", "animal-3"]);
  assert.equal(dossie.vinculos.length, 4);
  assert.deepEqual(montarDossieLote([]), { vinculos: [], pendentes: [], total: 0, completos: 0 });
  const csv = csvDossieLote(dossie, "2026-12-16T15:00:00Z");
  assert.match(csv, /Origem registrada \/ Recorded origin/);
  assert.match(csv, /"Pasto ""Norte"", 1"/);
  assert.ok(csv.includes('"\'+' + ' Brinco 2"'));
  assert.match(csv, /Origem ausente \/ Missing origin/);
  assert.match(csv, /Entrada ausente \/ Missing entry date/);
});

test("o fechamento separa migrações das assinaturas pelo ID do pagamento", () => {
  const { classificarPagamentos } = loadTypeScript("../app/services/admin/nura/getReceitaComercial.ts");
  const base = { payment_id: "1", valor: "47.49" };
  assert.deepEqual(classificarPagamentos([base, base, { payment_id: "2", valor: "101.53" }], new Set(["2"])), {
    assinaturas: { quantidade: 1, centavos: 4749 },
    migracoes: { quantidade: 1, centavos: 10153 },
  });
  assert.deepEqual(classificarPagamentos([base, { ...base, valor: "20" }], new Set()), {
    assinaturas: null, migracoes: null,
  });
  assert.equal(classificarPagamentos([{ payment_id: "1", valor: "" }], new Set()).assinaturas, null);
});

test("o checklist reflete o resgate e a vigência do pacote, sem exportar links", () => {
  const { checklistCooperado, demonstrativoCooperados } = loadTypeScript("../app/lib/cooperativas/checklist.ts");
  const hoje = Date.parse("2026-12-16T15:00:00Z");
  const convite = { email: "cooperado@example.com", criado_em: "2026-12-15", resgatado_em: null, id: "codigo-privado" };
  const pacote = { nome: "Convênio", expira_em: "2027-01-01", suspenso_em: null };
  assert.equal(checklistCooperado(convite, pacote, hoje).situacao, "Aguardando resgate");
  const ativado = { ...convite, resgatado_em: "2026-12-16" };
  assert.equal(checklistCooperado(ativado, pacote, hoje).situacao, "Dominus ativo");
  assert.equal(checklistCooperado(ativado, { ...pacote, expira_em: "2026-12-16" }, hoje).situacao, "Vigência encerrada");
  assert.equal(checklistCooperado(ativado, { ...pacote, suspenso_em: "2026-12-16" }, hoje).situacao, "Suspenso");
  const csv = demonstrativoCooperados([convite, ativado], pacote, hoje);
  assert.match(csv, /Aguardando resgate/);
  assert.match(csv, /Dominus ativo/);
  assert.doesNotMatch(csv, /codigo-privado/);
});

test("a apuração distingue os descartes, divergência e rendimento em peso", () => {
  const { validarApuracao, indicadoresCarcaca } = loadTypeScript("../app/lib/carcacas.ts");
  const base = {
    engorda_id: pacote, data_abate: "2026-12-16", frigorifico: "Unidade A", referencia: "ROM-1",
    fazenda_total: 50, descarte_fazenda: 2, recebidos: 47, descarte_frigorifico: 2,
    peso_saida_fazenda_kg: 24000, peso_recepcao_kg: 23750,
    peso_vivo_kg: 22500, carcaca_kg: 11250, valor_liquido_brl: null,
  };
  assert.equal(validarApuracao(base), true);
  const resultado = indicadoresCarcaca(base);
  assert.equal(resultado.rendimento, 50);
  assert.equal(resultado.descarteFazendaPct, 4);
  assert.equal(resultado.descarteFrigorificoPct, 2 / 47 * 100);
  assert.equal(resultado.divergencia, -1);
  assert.equal(resultado.diferencaPesoTransporte, -250);
  assert.equal(resultado.kgPorAnimal, 250);
  assert.equal(resultado.valorPorKg, null);
  assert.equal(indicadoresCarcaca({ ...base, valor_liquido_brl: 225000 }).valorPorKg, 20);
  assert.equal(validarApuracao({ ...base, descarte_frigorifico: 47 }), false);
  assert.equal(validarApuracao({ ...base, carcaca_kg: 30000 }), false);
  assert.equal(validarApuracao({ ...base, data_abate: "2026-02-30" }), false);
});


test("a API de carcaças bloqueia outros planos e lotes de outro titular", async () => {
  const lib = loadTypeScript("../app/lib/carcacas.ts");
  let plano = "empresarial";
  let actor = "non_rtv";
  let leituras = 0;
  const db = { from(tabela) {
    assert.equal(tabela, "engorda");
    leituras++;
    return {
      select() { return this; },
      eq(campo, valor) { assert.equal(campo, "user_id"); assert.equal(valor, "titular"); return this; },
      order(campo) { return campo === "id" ? Promise.resolve({ data: [{ id: pacote, lote: "A" }] }) : this; },
    };
  } };
  const rota = loadTypeScript("../app/api/engorda/carcacas/route.ts", {
    "@/app/api/_lib/requireNonRtvOperationalAccess": {
      requireNonRtvOperationalAccess: async () => actor === "rtv"
        ? { allowed: false, status: 403 } : { allowed: true, actor, userId: "titular" },
    },
    "@/app/lib/getStatusPlanoSSR": { getStatusPlanoSSR: async () => ({ ativo: true, plano }) },
    "@/app/lib/carcacas": lib,
    "@supabase/supabase-js": { createClient: () => db },
  }, envTeste);
  const consultar = (query = "") => rota.GET(new Request("https://pecuariatech.example/api/engorda/carcacas" + query));
  assert.equal((await consultar()).status, 403);
  plano = "premium_dominus";
  actor = "rtv";
  assert.equal((await consultar()).status, 403);
  assert.equal(leituras, 0);

  actor = "non_rtv";
  assert.equal((await consultar("?lote=d4c92b15-aa85-4604-9cec-cf3f39271b87")).status, 404);
  assert.deepEqual((await (await consultar()).json()).lotes, [{ id: pacote, lote: "A" }]);
  actor = "admin_master";
  plano = "empresarial";
  assert.equal((await consultar()).status, 200);
});
