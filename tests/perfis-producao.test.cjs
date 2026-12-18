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

function banco(tabelas, consultadas = []) {
  return {
    from(nome) {
      consultadas.push(nome);
      if (!(nome in tabelas)) throw Error("consulta inesperada "+nome);
      let rows = tabelas[nome];
      const out = () => rows == null ? {error:{code:"TEST"}} : {data:rows};
      return {
        select(){return this},order(){return this},
        limit(n){rows=rows?.slice(0,n);return this},
        eq(k,v){rows=rows?.filter(r=>r[k]===v);return this},
        in(k,vs){rows=rows?.filter(r=>vs.includes(r[k]));return this},
        lte(k,v){rows=rows?.filter(r=>r[k]<=v);return this},
        gt(k,v){rows=rows?.filter(r=>r[k]>v);return this},
        gte(k,v){rows=rows?.filter(r=>r[k]>=v);return this},
        range(a,b){rows=rows?.slice(a,b+1);return out()},
        maybeSingle(){return {data:rows?.[0]??null}},
        then(ok){ok(out())}
      };
    }
  };
}
const env = {NEXT_PUBLIC_SUPABASE_URL:"https://db.invalid",SUPABASE_URL:"https://db.invalid",SUPABASE_SERVICE_ROLE_KEY:"teste"};
const planos=["basico","profissional","ultra","empresarial","premium_dominus"];
function sessao(id,{master=false,rtv=false}={}) {
  const auth = banco({
    admin_users:master?[{user_id:id,role:"master",ativo:true}]:[],
    rtv_colaboradores:rtv?[{id:"RTV",user_id:id,ativo:true}]:[]
  });
  auth.auth={getUser:async()=>({data:{user:id?{id}:null}})};
  const deps={
    "@/app/lib/supabase-server":{createSupabaseServer: async()=>auth},
    "@/app/lib/supabase/server":{createSSRClient:async()=>auth},
    "@/app/lib/rtv-membership":carregar("app/lib/rtv-membership.ts"),
  };
  deps["@/app/services/admin/requireAdminMaster"]=carregar("app/services/admin/requireAdminMaster.ts",deps);
  return deps;
}

for(const [i,plano] of [...planos,"trial","master","rtv","cooperado","gestor","sem sessão"].entries()) {
  test("Perfil isolado · "+plano,async()=>{
    const id=plano==="sem sessão"?null:"titular";
    const deps=sessao(id,{master:plano==="master",rtv:plano==="rtv"});
    const vigencia={user_id:id,data_inicio:"2020-01-01",data_fim:"2099-01-01",valor_pago:90,status:"ativo"};
    const cliente=banco({
      planos:planos.map((codigo,n)=>({codigo,nivel_ordem:n+1,ativo:true})),
      assinaturas:[{...vigencia,user_id:"terceiro",plano:planos[4]},
        ...(i<5||plano==="gestor"?[{...vigencia,plano:i<5?plano:"basico"}]:[])],
      assinaturas_trial:plano==="trial"?[{user_id:id,status:"ativo",started_at:"2020-01-01",expires_at:"2099-01-01"}]:[],
      promocoes_concessoes:[],
      cooperativa_pacotes:[{operador_id:"terceiro"},...(plano==="gestor"?[{operador_id:id}]:[])]
    });
    cliente.rpc=async(k,p)=>({data:plano==="cooperado"&&p.p_usuario===id?"2099-01-01":null});
    const route=carregar("app/api/assinaturas/status/route.ts",{...deps,"@supabase/supabase-js":{createClient:()=>cliente}},env);
    const op=await carregar("app/api/_lib/requireNonRtvOperationalAccess.ts",deps).requireNonRtvOperationalAccess();
    const res=await route.GET(new Request("https://example.test/api/assinaturas/status?incluir_cooperativa=1"));
    const d=await res.json();
    if(!id||plano==="rtv"){
      assert.equal(op.allowed,false);
      assert.equal(op.status,id?403:401);
      assert.equal(d.ativo,false);
      return;
    }
    assert.equal(op.allowed,true);
    assert.equal(d.ativo,true);
    if(plano==="master")return assert.equal(d.nivel,999);
    assert.equal(d.gestor_cooperativa,plano==="gestor");
    if(plano==="cooperado")assert.equal(d.origem,"patrocinio_cooperativa");
    if(plano==="trial")assert.equal(d.origem,"trial");
    const nivel=i<5?i+1:plano==="cooperado"?5:1;
    assert.equal(d.nivel,nivel);
    assert.equal(d.beneficios.cfo,nivel>=3);
    assert.equal(d.beneficios.engorda_base,nivel>=2);
    assert.equal(d.beneficios.multiusuario,nivel>=4);
  });
}

