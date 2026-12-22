// Contrato de pré-publicação, exclusivamente QA. Não é um endpoint ativo.
// A reserva real precisa ser transacional com quota da conta B2 inteira.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { conferirEntrada } = require('../../app/services/importacao/armazenamento/leitura.ts');
const { criarArmazenamentoB2 } = require('../../app/services/importacao/armazenamento/b2.ts');
const prefixo='financeiro-permanente/';
const id='10000000-0000-4000-8000-000000000001';
const outro='10000000-0000-4000-8000-000000000002';
const conteudo=Buffer.from('<documento-sintetico/>');
const sha256=createHash('sha256').update(conteudo).digest('hex');

function validar({privado, regras, limite, usados, reservados, capacidadeConfirmada, chavePrefixo}, titular, arquivo) {
  if(privado!==true||capacidadeConfirmada!==true||!Array.isArray(regras))throw Error('Política da conta não confirmada');
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(titular))throw Error('Titular inválido');
  if(!/^[a-f0-9]{64}$/.test(arquivo.sha256)||!Number.isSafeInteger(arquivo.bytes)||arquivo.bytes<1||arquivo.bytes>2*1024*1024)throw Error('Arquivo inválido');
  const key=prefixo+titular+'/'+arquivo.sha256;
  if(chavePrefixo!==prefixo)throw Error('Credencial não restrita ao arquivo permanente');
  // Qualquer regra aplicável com prazo de esconder/excluir é incompatível.
  for(const r of regras) {
    if(typeof r.fileNamePrefix!=='string')throw Error('Regra desconhecida');
    if(key.startsWith(r.fileNamePrefix)&&(r.daysFromUploadingToHiding!=null||r.daysFromHidingToDeleting!=null))throw Error('Arquivo sujeito à expiração');
  }
  if(![limite,usados,reservados].every(v=>Number.isSafeInteger(v)&&v>=0)||usados+reservados+arquivo.bytes>limite)throw Error('Capacidade ou quota insuficiente');
  return key;
}
const conf={privado:true,regras:[{fileNamePrefix:'validacao-producao/',daysFromUploadingToHiding:1,daysFromHidingToDeleting:1}],limite:100000,usados:1000,reservados:0,capacidadeConfirmada:true,chavePrefixo:prefixo};
const arq={bytes:conteudo.length,sha256};
const key=validar(conf,id,arq);
assert.notEqual(key,validar(conf,outro,arq));
assert.equal(key,validar(conf,id,arq)); // reimportação não muda chave
assert.ok(!key.includes('validacao-producao/'));
for(const mudanca of [
  {privado:false},{privado:null},{capacidadeConfirmada:false},{chavePrefixo:'validacao-producao/'},
  {regras:null},{regras:[{fileNamePrefix:'',daysFromUploadingToHiding:1,daysFromHidingToDeleting:1}]},
  {regras:[{fileNamePrefix:prefixo,daysFromUploadingToHiding:null,daysFromHidingToDeleting:30}]},
  {regras:[{fileNamePrefix:key,daysFromUploadingToHiding:1}]},{usados:99999},{reservados:99999},{limite:NaN},
])assert.throws(()=>validar({...conf,...mudanca},id,arq));
assert.throws(()=>validar(conf,'../',arq));
assert.throws(()=>validar(conf,id,{...arq,sha256:'x'}));
assert.throws(()=>validar(conf,id,{...arq,bytes:2097153}));

// Exercita o adaptador S3 já existente com configuração sintética. Sem rede:
// a assinatura local fixa a versão e é temporária; a leitura existente confirma os bytes.
const b2=criarArmazenamentoB2({bucket:'sintetico-privado',region:'us-east-005',accessKeyId:'sintetico',secretAccessKey:'sintetico-nao-real'});
const link=new URL(await b2.leitura(key,'v-sintetica-01'));
assert.equal(link.searchParams.get('versionId'),'v-sintetica-01');
assert.equal(link.searchParams.get('X-Amz-Expires'),'300');
assert.ok(link.pathname.endsWith(key));
assert.ok(link.searchParams.has('X-Amz-Signature'));
const copia={id,bytes:conteudo.length,sha256,fase:'armazenado'};
const recebido=await conferirEntrada(copia,new Response(conteudo),'xml');
assert.equal(await recebido.text(),conteudo.toString());
await assert.rejects(conferirEntrada(copia,new Response(Buffer.from('<documento-alterado!!/>')),'xml'));
await assert.rejects(conferirEntrada({...copia,fase:'enviando'},new Response(conteudo),'xml'));
console.log('24 verificações B2 de contrato e leitura assinada aprovadas. Nenhuma chamada ao B2 real.');
