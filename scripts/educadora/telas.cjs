const fs=require("node:fs"), {chromium}=require("playwright");
async function run(){
 const source=f=>fs.readFileSync(f,'utf8');
 const nav=source('app/dashboard/admin/nura/page.tsx').match(/<nav aria-label="Navegação da Diretoria NURA"[\s\S]*?<\/nav>/)[0];
 const rows=source('app/dashboard/educadora/acoes.ts').split('\n').filter(l=>/^  \[\d,/.test(l)).map(l=>JSON.parse(l.trim().replace(/,$/,'')));
 const {outputFiles}=await require('esbuild').build({
  stdin:{resolveDir:process.cwd(),loader:'tsx',contents:source('scripts/educadora/oficina.txt').replace('__NAV__',nav)},
  bundle:true,jsx:'automatic',write:false,define:{'process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_NURA_EDUCADORA':'"1"'},
  plugins:[{name:'isolado',setup(b){
   b.onResolve({filter:/^(next\/|xlsx|react-markdown|remark-gfm|.*\/(acoes|ExportPDF|DashboardContext|supabase-browser|CopiaTemporaria|FilaImportacao|fila-importacao|ImportacaoOperacional|importacao-operacional|MeatIntelligencePanel|DossieLote|DiarioDieta|NutricaoFichaEvidencias|EngordaAnimalAssociationPanel|EngordaExecutivePanel|CentroCognitivoEngorda|cooperativas\/(checklist|pacotes))$)/},a=>({path:a.path,namespace:'demo'}));
   b.onResolve({filter:/^@\/app\//},a=>({path:process.cwd()+a.path.slice(1)+(a.path.endsWith('/Painel')?'.tsx':'.ts')}));
   b.onLoad({filter:/.*/,namespace:'demo'},a=>({resolveDir:process.cwd(),loader:'js',contents:
    "import React from 'react';export default function Link({href,children,className}){return href?React.createElement('a',{className,href},children):null};"+
    "export const useSearchParams=()=>new URLSearchParams(), useParams=()=>({lang:'pt'}),createBrowserClient=()=>({}),usePathname=()=>'/pt/dashboard',useRouter=()=>({}),useDashboard=()=>({data:{score_pi:78,capital_score:82,margem:20,roi:20,ebitda:2500,quantidade:10,area_total_ha:20,gmd:0.5,lotacao:.9},loading:false}),prepararArquivoImportacao=async f=>f,conviteCooperativaPath=()=>'',descontoSugerido=()=>0,lerReais=()=>0,lerReaisExatos=()=>0,painelCooperativaPath=()=>'',TAMANHOS=[50],checklistCooperado=()=>({}),demonstrativoCooperados=()=>'',DIETA_COLUNAS=[],VACINA_COLUNAS=[],SANIDADE_COLUNAS=[],campanha=async()=>false,abrirEducadora=async()=>null,biblioteca=async()=>"+JSON.stringify([{id:16,titulo:rows[15][1],passos:rows[15].slice(2),versao:1}])+";"}));
  }}]
 });
 const browser=await chromium.launch();
 const screens={};
 try{
 const p=await browser.newPage({viewport:{width:1440,height:840},locale:'pt-BR',timezoneId:'America/Sao_Paulo'});
 p.on('pageerror',e=>console.log('isolated error',e.message));
 p.setDefaultTimeout(2500);
 await p.route('**/*',r=>r.abort());
 await p.setContent('<body style="background:#102d20;color:white"><div id="root"></div></body>');
 await p.addStyleTag({path:'style.css'});
 await p.addScriptTag({content:outputFiles[0].text});
 async function shot(name,target,sel){
   const el=(sel?p.locator(sel):p.getByText(target,{exact:typeof target==='string'})).filter({visible:true}).first();
   try{
    await el.waitFor({state:'visible'});
    await el.evaluate(n=>n.scrollIntoView({block:'center',behavior:'instant'}));
    const b=await el.boundingBox();
    if(!b||b.width<=0||b.height<1)throw Error(name);
    await p.screenshot({path:'estudio/'+name+'.png',animations:'disabled'});
    screens[name]=b;
   }catch(e){console.log('miss',name,e.message.slice(0,85))}
 }
 async function open(n,plan='basico'){
   await p.evaluate(([n,plan])=>window.abrir(n,plan),[n,plan]);
   await p.waitForTimeout(360);
   console.log(n,(await p.locator('body').innerText()).replace(/\s+/g,' ').slice(-370));
 }
 await open('login');await shot('email',null,'input[type=email]');
 await open('home');await shot('plano',/plano.*basico/i);await shot('rebanho','Rebanho');await shot('inicio','Dashboard');await shot('pasto','Pastagem');await shot('fin','Financeiro');
 await open('herd');await shot('novo',/Novo Animal/);
 await open('grass'); await shot('piquete','Baixada');await shot('lotacao','UA/ha atual');await shot('area','Área ativa (ha)');await shot('biologico',/PecuariaTech Biological/);await shot('alerta','Conferir lotação');
 await open('finance','profissional');await shot('receita','Resultado/receita');await shot('margem','Margem');await shot('exportar',/Exportar Relatório/);await shot('financeiro','Financeiro Inteligente');
 await open('feed','ultra');await shot('nutri',/Nutrição \+ NURA/);await shot('lote','Baixada');await shot('gmd',/0[.,]50/);
 await open('feed','premium_dominus');await shot('meat','Meat Intelligence');
 await open('food','ultra');await shot('assistente','Assistente NURA');await shot('catalogo',null,'#nura-nutricao-catalog strong, #nura-nutricao-catalog h2');await shot('aplica',null,'#nura-nutricao-applications h2');await shot('custos',null,'#nura-nutricao-costs');
 const q=p.locator('#nura-nutricao-assistant textarea');
 if(await q.count())await q.fill('Quais dados faltam para comparar o custo das dietas do lote Baixada?');
 await shot('pergunta',null,'#nura-nutricao-assistant textarea');await shot('consultar','Consultar assistente');
 await open('meat','premium_dominus');
 if(await p.locator('select').count()){
   await p.locator('select').first().selectOption('l1');
   await shot('escolher',null,'select');await shot('rende','Rendimento de carcaça quente');
   await shot('compara','Comparar lotes');
   await p.getByText('Dados e fotos',{exact:true}).click();
   await shot('fotos','Dados e fotos');await shot('peso',/Peso vivo do grupo/);await shot('carne',/Carne · adicionar/);await shot('carcaca',/Carcaça · adicionar/);
 }
 await open('cfo','ultra');await shot('cfo','CFO Inteligente');await shot('radar',/Radar Financeiro/);await shot('recomenda',/Recomendação Executiva/);
 await open('timeline','ultra');await shot('tempo','Linha do Tempo Operacional');await shot('evento','Pesagem · A17');await shot('eventos','Eventos e alterações registradas');
 try{await open('upload','ultra');await shot('importar',/Importar dados/);
 await p.getByText(/Importar dados/).first().click(); await p.locator('select').first().selectOption('rebanho');await shot('destino',null,'select');await p.getByText('CSV',{exact:true}).first().click();
 await p.locator('input[type=file]').first().setInputFiles({name:'lote.csv',mimeType:'text/csv',buffer:Buffer.from('brinco,peso_inicial\nA18,280\nA19,290\n')});
 await shot('enviar',/Enviar para o Motor/);await p.getByText(/Enviar para o Motor/).click();await shot('resultado','Novos confirmados');
 }catch(e){console.log('miss upload',e.message.slice(0,88))}
 await open('prevent');await shot('prev','NURA Preventiva 360°');
 for(const [key,txt] of Object.entries({vacina:'Vacinação',clima:'Clima e conforto',pendente:'Dados pendentes'})){
   const link=p.locator('nav a').filter({hasText:txt}).first();
   if(await link.count()){await link.click();await p.waitForTimeout(180)}
   await shot(key,null,'nav a:has-text("'+txt+'")')
 }
 await open('rtv');await shot('copiar','Copiar link');await shot('funil','Funil das minhas indicações');await shot('carteira','Minha carteira');await shot('atividade','Registrar atividade');
 await open('coop');await shot('pacote','Pacote e pagamento');await shot('convites','Carteira e convites');await shot('vagas',/vagas/i);
 await open('admin');await shot('master','NURA Educadora 360°');await shot('perfil',null,'select');await shot('estudio',/Estúdio audiovisual/);await shot('campanha',/Controle de publicação/);
 await open('director');await shot('audit','Auditoria das fontes');await shot('controle','Controladoria financeira');await shot('chat','Consultoria NURA');
 if(await p.locator('textarea').count())await p.locator('textarea').first().fill('Quais registros ainda preciso conferir antes de fechar o mês?');
 await shot('chatbox',null,'textarea');
 fs.writeFileSync('estudio/telas.json',JSON.stringify(screens));
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