test("RTV · filtra por vendedor, indicação, assinatura e titular e não exibe chaves de pagamento",async()=>{
  const consultadas=[];
  const comissao = {id:"c",rtv_id:"v",produtor_user_id:"a",assinatura_id:"s",valor_comissao:"19.00",percentual:10,
    ocorrido_em:"2026-02-01T13:00:00Z",limite_comissao_em:"2027-02-01T13:00:00Z",situacao_repasse:"liberada",payment_id:"oculto"};
  const tabelas={
    rtv_colaboradores:[{id:"v",codigo_indicacao:"abc"}],
    rtv_indicacoes:["a","b"].map(produtor_user_id=>({produtor_user_id,rtv_id:"v",codigo_indicacao:"abc",vinculo_status:"vinculado",origem:"rtv_link"})),
    rtv_atividades:[],rtv_carteira:[],
    rtv_atribuicoes_vendas:[{rtv_id:"v",produtor_user_id:"a",assinatura_id:"s"},{rtv_id:"v",produtor_user_id:"b",assinatura_id:"errada"},
      {rtv_id:"outro",produtor_user_id:"a",assinatura_id:"outra"},{rtv_id:"v",produtor_user_id:"sem-indicacao",assinatura_id:"x"}],
    rtv_comissoes:[comissao,{...comissao,rtv_id:"outro"},{...comissao,produtor_user_id:"b"}],
    rtv_comissoes_ajustes:[{comissao_id:"c",rtv_id:"v",valor_ajuste:-2.55},{comissao_id:"c",rtv_id:"outro",valor_ajuste:-8}]
  };
  const ctx={supabase:banco(tabelas,consultadas),rtv:{id:"v"}};
  const service=banco({assinaturas:[{id:"s",user_id:"a",plano:"basico",status:"ativo",data_fim:"2026-03-01",valor_pago:"oculto"},
    {id:"errada",user_id:"terceiro",plano:"ultra",data_fim:"oculto"}]},consultadas);
  service.auth={admin:{listUsers:async()=>({data:{users:[]}})}};
  const route=carregar("app/api/rtv/dashboard/route.ts",{
    "@/app/api/rtv/_lib/context":{getRtvContext:async()=>({ok:true,context:ctx})},
    "@/app/api/rtv/_lib/indicacoes":carregar("app/api/rtv/_lib/indicacoes.ts"),
    "@/app/api/rtv/_lib/extrato":carregar("app/api/rtv/_lib/extrato.ts"),
    "@supabase/supabase-js":{createClient:()=>service}
  },env);
  const res=await route.GET();
  assert.equal(res.status,200);
  const json=await res.json();
  assert.equal(json.vendas.length,2);
  assert.equal(json.vendas[1].extrato,null);
  assert.doesNotMatch(JSON.stringify(json),/oculto|sem-indicacao|outra|payment_id|valor_pago/);
  const e=json.vendas[0].extrato;
  assert.equal(e.registros.length,1);
  assert.equal(e.registros[0].liquida,1645);
  assert.equal(e.vencimento,"2026-03-01");
  const {renderToStaticMarkup}=require("react-dom/server");
  const view=carregar("app/dashboard/rtv/ExtratoVenda.tsx").default;
  const html=renderToStaticMarkup(view({es:false,email:"",extrato:e,atribuicao:comissao.ocorrido_em}));
  for(const item of ["01/03/2026","10%","16,45","Liberada","01/02/2027"])assert.ok(html.includes(item),item);
  tabelas.rtv_comissoes_ajustes=null;
  const falha=await(await route.GET()).json();
  assert.equal(falha.vendas[0].extrato,null);
  assert.equal(falha.vendas.length,2);
});

test("Cooperativa · adesão, ocupação, gratuidade, valores exatos e pacote ilimitado",()=>{
  const {usoConvenio:uso}=carregar("app/lib/cooperativas/uso.ts");
  const p={vagas:"50",total_centavos:"10001",meio_pagamento:"banco"};
  assert.deepEqual(uso(p,8,2),{adesao:25,ocupacao:4,custoPorAtivacao:"5001"});
  assert.deepEqual(uso(p,0,0),{adesao:null,ocupacao:0,custoPorAtivacao:null});
  assert.equal(uso({...p,vagas:null},3,1).ocupacao,null);
  assert.equal(uso({...p,meio_pagamento:"gratuidade"},3,2).custoPorAtivacao,"0");
  assert.equal(uso({...p,total_centavos:"90071992547409931"},3,2).custoPorAtivacao,"45035996273704966");
  assert.equal(uso(p,1,2),null);
});
