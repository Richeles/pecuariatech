import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

let tests = 0, calls = [], access, gate, records, dbError, dto;
const check = (fn) => { fn(); tests++; };
const root = new URL("../", import.meta.url);
const mockClient = () => ({
  from(table) {
    calls.push(["from", table]);
    const output = () => ({ data: records, error: dbError });
    return {
      select(cols) { calls.push(["select", cols]); return this; },
      eq(key, value) { calls.push(["eq", key, value]); return this; },
      order(key) { calls.push(["order", key]); return this; },
      limit(n) { calls.push(["limit", n]); return Promise.resolve(output()); },
      range(from, to) { calls.push(["range", from, to]); return Promise.resolve(output()); },
      insert(row) { calls.push(["insert", row]); return this; },
      single() { return Promise.resolve(output()); },
    };
  },
});
const stubs = {
  createClient: mockClient,
  createSSRClient: async () => mockClient(),
  requireNonRtvOperationalAccess: async () => access,
  requireBenefitSSR: async (benefit) => { calls.push(["gate", benefit]); return gate; },
  inteligenciaFinanceiro: async () => { calls.push(["dto"]); return dto; },
};
function load(path, exports, extra = {}) {
  const raw = stripTypeScriptTypes(readFileSync(new URL(path, root), "utf8"), { mode: "transform" });
  const code = raw.replace(/^import .*;\s*$/gm, "").replace(/^export /gm, "");
  const deps = { ...stubs, ...extra };
  return new Function(...Object.keys(deps), code + "\nreturn {" + exports.join(",") + "};")(...Object.values(deps));
}
function reset() {
  calls = []; dbError = null; records = [];
  access = { allowed: true, actor: "non_rtv", userId: "tenant-A" };
  gate = { allowed: true };
  dto = { ok: true, data_status: "available", source: "public.vw_financeiro_resumo", periodo: "histórico", kpis: {
    receita_total: 1500, custos_totais: 1000, resultado_operacional: 500, margem_operacional_pct: 33.33, movimentacoes: 2,
  }, metadata: { limitations: ["Sem conciliação"] }, resumo_executivo: "Resultado registrado." };
}
const req = (path = "", body, origin = "https://example.invalid") => new Request("https://example.invalid/api/" + path,
  body === undefined ? undefined : { method: "POST", headers: { origin, "Content-Type": "application/json" }, body: JSON.stringify(body) });
