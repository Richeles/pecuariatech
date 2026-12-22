import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const src = stripTypeScriptTypes(readFileSync(new URL('../app/api/financeiro/route.ts',import.meta.url),'utf8')).replace(/^\uFEFF/,'').replace(/^import .*;\s*$/gm,'').replace(/^export /gm,'');
let access, user, benefit, calls;
const stubs = { NextResponse: { json: (data,opts) => ({data,...opts}) },
  requireNonRtvOperationalAccess: async () => access,
  createSSRClient: async () => ({ auth:{ getUser:async()=>({data:{user},error:null}) } }),
  requireBenefitSSR: async name => { calls.push(['benefit',name]); return benefit; },
  createClient: () => ({from(table){calls.push(['from',table]);return {select(){return this},eq(key,value){calls.push(['eq',key,value]);return this},order(){return this},limit(){return Promise.resolve({data:[{periodo:'2026-12',receita_total:100,custo_total:80,resultado_operacional:20}]})}}}})
};
process.env.NEXT_PUBLIC_SUPABASE_URL='https://example.invalid';process.env.SUPABASE_SERVICE_ROLE_KEY='synthetic';
const {GET} = new Function(...Object.keys(stubs),src+'\nreturn {GET};')(...Object.values(stubs));
const req=()=>new Request('https://example.invalid/api/financeiro?visao=dre&user_id=cooperado-B');
access={allowed:false,reason:'rtv_operational_access_denied',status:403};user={id:'gestor-A'};benefit={allowed:true};calls=[];
assert.equal((await GET(req())).status,403); assert.equal(calls.length,0);
access={allowed:true};user=null;assert.equal((await GET(req())).status,401);assert.equal(calls.length,0);
user={id:'gestor-A'};benefit={allowed:false,reason:'benefit_denied',httpStatus:403};assert.equal((await GET(req())).status,403);assert.deepEqual(calls,[['benefit','financeiro_profissional']]);
calls=[];benefit={allowed:true};const r=await GET(req());assert.equal(r.data.data[0].mes_referencia,'2026-12-01');assert.deepEqual(calls,[['benefit','financeiro_profissional'],['from','financeiro_mensal_view'],['eq','user_id','gestor-A']]);
calls=[];await GET(new Request('https://example.invalid/api/financeiro'));assert.deepEqual(calls,[['benefit','financeiro'],['from','vw_financeiro_resumo'],['eq','user_id','gestor-A']]);
console.log('DRE: 5 testes de acesso e titular aprovados; consulta financeira anterior preservada.');
