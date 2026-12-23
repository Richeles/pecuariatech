import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { lerOfx, lerArquivo, cpfCnpj, lerNfeElemento, validarTexto } from "../app/lib/financeiro/conciliacao-local.ts";
const require=createRequire(import.meta.url);
function load(path,names,deps={}) {
  const js=stripTypeScriptTypes(readFileSync(new URL("../"+path,import.meta.url),"utf8"),{mode:"transform"}).replace(/^import .*;\s*$/gm,"").replace(/^export /gm,"");
  return new Function(...Object.keys(deps),js+"\nreturn {"+names.join(",")+"};")(...Object.values(deps));
}
const origem=load("app/api/financeiro/_lib/origem.ts",["origemFinanceira"]);
const doc=load("app/services/financeiro/documentos.ts",["identificarContaOfx"],{createHash,require,lerOfx,cpfCnpj,lerNfeElemento,validarTexto});
const sample='<OFX><STMTRS><CURDEF>BRL\n<BANKACCTFROM><BANKID>001\n<BRANCHID>0123\n<ACCTID>12345678\n<ACCTTYPE>CHECKING\n</BANKACCTFROM><BANKTRANLIST><STMTTRN><DTPOSTED>20261203\n<TRNAMT>-159.90\n<FITID>qa-1\n</STMTTRN></BANKTRANLIST></STMTRS></OFX>';
let n=0;const eq=(a,b)=>{assert.deepEqual(a,b);n++};
const identidade=doc.identificarContaOfx(sample);
eq(identidade.final,"5678");eq(identidade.banco,"001");
eq(doc.identificarContaOfx(sample.replace("qa-1","qa-2")).hash,identidade.hash);
assert.notEqual(doc.identificarContaOfx(sample.replace("12345678","12345679")).hash,identidade.hash);n++;
assert.notEqual(doc.identificarContaOfx(sample.replace("0123","0456")).hash,identidade.hash);n++;
assert.throws(()=>doc.identificarContaOfx(sample.replaceAll("STMTRS","CCSTMTRS")));n++;
assert.throws(()=>doc.identificarContaOfx(sample.replace("BRL","USD")));n++;
let op,gate,calls=[],error=false,status="criado";
const reset=()=>{op={allowed:true,userId:"tenant-A",actor:"non_rtv"};gate={allowed:true};calls=[];error=false;status="criado"};
const db={from(t){calls.push(["table",t]);return {select(p){calls.push(["select",p]);return this},eq(k,v){calls.push(["eq",k,v]);return this},order(){return this},limit(){return {data:[{apelido:"QA",banco:"001",final:"5678"}],error}}}},rpc(name,args){calls.push([name,args]);return {data:{status},error}}};
process.env.NEXT_PUBLIC_SUPABASE_URL="https://example.invalid";process.env.SUPABASE_SERVICE_ROLE_KEY="QA-only";
const api=load("app/api/financeiro/contas-bancarias/route.ts",["GET","POST"],{...doc,...origem,lerArquivo,createClient:()=>db,requireNonRtvOperationalAccess:async()=>op,requireBenefitSSR:async(b)=>{calls.push(["gate",b]);return gate}});
const req=(raw=sample,confirmar="sim",origin="https://example.invalid")=>{
  const f=new FormData();f.set("extrato",new File([raw],"qa.ofx"));f.set("apelido","QA");f.set("confirmar",confirmar);f.set("codificacao","auto");f.set("titular","tenant-B");const body=new Request("https://example.invalid/api",{method:"POST",body:f});return body.arrayBuffer().then(b=>new Request(body.url,{method:"POST",body:b,headers:{"content-type":body.headers.get("content-type"),"content-length":String(b.byteLength),origin}}));
};
for(const method of ["GET","POST"]){
  for(const denied of [{status:401},{status:403},{status:503}]){
    reset();op={allowed:false,...denied};const r=await api[method](method==="GET"?new Request("https://example.invalid/api"):await req());eq(r.status,denied.status);eq(calls,[]);
  }
  reset();gate={allowed:false,httpStatus:403};eq((await api[method](method==="GET"?new Request("https://example.invalid/api"):await req())).status,403);eq(calls,[["gate","financeiro_profissional"]]);
}
reset();eq((await api.POST(await req(sample,"sim","https://evil.invalid"))).status,403);eq(calls,[]);
reset();eq((await api.POST(await req(sample,"nao"))).status,400);eq(calls.length,1);
reset();eq((await api.POST(await req("not an ofx"))).status,422);eq(calls.length,1);
reset();eq((await api.POST(await req())).status,201);
eq(calls[1],["cadastrar_financeiro_conta_bancaria",{p_titular:"tenant-A",p_conta_hash:identidade.hash,p_apelido:"QA",p_banco:"001",p_final:"5678"}]);
reset();status="existente";eq((await api.POST(await req())).status,200);
reset();status="cheio";eq((await api.POST(await req())).status,409);
reset();error=true;eq((await api.POST(await req())).status,503);
reset();op={allowed:true,userId:"master",actor:"admin_master"};eq((await api.GET(new Request("https://example.invalid/api"))).status,200);eq(calls.find(x=>x[0]==="eq"),["eq","titular","master"]);
reset();op={allowed:true,userId:"cooperado",actor:"non_rtv"};eq((await api.GET(new Request("https://example.invalid/api"))).status,200);eq(calls.find(x=>x[0]==="eq"),["eq","titular","cooperado"]);
console.log(n+" verificações da API bancária e identidade OFX (isoladas, sem produção).");
