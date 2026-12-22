import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const src = stripTypeScriptTypes(readFileSync(new URL('../app/api/financeiro/route.ts',import.meta.url),'utf8')).replace(/^\uFEFF/,'').replace(/^import .*;\s*$/gm,'').replace(/^export /gm,'');
let access, user, benefit, calls, retorno;
const stubs = { NextResponse: { json: (data,opts) => ({data,...opts}) },
  requireNonRtvOperationalAccess: async () => access,
  createSSRClient: async () => ({ auth:{ getUser:async()=>({data:{user},error:null}) } }),
  requireBenefitSSR: async name => { calls.push(['benefit',name]); return benefit; },
  createClient: () => ({from(table){calls.push(['from',table]);return {select(){return this},eq(key,value){calls.push(['eq',key,value]);return this},order(){return this},gte(k,v){calls.push(["gte",k,v]);return this},lte(k,v){calls.push(["lte",k,v]);return this},in(k,v){calls.push(["in",k,v]);return this},limit(n){if(retorno){calls.push(["limit",n]);return Promise.resolve(retorno)}return Promise.resolve({data:[{periodo:'2026-12',receita_total:100,custo_total:80,resultado_operacional:20}]})}}}})
};
process.env.NEXT_PUBLIC_SUPABASE_URL='https://example.invalid';process.env.SUPABASE_SERVICE_ROLE_KEY='synthetic';
const {GET, POST} = new Function(...Object.keys(stubs),src+'\nreturn {GET, POST};')(...Object.values(stubs));
const req=()=>new Request('https://example.invalid/api/financeiro?visao=dre&user_id=cooperado-B');
access={allowed:false,reason:'rtv_operational_access_denied',status:403};user={id:'gestor-A'};benefit={allowed:true};calls=[];
assert.equal((await GET(req())).status,403); assert.equal(calls.length,0);
access={allowed:true};user=null;assert.equal((await GET(req())).status,401);assert.equal(calls.length,0);
user={id:'gestor-A'};benefit={allowed:false,reason:'benefit_denied',httpStatus:403};assert.equal((await GET(req())).status,403);assert.deepEqual(calls,[['benefit','financeiro_profissional']]);
calls=[];benefit={allowed:true};const r=await GET(req());assert.equal(r.data.data[0].mes_referencia,'2026-12-01');assert.deepEqual(calls,[['benefit','financeiro_profissional'],['from','financeiro_mensal_view'],['eq','user_id','gestor-A']]);
calls=[];await GET(new Request('https://example.invalid/api/financeiro'));assert.deepEqual(calls,[['benefit','financeiro'],['from','vw_financeiro_resumo'],['eq','user_id','gestor-A']]);
console.log('DRE: 5 testes de acesso e titular aprovados; consulta financeira anterior preservada.');

const par={nota:'2026-12-10',extrato:'2026-12-12',centavos:10000,natureza:'despesa'};
const conferir=(pares=[par], extra={})=>POST(new Request('https://example.invalid/api/financeiro?visao=conciliacao&user_id=cooperado-B',{method:'POST',body:JSON.stringify({pares,...extra})}));
calls=[];access={allowed:false,status:403,reason:'rtv_operational_access_denied'};
assert.equal((await conferir()).status,403);assert.equal(calls.length,0);
access={allowed:true};user=null;assert.equal((await conferir()).status,401);
user={id:'gestor-A'};benefit={allowed:false,reason:'benefit_denied',httpStatus:403};
assert.equal((await conferir()).status,403);assert.deepEqual(calls,[['benefit','financeiro_profissional']]);
benefit={allowed:true};
for(const pares of [[],Array(26).fill(par),[{...par,centavos:1.2}],[{...par,nota:'2026-02-30'}],[{...par,extrato:'2026-09-10'}],[{...par,natureza:'outro'}]]) {
  calls=[];assert.equal((await conferir(pares)).status,400);assert.deepEqual(calls,[['benefit','financeiro_profissional']]);
}
assert.equal((await conferir([par],{extra:'x'.repeat(8192)})).status,413);
calls=[];
retorno={data:[{data:'2026-12-11',tipo:'despesa',valor:100},{data:'2026-12-12',tipo:'receita',valor:100},{data:'2026-11-10',tipo:'despesa',valor:100},{data:'2026-12-12',tipo:'despesa',valor:99}]};
const resultado=await conferir([par],{user_id:'cooperado-B'});
assert.deepEqual(resultado.data,{ok:true,data:{possiveis:[1],contabilizado:false}});
assert.deepEqual(calls,[['benefit','financeiro_profissional'],['from','financeiro_movimentos_unificados_view'],['eq','user_id','gestor-A'],['gte','data','2026-12-03'],['lte','data','2026-12-19'],['in','valor',[100]],['limit',201]]);
assert.equal(resultado.headers['Cache-Control'],'private, no-store');
retorno={data:Array(201).fill(retorno.data[0])};assert.equal((await conferir()).status,503);
retorno={error:{message:'consulta falhou'}};assert.equal((await conferir()).status,503);
console.log('Pré-conciliação: 13 verificações de autorização, escopo, limites e duplicidades em leitura aprovadas.');
