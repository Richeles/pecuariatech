// Testes isolados da rota real, sem rede, dados pessoais reais ou credenciais de produção.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire, stripTypeScriptTypes } from "node:module";
const require = createRequire(import.meta.url);
const gate = require("../app/services/financeiro/titularidade.ts");
const { formas, hashDocumento, validarPar, identificarContaOfx } = require("../app/services/financeiro/documentos.ts");
const { lerArquivo } = require("../app/lib/financeiro/conciliacao-local.ts");
const { origemFinanceira } = require("../app/api/financeiro/_lib/origem.ts");
const { CAMPO_TITULARIDADE:campo, segredoTitularidade, identidadeTitularidade, autorizacoesTitularidade, titularidadeAutorizada } = gate;
const A="10000000-0000-4000-8000-000000000001", B="10000000-0000-4000-8000-000000000002";
const cpf="12345678901", chave="1".repeat(44), segredo="a".repeat(64), outro="b".repeat(64);
const nfe='<nfeProc><NFe><infNFe Id="NFe'+chave+'"><ide><tpAmb>1</tpAmb><finNFe>1</finNFe><tpNF>1</tpNF><dhEmi>2026-12-01T10:00:00-03:00</dhEmi><nNF>1</nNF></ide><emit><CNPJ>12345678000199</CNPJ><xNome>Fornecedor de teste isolado</xNome></emit><dest><CPF>'+cpf+'</CPF></dest><total><ICMSTot><vNF>159.90</vNF></ICMSTot></total></infNFe></NFe><protNFe><infProt><tpAmb>1</tpAmb><chNFe>'+chave+'</chNFe><cStat>100</cStat></infProt></protNFe></nfeProc>';
const ofx='<OFX><STMTRS><CURDEF>BRL\n<BANKID>999\n<ACCTID>12345678\n<STMTTRN><DTPOSTED>20261203\n<TRNAMT>-159.90\n<FITID>qa-1\n</STMTTRN></STMTRS></OFX>';
const conta=identificarContaOfx(ofx).hash, permissao=identidadeTitularidade(segredo,A,cpf,conta);
let n=0; const eq=(a,b)=>{assert.deepEqual(a,b);n++};
eq(segredoTitularidade("fraco"),null);
eq(segredoTitularidade(segredo),segredo);
eq(identidadeTitularidade(segredo,A,"123.456.789-01",conta),permissao);
eq(titularidadeAutorizada([permissao],segredo,A,cpf,conta),true);
for(const [k,u,d,c] of [[outro,A,cpf,conta],[segredo,B,cpf,conta],[segredo,A,"12345678902",conta],[segredo,A,cpf,"f".repeat(64)],[segredo,A,"abc12345678901",conta]]) eq(titularidadeAutorizada([permissao],k,u,d,c),false);
eq(autorizacoesTitularidade({[campo]:[permissao,permissao]}),[permissao]);
eq(autorizacoesTitularidade({[campo]:[permissao,"inválido"]}),[]);
eq(autorizacoesTitularidade({[campo]:Array(51).fill(permissao)}),[]);
eq(autorizacoesTitularidade({[campo]:permissao}),[]);
let calls,op,plano,user,authError,registrada,resultado,config;
const reset=()=>{calls=[];op={allowed:true,userId:A,actor:"non_rtv"};plano={allowed:true};user={id:A,app_metadata:{[campo]:[permissao]},user_metadata:{}};authError=false;registrada=true;resultado="criado";config={};process.env.FINANCEIRO_TITULAR_HMAC_KEY=segredo};
process.env.NEXT_PUBLIC_SUPABASE_URL="https://example.invalid";process.env.SUPABASE_SERVICE_ROLE_KEY="local-test-only";
const db={auth:{admin:{async getUserById(id){calls.push(["auth",id]);return {data:{user},error:authError}}}},
  from(t){calls.push(["table",t]);return {select(){return this},eq(k,v){calls.push(["eq",k,v]);return this},
    limit(){return {error:null}},maybeSingle(){return {data:registrada?{conta_hash:conta}:null,error:null}}}},
  async rpc(name,p){calls.push([name,p]);return {data:{status:resultado},error:null}}};