const advanced = load("app/api/financeiro/indicadores-avancados/route.ts", ["GET"]).GET;
const chat = load("app/api/ultrachat/cfo/indicadores/route.ts", ["POST"]).POST;
const flow = load("app/api/financeiro/_lib/fluxo.ts", ["lerFluxoRegistrado", "financeiroJson"]);
const fluxo = load("app/api/financeiro/fluxo/route.ts", ["GET"], flow).GET;
const status = load("app/api/inteligencia/status/route.ts", ["GET"], flow).GET;
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "unit-test-only";
const origem = load("app/api/financeiro/_lib/origem.ts", ["origemFinanceira"]);
const contas = load("app/api/financeiro/contas/route.ts", ["GET", "POST"], origem);
for (const [handler, request, expectedGate] of [
  [advanced, req(), "financeiro_profissional"], [chat, req("", { pergunta: "qual resultado?" }), "cfo"],
  [fluxo, req(), "financeiro"], [status, req(), "financeiro"], [contas.GET, req(), "financeiro"],
  [contas.POST, req("", { descricao: "isolado", tipo: "pagar", valor: "1.20", vencimento: "2026-12-31" }), "financeiro"],
]) {
  reset(); access = { allowed: false, status: 401, reason: "authentication_required" };
  let r = await handler(request.clone()); check(() => assert.equal(r.status, 401)); check(() => assert.deepEqual(calls, []));
  reset(); access = { allowed: false, status: 403, reason: "rtv_operational_access_denied" };
  r = await handler(request.clone()); check(() => assert.equal(r.status, 403)); check(() => assert.deepEqual(calls, []));
  reset(); gate = { allowed: false, httpStatus: 403, reason: "plan_feature_not_included" };
  r = await handler(request.clone()); check(() => assert.equal(r.status, 403));
  check(() => assert.deepEqual(calls, [["gate", expectedGate]]));
}
reset();
let r = await advanced(req()), j = await r.json();
check(() => assert.equal(j.receita_total, 1500));
check(() => assert.equal(j.indicadores.resultado_operacional, 500));
check(() => assert.equal(r.headers.get("cache-control"), "private, no-store"));
for (const state of ["empty", "partial", "unavailable"]) {
  reset(); dto = { ...dto, ok: false, data_status: state };
  r = await advanced(req()); j = await r.json();
  check(() => assert.equal(j.receita_total, null));
  check(() => assert.equal(j.indicadores.resultado_operacional, null));
  check(() => assert.equal(j.data_status, state));
  check(() => assert.equal(r.status, state === "unavailable" ? 503 : 200));
  r = await chat(req("", { pergunta: "qual resultado?" })); j = await r.json();
  check(() => assert.equal(j.status, "sem_dados"));
}
reset(); dto.kpis.movimentacoes = 0;
j = await (await advanced(req())).json(); check(() => assert.equal(j.data_status, "empty")); check(() => assert.equal(j.resultado, null));
reset(); access.actor = "admin_master"; j = await (await advanced(req())).json(); check(() => assert.equal(j.ok, true));
reset(); j = await (await chat(req("", { pergunta: "qual resultado?" }))).json();
check(() => assert.equal(j.status, "ok")); check(() => assert.match(j.resposta, /não comprova saldo bancário/));
reset(); j = await (await fluxo(req())).json(); check(() => assert.equal(j.data_status, "empty")); check(() => assert.equal(j.resumo.risco, "SEM_CLASSIFICACAO"));
check(() => assert.deepEqual(calls.find(x => x[0] === "eq"), ["eq", "user_id", "tenant-A"]));
reset(); records = [
  { data: "2026-12-03", valor: 3, saldo_acumulado: null },
  { data: "2026-12-02", valor: 2, saldo_acumulado: "22" },
  { data: "2026-12-01", valor: 1, saldo_acumulado: "-5" },
];
j = await (await fluxo(req())).json();
check(() => assert.equal(j.fluxo[0].status_caixa, "ACUMULADO_NEGATIVO"));
check(() => assert.equal(j.fluxo[1].status_caixa, "ACUMULADO_NAO_NEGATIVO"));
check(() => assert.equal(j.fluxo[2].status_caixa, null));
check(() => assert.equal(j.resumo.risco, "SEM_CLASSIFICACAO"));
j = await (await status(req())).json(); check(() => assert.equal(j.indicadores.risco, "SEM_CLASSIFICACAO"));
reset(); dbError = { code: "42501" }; r = await fluxo(req()); check(() => assert.equal(r.status, 503));
reset(); records = Array.from({ length: 101 }, (_, i) => ({ id: String(i) }));
j = await (await contas.GET(req("contas?offset=100"))).json();
check(() => assert.equal(j.contas.length, 100)); check(() => assert.equal(j.next_offset, 200));
check(() => assert.deepEqual(calls.find(x => x[0] === "eq"), ["eq", "user_id", "tenant-A"]));
check(() => assert.deepEqual(calls.find(x => x[0] === "range"), ["range", 100, 200]));
const base = { descricao: "teste local", valor: "123.45", tipo: "pagar", vencimento: "2026-12-31", fornecedor: "teste" };
reset(); r = await contas.POST(req("", base, "https://else.invalid")); check(() => assert.equal(r.status, 403)); check(() => assert.deepEqual(calls, []));
for (const invalid of [{ valor: "0" }, { valor: "-1.00" }, { valor: "1.999" }, { vencimento: "2026-02-30" }, { tipo: "transferencia" }, { descricao: "" }]) {
  reset(); r = await contas.POST(req("", { ...base, ...invalid }));
  check(() => assert.equal(r.status, 400)); check(() => assert.equal(calls.some(x => x[0] === "insert"), false));
}
reset(); records = { id: "conta-1" };
r = await contas.POST(req("", { ...base, user_id: "tenant-B", status: "pago", cliente: "outro" }));
check(() => assert.equal(r.status, 201));
check(() => assert.deepEqual(calls.find(x => x[0] === "insert")[1], { user_id: "tenant-A", descricao: base.descricao, valor: "123.45", tipo: "pagar", vencimento: base.vencimento, status: "pendente", fornecedor: "teste", cliente: null }));
reset(); dbError = { code: "42501" }; r = await contas.POST(req("", base)); check(() => assert.equal(r.status, 503));
for (const [url,origin,host,site,expected] of [
  ["http://localhost:3333/api","http://127.0.0.1:3333","127.0.0.1:3333","same-origin",true],
  ["http://localhost:3333/api","http://127.0.0.1:3333","evil.invalid","same-origin",false],
  ["https://pecuariatech.com/api","https://evil.invalid","pecuariatech.com","cross-site",false],
  ["https://pecuariatech.com/api","https://pecuariatech.com","pecuariatech.com","cross-site",false],
  ["https://pecuariatech.com/api","https://pecuariatech.com","pecuariatech.com","same-origin",true],
]) {
  process.env.NEXT_PUBLIC_SITE_URL="http://127.0.0.1:3333";
  check(()=>assert.equal(origem.origemFinanceira(new Request(url,{headers:{origin,host,"sec-fetch-site":site}})),expected));
}
console.log(tests + " verificações de integridade financeira aprovadas (isoladas, sem banco/credenciais reais).");
