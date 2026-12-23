// Testes locais da implementação real; nenhum documento fictício é enviado a serviços.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const {validarPar,lerNfeServidor,hashDocumento}=require('../../app/services/financeiro/documentos.ts');
const {lerOfx}=require('../../app/lib/financeiro/conciliacao-local.ts');
const {arquivarPermanente,chavePermanente,politicaCompativel,ArquivoPendente,LimiteArquivo}=require('../../app/services/financeiro/permanente.ts');
const A='10000000-0000-4000-8000-000000000001', B='10000000-0000-4000-8000-000000000002';
const cpf='12345678901', k='1'.repeat(44);
const nfe='<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe><infNFe Id="NFe'+k+'"><ide><tpAmb>1</tpAmb><finNFe>1</finNFe><tpNF>1</tpNF><dhEmi>2026-12-01T10:00:00-03:00</dhEmi><nNF>1</nNF></ide><emit><CNPJ>12345678000199</CNPJ><xNome>Fornecedor</xNome></emit><dest><CPF>'+cpf+'</CPF></dest><total><ICMSTot><vNF>159.90</vNF></ICMSTot></total></infNFe></NFe><protNFe><infProt><tpAmb>1</tpAmb><chNFe>'+k+'</chNFe><cStat>100</cStat></infProt></protNFe></nfeProc>';
const ofx='<OFX><STMTRS><CURDEF>BRL\n<BANKID>999\n<ACCTID>123\n<STMTTRN><DTPOSTED>20261203\n<TRNAMT>-159.90\n<FITID>teste\n</STMTTRN></STMTRS></OFX>';
const id=lerOfx(ofx)[0].id;
let count=0;
const ok=(a,b)=>{assert.deepEqual(a,b);count++};
const rejeita=fn=>{assert.throws(fn);count++};
const falha=async(fn,err)=>{await assert.rejects(fn,err);count++};
ok(validarPar(nfe,ofx,cpf,k,id).nota.centavos,15990);
// O ambiente declarado precisa ser produção na nota e no protocolo.
// A fixture é exclusivamente local; não prova assinatura nem autorização SEFAZ.
for (const invalido of [
  nfe.replace('<ide><tpAmb>1', '<ide><tpAmb>2'),
  nfe.replace('<infProt><tpAmb>1', '<infProt><tpAmb>2'),
  nfe.replace('<ide><tpAmb>1</tpAmb>', '<ide>'),
  nfe.replace('<infProt><tpAmb>1</tpAmb>', '<infProt>'),
  nfe.replace('<ide><tpAmb>1</tpAmb>', '<ide><tpAmb>1</tpAmb><tpAmb>2</tpAmb>'),
  nfe.replace('<infProt><tpAmb>1</tpAmb>', '<infProt><tpAmb>1</tpAmb><tpAmb>2</tpAmb>'),
  nfe.replace('<ide><tpAmb>1</tpAmb>', '<ide><tpAmb><x/>1</tpAmb>'),
  nfe.replace('<cStat>100</cStat>', '<cStat>100</cStat><cStat>101</cStat>'),
  nfe.replace('</chNFe>', '</chNFe><chNFe>outra</chNFe>'),
]) rejeita(()=>validarPar(invalido,ofx,cpf,k,id));
ok(validarPar(nfe.replace('<cStat>100','<cStat>150'),ofx,cpf,k,id).nota.id,k);

for(const [n,o,c,nt,ex] of [[nfe,ofx,'99999999999',k,id],[nfe,ofx,cpf,'2'.repeat(44),id],[nfe,ofx,cpf,k,'outro'],[nfe,ofx.replace('-159.90','-159.91'),cpf,k,id],[nfe,ofx.replace('-159.90','159.90'),cpf,k,id],[nfe,ofx.replace('20261203','20261230'),cpf,k,id],[nfe.replace('<cStat>100','<cStat>101'),ofx,cpf,k,id],[nfe,ofx.replaceAll('STMTRS','CCSTMTRS'),cpf,k,id]]) rejeita(()=>validarPar(n,o,c,nt,ex));
rejeita(()=>lerNfeServidor('<!DOCTYPE a [<!ENTITY x "a">]>'+nfe,cpf));
rejeita(()=>lerNfeServidor(nfe.replace('</NFe>',''),cpf));
rejeita(()=>lerNfeServidor(nfe.replace('<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe">','').replace(/<protNFe>[\s\S]*$/,''),cpf));
const policy={bucketType:'allPrivate',defaultServerSideEncryption:{isClientAuthorizedToRead:true,value:{mode:'SSE-B2'}},lifecycleRules:[{fileNamePrefix:'validacao-producao/',daysFromUploadingToHiding:1}]};
ok(politicaCompativel(policy),true);
for(const bad of [{bucketType:'allPublic'},{lifecycleRules:null},{lifecycleRules:[{fileNamePrefix:'',daysFromHidingToDeleting:1}]},{lifecycleRules:[{fileNamePrefix:'financeiro-permanente/'+A,daysFromUploadingToHiding:1}]},{defaultServerSideEncryption:{isClientAuthorizedToRead:false}}])ok(politicaCompativel({...policy,...bad}),false);
const bytes=Buffer.from(nfe), hash=hashDocumento(bytes);
ok(chavePermanente(A,hash),'financeiro-permanente/'+A+'/'+hash);
assert.notEqual(chavePermanente(A,hash),chavePermanente(B,hash));count++;
rejeita(()=>chavePermanente('../',hash));
let fase,versao,uploads=0,reads=0;
const db={rpc:async(name,p)=>{
  if(name==='reservar_financeiro_permanente'){
    if(fase)return {data:{status:'existente',fase,versao}};
    fase='reservado';return {data:{status:'criado'}};
  }
  if(name==='confirmar_financeiro_permanente'){fase='armazenado';versao=p.p_versao;return {data:true}}
  throw Error('RPC inesperada');
}};
let failWrite=false,failVerify=false;
const b2={gravar:async()=>{uploads++;if(failWrite)throw Error('interrompido');return 'v1'},versao:async()=>versao??null,verificar:async()=>{reads++;if(failVerify)throw new ArquivoPendente('hash divergente')}};
ok(await arquivarPermanente(db,b2,A,'nfe',bytes),hash);ok(uploads,1);ok(fase,'armazenado');
ok(await arquivarPermanente(db,b2,A,'nfe',bytes),hash);ok(uploads,1);ok(reads,2);
fase=undefined;versao=undefined;failWrite=true;
await falha(()=>arquivarPermanente(db,b2,A,'nfe',bytes));ok(fase,'reservado');
await falha(()=>arquivarPermanente(db,b2,A,'nfe',bytes),ArquivoPendente);ok(uploads,2);
versao='recuperada';failWrite=false;failVerify=true;
await falha(()=>arquivarPermanente(db,b2,A,'nfe',bytes),ArquivoPendente);ok(fase,'reservado');
failVerify=false;ok(await arquivarPermanente(db,b2,A,'nfe',bytes),hash);ok(fase,'armazenado');ok(uploads,2);
await falha(()=>arquivarPermanente({rpc:async()=>({data:{status:'cheio'}})},b2,A,'nfe',bytes),LimiteArquivo);
console.log(count+' verificações de implementação permanente aprovadas; sem rede.');
