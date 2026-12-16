const S=require('@aws-sdk/client-s3'), e=process.env, fs=require('fs');
(async()=>{
const Bucket=e.PILOTO_B2_BUCKET,region=e.PILOTO_B2_REGION,host=e.VERCEL_BRANCH_URL||e.VERCEL_URL;
if(e.VERCEL_ENV!=='preview'||e.VERCEL_GIT_COMMIT_REF!=='feat/piloto-armazenamento-importacao'||!/^pecuariatech-[a-z0-9-]+\.vercel\.app$/.test(host)||Bucket!=='pecuariatech-importacoes'||region!=='us-east-005'||!e.PILOTO_B2_KEY_ID||!e.PILOTO_B2_APP_KEY)throw Error('escopo');
const Origin='https://'+host,client=new S.S3Client({region,endpoint:'https://s3.us-east-005.backblazeb2.com',credentials:{accessKeyId:e.PILOTO_B2_KEY_ID,secretAccessKey:e.PILOTO_B2_APP_KEY},forcePathStyle:true,maxAttempts:1,requestChecksumCalculation:'WHEN_REQUIRED'});
const read=async()=>{try{return (await client.send(new S.GetBucketCorsCommand({Bucket}))).CORSRules||[]}catch(x){if(/^NoSuchCorsConfiguration$/i.test(x.name))return [];throw x}};
const rules=await read(), ID='PecuariaTechPreview99',rule={ID,AllowedOrigins:[Origin],AllowedMethods:['GET','PUT'],AllowedHeaders:['content-type'],ExposeHeaders:['ETag'],MaxAgeSeconds:300};
if(!rules.some(r=>r.ID===ID || r.AllowedOrigins?.includes(Origin))){
 if(rules.length)throw Error('regras-existentes');
 await client.send(new S.PutBucketCorsCommand({Bucket,CORSConfiguration:{CORSRules:[rule]}}));
}
const saved=await read();
const match=saved.find(r=>r.ID===ID || r.AllowedOrigins?.includes(Origin));
if(!match||match.AllowedOrigins.length!==1||match.AllowedOrigins[0]!==Origin||match.AllowedMethods.slice().sort().join()!=='GET,PUT')throw Error('divergencia');
for(const method of ['PUT','GET']){
const res=await fetch('https://s3.us-east-005.backblazeb2.com/'+Bucket+'/piloto-importacao/preflight',{method:'OPTIONS',headers:{Origin,'Access-Control-Request-Method':method,'Access-Control-Request-Headers':'content-type'}});
if(!res.ok||res.headers.get('access-control-allow-origin')!==Origin)throw Error('preflight-'+method);
}
console.log('B2_RESULTADO CORS_OK',Origin);
const {criarArmazenamentoB2}=require('../app/services/importacao/armazenamento/b2.ts');
const b2=criarArmazenamentoB2({bucket:Bucket,region,accessKeyId:e.PILOTO_B2_KEY_ID,secretAccessKey:e.PILOTO_B2_APP_KEY});
const key='piloto-importacao/'+crypto.randomUUID(), id=await b2.iniciar(key);
let versao,finalizado=false;
try {
const primeira=Buffer.alloc(6*1024*1024,17), ultima=Buffer.alloc(65536,23);
const bytes=Buffer.concat([primeira,ultima]);
const envio=await fetch(await b2.assinarParte(key,id,1,primeira.length),{method:'PUT',body:primeira,headers:{Origin}});
if(!envio.ok)throw Error('envio');
const retomada=criarArmazenamentoB2({bucket:Bucket,region,accessKeyId:e.PILOTO_B2_KEY_ID,secretAccessKey:e.PILOTO_B2_APP_KEY});
const enviadas=await retomada.partes(key,id);
if(enviadas.length!==1||enviadas[0].bytes!==primeira.length) throw Error('partes');
const fim=await fetch(await retomada.assinarParte(key,id,2,ultima.length),{method:'PUT',body:ultima,headers:{Origin}});
if(!fim.ok)throw Error('envio');
const partes=await retomada.partes(key,id);
if(partes.length!==2||partes[1].bytes!==ultima.length)throw Error('partes');
await b2.concluir(key,id,partes);
finalizado=true;
versao=(await b2.objeto(key))?.versao;
if(!versao)throw Error('versao');
const leitura=await fetch(await b2.leitura(key,versao),{headers:{Origin}});
if(!leitura.ok||!bytes.equals(Buffer.from(await leitura.arrayBuffer())))throw Error('leitura');
}finally{
if(!finalizado)await b2.abortar(key,id);
versao??=(await b2.objeto(key))?.versao;
if(versao) await b2.excluir(key,versao);
if(await b2.objeto(key)||(await b2.pendentes(key)).length)throw Error('limpeza');
}
console.log('B2_RESULTADO CICLO_OK');
fs.mkdirSync('piloto-out/app',{recursive:true});
fs.writeFileSync('piloto-out/package.json', JSON.stringify({private:true}));
fs.writeFileSync('piloto-out/app/layout.js', 'export default function Layout({children}){return <html lang="pt-BR"><body style={{margin:0,background:"#0c2b20",color:"#edf9ef",fontFamily:"system-ui"}}>{children}</body></html>}');
fs.writeFileSync('piloto-out/app/page.js', 'export default function Page(){return <main style={{maxWidth:660,margin:"12vh auto",padding:28}}><p style={{color:"#60e7aa"}}>PecuariaTech · Homologação</p><h1>Armazenamento B2 verificado</h1><p>O teste com arquivo sintético de 6,06 MiB confirmou envio em duas partes, retomada, leitura integral e exclusão.</p><p>CORS verificado para GET e PUT. O teste foi executado na compilação, sem dados de produtores.</p><p>Importadores em produção permanecem inalterados.</p></main>}');
})().catch(x=>{console.log('B2_RESULTADO',String(x.name).replace(/[^a-zA-Z0-9]/g,'').slice(0,40),x.$metadata?.httpStatusCode||0,['escopo','regras-existentes','divergencia','preflight-GET','preflight-PUT','envio','partes','versao','leitura','limpeza'].includes(x.message)?x.message:'');process.exitCode=1})
