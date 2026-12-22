// Testes isolados do contrato de autorização e escopo. Sem Supabase real.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
const path = new URL("../app/api/cfo/_lib/legacyAccess.ts", import.meta.url);
const code = stripTypeScriptTypes(readFileSync(path, "utf8")).replace(/^import .*;\s*$/gm,"");
let access, benefit, calls;
const stubs = {
  NextResponse: { json(data, options) { return {data,...options}; } },
  requireNonRtvOperationalAccess: async () => access,
  requireBenefitSSR: async (name) => { assert.equal(name,"cfo"); return benefit; },
  createClient: () => ({ from(table) {
    calls.push(["from",table]);
    return {
      select(fields) { calls.push(["select",fields]); return this; },
      eq(key,value) { calls.push(["eq",key,value]); return this; },
      order(key) { calls.push(["order",key]); return this; },
      limit(n) { calls.push(["limit",n]); return Promise.resolve({data:[{periodo:"2026-12",receita_total:100,custo_total:80,resultado_operacional:20}],error:null}); }
    };
  }}),
};
const mod = new Function(...Object.keys(stubs), code.replace(/^export /gm,"") + "\nreturn { acessoLegadoCfo,historicoTitular };")(...Object.values(stubs));
const req = (id = "") => new Request("https://example.invalid/api/cfo/historico-v2" + (id ? "?user_id="+id : ""));
calls = [];
access = { allowed:false, reason:"authentication_required",status:401 };
assert.equal((await mod.acessoLegadoCfo(req())).response.status,401);
access = { allowed:false, reason:"rtv_operational_access_denied",status:403 };
assert.equal((await mod.acessoLegadoCfo(req())).response.status,403);
access = { allowed:true, actor:"non_rtv",userId:"titular-A" };
benefit = { allowed:true };
assert.equal((await mod.acessoLegadoCfo(req("titular-B"))).response.status,403);
benefit = { allowed:false,reason:"benefit_denied",httpStatus:403 };
assert.equal((await mod.acessoLegadoCfo(req())).response.status,403);
benefit = { allowed:true };
assert.deepEqual(await mod.acessoLegadoCfo(req()),{ok:true,actor:"non_rtv",userId:"titular-A"});
assert.equal(calls.length,0);
process.env.NEXT_PUBLIC_SUPABASE_URL="https://example.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY="fake-test-only";
const rows = await mod.historicoTitular("titular-A",12);
assert.deepEqual(rows,[{mes_referencia:"2026-12-01",receita_bruta:100,despesas_operacionais:80,resultado_operacional:20}]);
assert.deepEqual(calls[0],["from","financeiro_mensal_view"]);
assert.ok(calls.some(c=>JSON.stringify(c)===JSON.stringify(["eq","user_id","titular-A"])));
for (const file of ["alertas/enviar/route.ts","alertas/enviar-v2/route.ts"]) {
  const route = readFileSync(new URL("../app/api/cfo/" + file,import.meta.url),"utf8");
  assert.match(route,/acessoLegadoCfo\(request\)/);
  assert.match(route,/destino_de_alertas_nao_homologado_por_titular/);
  assert.doesNotMatch(route,/\.insert\(|\.update\(|fetch\(/);
}
// Exercita os quatro handlers, sem rede, com dados sintéticos.
function carregarRota(file, acesso, fonte) {
  const codigo = stripTypeScriptTypes(readFileSync(new URL("../app/api/cfo/" + file, import.meta.url), "utf8"))
    .replace(/^import .*;\s*$/gm,"").replace(/^export /gm,"");
  return new Function("acessoLegadoCfo", "historicoTitular", "legadoJson",
    codigo + "\nreturn typeof GET === 'function' ? GET : POST;")(acesso, fonte, (data, status=200) => ({data,status}));
}
const ok = async () => ({ok:true,actor:"non_rtv",userId:"titular-A"});
const negar = async () => ({ok:false,response:{status:403}});
const avaliar = async (row) => carregarRota("alertas/avaliar/route.ts", ok, async (userId, limite) => {
  assert.equal(userId,"titular-A"); assert.equal(limite,1);
  return row ? [row] : [];
})(req());
assert.equal((await avaliar(null)).data.alerta,null);
assert.equal((await avaliar({receita_bruta:100,resultado_operacional:-5})).data.alerta.tipo,"critico");
assert.equal((await avaliar({receita_bruta:100,resultado_operacional:10})).data.alerta.tipo,"atencao");
assert.equal((await avaliar({receita_bruta:100,resultado_operacional:30})).data.alerta,null);
assert.equal((await avaliar({receita_bruta:null,resultado_operacional:0})).status,503);
assert.equal((await carregarRota("historico-v2/route.ts",ok,async (id,n) => {
  assert.equal(id,"titular-A"); assert.equal(n,12); return [];
})(req())).status,200);
for (const file of ["historico-v2/route.ts","alertas/avaliar/route.ts","alertas/enviar/route.ts","alertas/enviar-v2/route.ts"]) {
  assert.equal((await carregarRota(file,negar,async()=>assert.fail("Leitura sem autorização"))(req())).status,403);
}
for (const file of ["alertas/enviar/route.ts","alertas/enviar-v2/route.ts"]) {
  assert.equal((await carregarRota(file,ok,async()=>assert.fail("Envio não homologado"))(req())).status,403);
  assert.equal((await carregarRota(file,async()=>({ok:true,actor:"admin_master",userId:"master"}),async()=>assert.fail("Envio não homologado"))(req())).status,503);
}
console.log("CFO: autorização, titular, fonte mensal e bloqueio dos envios legados aprovados em testes isolados.");
