// Only local components with deterministic fixtures. No real session or network.
const {chromium}=require('playwright');
const esbuild=require('esbuild');
const fs=require('node:fs');
const assert=require('node:assert/strict');
async function capture(){
  const {outputFiles}=await esbuild.build({
    stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
      import {createRoot} from 'react-dom/client';
      import Sidebar from './app/dashboard/components/Sidebar';
      import Cadastro from './app/dashboard/rebanho/components/CadastroAnimal';
      import Upload from './app/dashboard/components/UploadPlanilha';
      window.fetch=async (url,opts)=>{
        if(url.startsWith('/api/assinaturas/status'))return Response.json({plano:'basico',ativo:true,origem:'assinatura'});
        if(url==='/api/rebanho' && JSON.parse(opts.body).brinco==='A17')return Response.json({ok:true});
        if(url==='/api/upload-arquivo' && opts.body.get('file').name==='lote.csv')
          return Response.json({ok:true,persistence_status:'done',modulo_importado:'rebanho',inseridos:2,idempotencia_verificada:true,novos_confirmados:2,arquivo:'lote.csv',mensagem:'Importação concluída'});
        throw Error('Unexpected request');
      };
      createRoot(document.getElementById('root')).render(<div className="flex">
        <Sidebar/><main className="min-w-0 flex-1 p-8 space-y-6">
        <p className="text-emerald-300 font-bold">NURA EDUCADORA　 / 　REBANHO　 • 　DEMONSTRAÇÃO COM DADOS FICTÍCIOS</p>
        <Cadastro/><Upload tipo="rebanho"/></main></div>);
    `},bundle:true,jsx:'automatic',write:false,define:{'process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_NURA_EDUCADORA':'"1"'},
    plugins:[{name:'isolamento',setup(b){
      b.onResolve({filter:/^(next\/|.*(DashboardContext|CopiaTemporaria|FilaImportacao|fila-importacao|educadora\/Painel)$)/},a=>({path:a.path,namespace:'fixture'}));
      b.onResolve({filter:/^@\/app\/lib\/planos$/},()=>({path:process.cwd()+'/app/lib/planos.ts'}));
      b.onLoad({filter:/.*/,namespace:'fixture'},a=>({resolveDir:process.cwd(),loader:'js',contents:`
        import React from 'react'; export default function Link({children,href,className}){return href?React.createElement("a",{className,href},children):null}
        export const Aula=()=>null,useDashboard=()=>({}),useRouter=()=>({refresh(){}}),
        usePathname=()=>'/pt/dashboard/rebanho',prepararArquivoImportacao=async f=>f;
      `}));
    }}]
  });
  const browser=await chromium.launch();
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900}});
    page.setDefaultTimeout(5500);
    page.on('pageerror',e=>console.error(e.message));
    await page.route('**/*',r=>r.abort());
    await page.setContent('<body style="background:#0f2a1a;color:white"><div id="root"></div></body>');
    await page.addStyleTag({path:'style.css'});
    await page.addScriptTag({content:outputFiles[0].text});
    const shots=[];
    async function step(el,text){
      await el.waitFor({state:'visible'});
      await el.evaluate(n=>n.scrollIntoView({block:'center',behavior:'instant'}));
      const {x,y,width,height}=await el.boundingBox();
      await page.screenshot({path:'frames/'+shots.length+'.png'});
      shots.push({x,y,width,height,text});
    }
    const button=name=>page.getByRole('button',{name});
    await step(button(/Novo Animal/),'Oi, eu sou a Nura! Vamos cadastrar a primeira novilha? Em Rebanho, clique em Novo Animal.');
    await button(/Novo Animal/).click();
    const brinco=page.getByPlaceholder('Brinco *');
    await brinco.fill('A17');
    await page.locator('select').first().selectOption('F');
    await step(brinco,'Confira a identificação na orelha. Neste exemplo, o brinco é A dezessete.');
    const peso=page.getByPlaceholder('Peso Inicial (kg)');
    await peso.fill('285');
    await step(peso,'Ela pesou duzentos e oitenta e cinco quilos. É esse valor que vai no peso inicial.');
    await step(button(/Cadastrar Animal/),'Revise os dados. Depois, clique uma vez em Cadastrar Animal.');
    await button(/Cadastrar Animal/).click();
    await step(page.getByText('Animal cadastrado no rebanho.'),'Veja a confirmação. Esse animal já entrou. Agora vamos importar outros dois.');
    await step(button(/Importar dados/),'Tem uma planilha? Na mesma tela, clique em Importar dados.');
    await button(/Importar dados/).click();
    await step(button(/CSV/),'Escolha o formato do seu arquivo. Vou usar um cê ésse vê.');
    await button(/CSV/).click();
    await step(page.locator('label[for]').filter({hasText:/Selecione/}),'Clique nesta área e selecione o arquivo do lote.');
    await page.locator('input[type=file]').first().setInputFiles({name:'lote.csv',mimeType:'text/csv',buffer:Buffer.from('brinco,peso_inicial\nA18,280\nA19,290\n')});
    await step(button(/Enviar para o Motor/),'Confira o nome do arquivo. Está certo? Clique em Enviar para o Motor pi.');
    await button(/Enviar para o Motor/).click();
    await step(page.getByText('Novos confirmados',{exact:true}).locator('..'),'Aqui apareceram dois novos confirmados. Se a conta não fechar, confira os avisos antes de reenviar.');
    assert.equal(shots.length,10);
    fs.writeFileSync('frames/steps.json',JSON.stringify(shots));
  } finally {await browser.close()}
}
capture().catch(e=>{console.error(e);process.exitCode=1});
