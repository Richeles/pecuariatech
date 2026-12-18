const test = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
const { readFileSync } = require("node:fs");
const { randomBytes, createHmac } = require("node:crypto");

test("Aulas por perfil e publicação restrita ao Master", async () => {
  const secret = randomBytes(32).toString("hex");
  const codigo = ts.transpileModule(readFileSync("app/dashboard/educadora/acoes.ts","utf8"), {
    compilerOptions: { module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022 }
  }).outputText;
  let novaCentral=false, master=false, rtv=false, perfil={}, chamadas=0;
  const deps = {
    "node:crypto":require("node:crypto"),
    "next/headers":{cookies:async()=>"sessao=teste"},
    "@/app/services/admin/requireAdminMaster":{requireAdminMaster:async()=>({authorized:master})},
    "@/app/api/rtv/_lib/context":{getRtvContext:async()=>({ok:rtv})},
  };
  const mock = async(url,opts)=>{
    if (new URL(url).hostname==="www.pecuariatech.com") return Response.json(perfil);
    chamadas++;
    assert.equal(opts.headers.cookie,undefined);
    assert.equal(JSON.parse(opts.body).segredo,secret);
    return Response.json({escopo:novaCentral?"institucional":undefined, publica:JSON.parse(opts.body).publica});
  };
  const actions={};
  new Function("exports","require","process","fetch",codigo)(actions,k=>deps[k],{env:{NURA_CAMPAIGN_SECRET:secret}},mock);
  const {abrirEducadora:abrir,campanha,biblioteca,vitrine}=actions;
  for (const tipo of ["master","rtv","cooperativa","plano","qualquer"]) assert.equal(await abrir(tipo),null);
  assert.equal(await campanha("publicar"),null);
  assert.equal(chamadas,0);
  for (const [i,plano] of ["basico","profissional","ultra","empresarial","premium_dominus"].entries()){
    perfil={ativo:true,plano};
    const [scope,exp,sig]=new URL(await abrir("plano")).hash.slice(1).split(".");
    assert.equal(scope,String(i+2));
    assert.equal(sig,createHmac("sha256",secret).update(scope+"."+exp).digest("hex"));
  }
  for(const [plano,n] of Object.entries({basico:7,profissional:8,ultra:14,empresarial:15,premium_dominus:19})){
    perfil={ativo:true,plano,origem:"assinatura"};
    const ids=(await biblioteca("plano")).map(a=>a.id);
    assert.equal(ids.length,n);
    const oferta=await vitrine("plano");
    assert.equal(oferta.length,19);
    assert.ok(oferta.every(a=>a.minimo<=6&&!a.passos));
    assert.equal(ids.includes(13),plano==="premium_dominus");
    for(const n of [22,23])assert.equal(ids.includes(n),plano==="premium_dominus");
    assert.equal(ids.includes(20),plano==="premium_dominus");
    assert.equal(ids.includes(8),["ultra","empresarial","premium_dominus"].includes(plano));
    assert.ok(ids.includes(17)&&ids.includes(18)&&!ids.includes(19));
    assert.deepEqual(await biblioteca("plano",9),[]);
  }
  perfil={plano:"basico",ativo:true,origem:"trial"};
  assert.deepEqual(await biblioteca("plano"),[]);
  assert.equal(await abrir("plano"),null);
  perfil={plano:"premium_dominus",ativo:false,gestor_cooperativa:true};
  assert.equal(await abrir("plano"),null);
  assert.match(await abrir("cooperativa"),/#7\./);
  assert.deepEqual((await biblioteca("cooperativa")).map(a=>a.id),[1,2,3,4,5,6,7,8,9,10,11,12,13,14,17,18,20,21,22,23]);
  rtv=true;
  assert.deepEqual((await biblioteca("rtv")).map(a=>a.id),[1,2,3,4,5,6,7,8,9,10,11,12,13,15,17,18,20,21,22,23]);
  assert.match(await abrir("rtv"),/#8\./);
  master=true;
  assert.match(await abrir("master"),/#master\./);
  assert.deepEqual((await biblioteca("master")).map(a=>a.id),[16,19]);
  assert.equal((await biblioteca("master",6)).length,19);
  assert.deepEqual(await biblioteca("master",10),[]);
  assert.equal(await campanha("publicar"),null);
  novaCentral=true;
  assert.equal(await campanha("publicar"),true);
  assert.equal(await campanha("privar"),false);
});

test("prévia restrita ao painel administrativo",()=>{
  const sidebar=readFileSync("app/dashboard/components/Sidebar.tsx","utf8");
  assert.doesNotMatch(sidebar,/perfil="master"|Prévia geral/);
  assert.match(sidebar,/!isAdmin && !isRtv && !loading && temAula/);
  assert.match(readFileSync("app/dashboard/admin/page.tsx","utf8"),/<PainelCampanha/);
});
