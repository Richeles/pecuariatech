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
    react:{cache:fn=>fn},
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
  for(const [plano,n] of Object.entries({basico:7,profissional:9,ultra:15,empresarial:16,premium_dominus:20})){
    perfil={ativo:true,plano,origem:"assinatura"};
    const ids=(await biblioteca("plano")).map(a=>a.id);
    assert.equal(ids.length,n);
    const oferta=await vitrine("plano");
    assert.equal(oferta.length,20);
    assert.ok(oferta.every(a=>a.minimo<=6&&!a.passos));
    assert.equal(ids.includes(24),plano!=="basico");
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
  assert.deepEqual((await biblioteca("cooperativa")).map(a=>a.id),[1,2,3,4,5,6,7,8,9,10,11,12,13,14,17,18,20,21,22,23,24]);
  rtv=true;
  assert.deepEqual((await biblioteca("rtv")).map(a=>a.id),[1,2,3,4,5,6,7,8,9,10,11,12,13,15,17,18,20,21,22,23,24]);
  assert.match(await abrir("rtv"),/#8\./);
  master=true;
  assert.match(await abrir("master"),/#master\./);
  assert.deepEqual((await biblioteca("master")).map(a=>a.id),[16,19]);
  assert.equal((await biblioteca("master",0)).length,24);
  assert.deepEqual(await biblioteca("plano",0),[]);
  assert.equal((await biblioteca("master",6)).length,20);
  assert.deepEqual(await biblioteca("master",10),[]);
  assert.equal(await campanha("publicar"),null);
  novaCentral=true;
  assert.equal(await campanha("publicar"),true);
  assert.equal(await campanha("privar"),false);
});

test("Acesso único e página independente",()=>{
  const sidebar=readFileSync("app/dashboard/components/Sidebar.tsx","utf8");
  assert.doesNotMatch(sidebar,/perfil="master"|admin#educadora|<Aula /);
  assert.match(sidebar,/NEXT_PUBLIC_NURA_EDUCADORA === "1" && !isAdmin/);
  assert.match(sidebar,/temAula && plano !== "starter"/);
  const admin=readFileSync("app/dashboard/admin/page.tsx","utf8");
  assert.ok(admin.includes("NURA Audiovisual")&&admin.indexOf("NURA Audiovisual")<admin.indexOf("NURA Executiva"));
  assert.doesNotMatch(admin,/<PainelCampanha/);
  assert.match(admin,/target:"_blank", rel:"noopener noreferrer"/);
  const coop=readFileSync("app/components/cooperativas/PainelConvenio.tsx","utf8");
  for(const entrada of [sidebar,coop]){
    assert.match(entrada,/<Link[^>]*target="_blank" rel="noopener noreferrer"[^>]*nura-audiovisual|<Link[^>]*nura-audiovisual[^>]*target="_blank" rel="noopener noreferrer"/);
  }
  const page=readFileSync("app/[lang]/nura-audiovisual/page.tsx","utf8");
  assert.match(page,/perfil === "master" && <PainelCampanha/);
  assert.doesNotMatch(page,/Sidebar/);
});

test("Catálogo completo e nove funções preventivas",()=>{
  const src=readFileSync("app/dashboard/educadora/guia.ts","utf8");
  const out={};
  new Function("exports",ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(out);
  assert.deepEqual(out.modulos.flatMap(m=>m.aulas).sort((a,b)=>a-b),Array.from({length:24},(_,i)=>i+1));
  for(const modulo of out.modulos) for(const id of modulo.relacionadas??[]){
    const destino=out.modulos.find(m=>m.aulas.includes(id));
    assert.ok(destino&&destino!==modulo&&id!==16&&id!==19);
  }
  const prev=out.modulos.find(m=>m.aulas.includes(17));
  const nav=readFileSync("app/dashboard/rebanho/components/NuraRebanhoNavigation.tsx","utf8");
  assert.deepEqual(prev.guia.map(g=>g[0]),Array.from(nav.matchAll(/label: "([^"]+)"/g),m=>m[1]));
  for(const item of out.modulos) if(item.rota) assert.ok(require("node:fs").existsSync("app/[lang]/"+item.rota+"/page.tsx"),item.rota);
});
