const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

// Sessões e clientes locais. Estes testes nunca consultam ou escrevem em produção.
function carregar(path, deps = {}, env = {}, http = () => {throw Error("rede bloqueada")}) {
  const source = fs.readFileSync(path, "utf8");
  const code = ts.transpileModule(source, {compilerOptions:{
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX
  },fileName:path}).outputText;
  const exports = {};
  new Function("exports","require","process","fetch",code)(exports, key => {
    if (key === "next/server") return { NextResponse: Response };
    if (key === "react/jsx-runtime") return require(key);
    if (!(key in deps)) throw Error("Importação inesperada " + key);
    return deps[key];
  },{env},http);
  return exports;
}

for (const path of ["historico-v2","alertas/avaliar","alertas/enviar","alertas/enviar-v2"]) {
  test("CFO consolidado · " + path, async () => {
    let acesso, consultas = 0, envios = 0;
    const guard = carregar("app/api/cfo/_lib/somenteMaster.ts",{
      "@/app/services/admin/requireAdminMaster":{requireAdminMaster:async()=>{
        if (acesso === "falha") throw Error("offline");
        return { authorized: acesso === 200, status: acesso };
      }}
    });
    const query = {
      from(){return this},select(){return this},order(){return this},
      limit(){return this},single(){return {data:null}},eq(){return {data:[]}},
    };
    const route = carregar("app/api/cfo/"+path+"/route.ts",{
      "@/app/api/cfo/_lib/somenteMaster":guard,
      "@supabase/supabase-js":{createClient:()=>{consultas++;return query}}
    },{SUPABASE_URL:"https://example.invalid",SUPABASE_SERVICE_ROLE_KEY:"teste",
      TELEGRAM_BOT_TOKEN:"teste",TELEGRAM_CHAT_ID:"teste"},()=>{envios++;throw Error("envio")});
    const method = path.includes("enviar") ? "POST" : "GET";
    const call = (origin="https://exemplo.test") => route[method](new Request("https://exemplo.test/teste",{
      method,headers:origin ? {origin} : {}
    }));
    for (acesso of [401,403,500,"falha"]) {
      const res = await call();
      assert.equal(res.status,acesso === "falha" ? 500 : acesso);
      assert.equal(res.headers.get("cache-control"),"private, no-store");
    }
    acesso=200;
    if(method==="POST") for(const origem of ["https://outro.test",""]) assert.equal((await call(origem)).status,403);
    assert.equal(consultas,0);
    const ok = await call();
    assert.equal(ok.status,200);
    assert.equal(ok.headers.get("cache-control"),"private, no-store");
    assert.equal(consultas,1);
    assert.equal(envios,0);
  });
}