class ArquivoPendente extends Error{}; class LimiteArquivo extends Error{};
const deps={...gate,formas,hashDocumento,validarPar,lerArquivo,origemFinanceira,ArquivoPendente,LimiteArquivo,NextResponse:Response,
 createClient:()=>db,requireNonRtvOperationalAccess:async()=>op,requireBenefitSSR:async()=>plano,
 configuracaoPermanente:()=>config,verificarPoliticaB2:async()=>calls.push(["politicaB2"]),
 criarArquivoPermanente:()=>({}),arquivarPermanente:async(_d,_b,u,t,bytes)=>{calls.push(["arquivo",u,t]);return hashDocumento(bytes)}};
const js=stripTypeScriptTypes(readFileSync(new URL("../app/api/financeiro/conciliacao/route.ts",import.meta.url),"utf8"),{mode:"transform"}).replace(/^import .*;\s*$/gm,"").replace(/^export /gm,"");
const api=new Function(...Object.keys(deps),js+"\nreturn {GET,POST};")(...Object.values(deps));
const req=async (xml=nfe,extrato=ofx,doc=cpf)=>{
 const f=new FormData();f.set("nfe",new File([xml],"qa.xml"));f.set("ofx",new File([extrato],"qa.ofx"));f.set("notaId",chave);
 f.set("extratoId",identificarContaOfx(extrato).linhas[0].id);f.set("titularDoc",doc);f.set("categoria","Teste");
 f.set("descricao","Regressão isolada");f.set("pagamento","PIX");f.set("codNfe","auto");f.set("codOfx","auto");f.set("confirmar","sim");
 const r=new Request("https://example.invalid/api",{method:"POST",body:f}), b=await r.arrayBuffer();
 return new Request(r.url,{method:"POST",body:b,headers:{"content-type":r.headers.get("content-type"),"content-length":String(b.byteLength),origin:"https://example.invalid"}});
};
const get=()=>new Request("https://example.invalid/api");
const semGravar=()=>eq(calls.some(([x])=>["politicaB2","arquivo","confirmar_conciliacao_conta"].includes(x)),false);
for(const method of ["GET","POST"]){
 const request=()=>method==="GET"?get():req();
 reset();op={allowed:false,status:401};eq((await api[method](await request())).status,401);eq(calls,[]);
 reset();op={allowed:false,status:403};eq((await api[method](await request())).status,403);eq(calls,[]);
 reset();plano={allowed:false,httpStatus:403};eq((await api[method](await request())).status,403);eq(calls,[]);
 reset();delete process.env.FINANCEIRO_TITULAR_HMAC_KEY;eq((await api[method](await request())).status,503);eq(calls,[]);
 reset();authError=true;eq((await api[method](await request())).status,503);semGravar();
 reset();user={id:A,app_metadata:{},user_metadata:{[campo]:[permissao]}};eq((await api[method](await request())).status,403);semGravar();
 reset();user={id:B,app_metadata:{[campo]:[permissao]}};eq((await api[method](await request())).status,503);semGravar();
 reset();op.actor="admin_master";user.app_metadata={};eq((await api[method](await request())).status,403);semGravar();
}
reset();eq((await api.GET(get())).status,200);semGravar();
reset();eq((await api.POST(await req(nfe,ofx.replace("12345678","87654321")))).status,403);semGravar();
reset();eq((await api.POST(await req(nfe.replace(cpf,"12345678902"),ofx,"12345678902"))).status,403);semGravar();
reset();op.userId=B;user.id=B;eq((await api.POST(await req())).status,403);semGravar();
reset();registrada=false;eq((await api.POST(await req())).status,409);semGravar();
reset();user.app_metadata={[campo]:["f".repeat(64)]};eq((await api.POST(await req())).status,403);semGravar();
reset();eq((await api.POST(await req())).status,201);
eq(calls.filter(x=>x[0]==="arquivo").map(x=>x.slice(1)),[[A,"nfe"],[A,"ofx"]]);
eq(calls.find(x=>x[0]==="confirmar_conciliacao_conta")[1].p_titular,A);
eq(calls.find(x=>x[0]==="confirmar_conciliacao_conta")[1].p_conta_hash,conta);
reset();resultado="existente";eq((await api.POST(await req())).status,200);
console.log(n+" verificações de titularidade e contabilização aprovadas; sem rede ou produção.");
