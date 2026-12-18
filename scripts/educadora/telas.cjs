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
    "export const useSearchParams=()=>new URLSearchParams(), useParams=()=>({lang:'pt'}),createBrowserClient=()=>({}),usePathname=()=>'/pt/dashboard',useRouter=()=>({}),useDashboard=()=>({data:{score_pi:78,capital_score:82,margem:20,roi:20,ebitda:2500,quantidade:10,area_total_ha:20,gmd:0.5,lotacao:.9},loading:false}),prepararArquivoImportacao=async f=>f,conviteCooperativaPath=()=>'',descontoSugerido=()=>0,lerReais=()=>0,lerReaisExatos=()=>0,painelCooperativaPath=()=>'',TAMANHOS=[50],checklistCooperado=()=>({}),demonstrativoCooperados=()=>'',DIETA_COLUNAS=[],VACINA_COLUNAS=[],SANIDADE_COLUNAS=[],vitrine=async()=>[],campanha=async()=>false,abrirEducadora=async()=>window.testeAula||null,biblioteca=async()=>"+JSON.stringify([{id:16,minimo:9,titulo:rows[15][1],passos:rows[15].slice(2),versao:1}])+";"}));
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
 await p.evaluate(rows=>{window.aulas=rows.map(([minimo,titulo,...passos],i)=>({id:i+1,minimo,titulo,passos}))},rows);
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
 await p.evaluate(()=>{
   const real=window.fetch;
   window.fetch=(url,opts)=>String(url).includes('/carcacas')?Promise.resolve(Response.json({lotes:[],registros:[],fotos:{}})):real(url,opts);
   window.restaurar=()=>{window.fetch=real};
 });
 await open('meat','premium_dominus');
 await p.getByText(/Meta de venda · mercado/).click();
 await p.getByLabel('Mercado de destino').selectOption({label:'Brasil'});
 await p.getByLabel('Carcaça ou corte').selectOption({label:'Contrafilé'});
 await p.getByLabel('Qualidade desejada').fill('Acabamento adequado ao contrato');
 await p.getByText('Guardar meta nesta aba').click();
 await p.getByText(/Brasil · Contrafilé/).waitFor();
 await p.getByText(/02 · Laudo e marmoreio/).click();
 await p.getByText('Marmoreio · conferência sem romaneio').waitFor();
 await p.getByLabel('Escala do laudo').selectOption({label:'JMGA BMS'});
 await p.getByLabel('Nota informada').fill('13');
 await p.getByText(/BMS japonês exige/).waitFor();
 await p.getByLabel('Nota informada').fill('8');
 await p.getByText(/Nota dentro da faixa/).waitFor();
   const pixels=await p.evaluate(()=>{let c=document.createElement('canvas');c.width=c.height=240;let ctx=c.getContext('2d');ctx.fillStyle='#912222';ctx.fillRect(0,0,120,240);ctx.fillStyle='#ffffff';ctx.fillRect(120,0,120,240);return c.toDataURL().split(',')[1]});
   await p.locator('input[accept*="webp"]').setInputFiles({name:'cor.png',mimeType:'image/png',buffer:Buffer.from(pixels,'base64')});
   await p.locator('canvas').click();await p.getByText(/50,0% de pixels/).waitFor();
 await p.getByText('Comparar lotes',{exact:true}).click();
 await p.getByText('Conferir marmoreio sem lote',{exact:true}).click();
 await p.getByText(/Imagem local/).waitFor();
 console.log('OK conta sem lote: atalho, escala e foto local');
 await p.evaluate(()=>window.restaurar());
 await open('home');
 await open('meat','premium_dominus');
 await p.locator('select').first().waitFor();
 if(await p.locator('select').count()){
   await p.locator('select').first().selectOption('aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa');
   await p.getByText('54%',{exact:true}).first().waitFor();
   await shot('painel','Meat Intelligence 360°');
   await shot('escolher',null,'select');await shot('rende','Rendimento de carcaça quente');
   await shot('compara','Comparar lotes');
   await p.getByText('Dados e fotos',{exact:true}).click();
   await shot('fotos','Dados e fotos');await shot('peso',/Peso vivo do grupo/);await shot('carne',/Carne · adicionar/);await shot('carcaca',/Carcaça · adicionar/);
   await p.getByText('Qualidade',{exact:true}).click();
   await shot('qual','Qualidade');await shot('rom',/Lote do laudo/);
   await p.getByText('Conferir histórico do lote').click();
   await p.getByText(/10 animais vinculados/).waitFor();
   await shot('historico','Conferir histórico do lote');
   for(const [k,v] of Object.entries({fria:'2646',horas:'24',escala:'JMGA BMS',nota:'3',gordura:'5',area:'75',acabamento:'Mediano',ph:'5.6',dieta:'Dieta A',raca:'Nelore',bonus:'300',penal:'100',custo:'8000'}))await p.locator('input[name='+k+']').fill(v);
   await p.getByText(/Perda no resfriamento 2.00%/).waitFor();
   await shot('escala',null,'input[name=escala]');await shot('gordura',null,'input[name=gordura]');await shot('dieta',null,'input[name=dieta]');await shot('bonus',null,'input[name=bonus]');await shot('custo',null,'input[name=custo]');
   await shot('saldo',/CFO · Resultado/);await shot('baixar','Baixar ficha');await shot('abrir','Abrir ficha');
   const assert=require('node:assert/strict');
   assert.match(await p.locator('article').last().innerText(),/2\.000,00.*25\.0%/);
   const link=p.getByText('Baixar ficha',{exact:true});
   const json=JSON.parse(decodeURIComponent((await link.getAttribute('href')).split(',')[1]));
   for(const [escala,nota,fria,valid] of [['BMS','13','2646',0],['MSA','105','2646',0],['MSA','110','2646',1],['BMS','3','2701',0],['BMS','3','2646',1]]){
     for(const [key,value] of Object.entries({escala,nota,fria}))await p.locator('input[name='+key+']').fill(value);
     assert.equal(await link.count(),valid);
   }
   await p.locator('input[name=custo]').fill('0.001');
   assert.equal(await link.count(),0);
   await p.locator('input[name=custo]').fill('8000');
   await p.locator('input[name=escala]').fill('');
   assert.equal(await link.count(),0);
   await p.locator('input[name=escala]').fill('Exemplo A');
   await p.locator('input[accept=".json"]').setInputFiles({name:'teste.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...json,lote:'outro'}))});
   await p.getByText(/A ficha não foi aberta/).waitFor();
   await p.getByText(/Foto do corte/).first().click();await shot('fotoLocal',/Imagem local/);
   const pixels=await p.evaluate(()=>{let c=document.createElement('canvas');c.width=c.height=240;let ctx=c.getContext('2d');ctx.fillStyle='#912222';ctx.fillRect(0,0,120,240);ctx.fillStyle='#ffffff';ctx.fillRect(120,0,120,240);return c.toDataURL().split(',')[1]});
   await p.locator('input[accept*="webp"]').setInputFiles({name:'cor.png',mimeType:'image/png',buffer:Buffer.from(pixels,'base64')});
   await p.locator('canvas').click();await p.getByText(/50,0% de pixels/).waitFor();
   console.log("OK laudo, cálculo, isolamento, foto");
   await p.evaluate(()=>{
    const original=window.fetch;
    window.fetch=(url,opts)=>String(url).includes('/engorda/animais?')?Promise.resolve(Response.json({associations:[{id:"a17",animal:"A17",origem:"Piquete 1"}]})):original(url,opts);
   });
   await p.getByText(/Meta de venda · mercado/).click();
   await p.getByLabel('Mercado de destino').selectOption({label:'Japão'});
   await p.getByLabel('Carcaça ou corte').selectOption({label:'Ancho'});
   await p.getByLabel('Qualidade desejada').fill('Faixa indicada no contrato');
   await p.getByLabel('Lote da meta').selectOption({label:'Baixada'});
   await p.getByLabel(/Rebanho e Pastagem · vínculo/).selectOption('a17');
   await p.getByText('Guardar meta nesta aba').click();
   await p.getByText(/Abrir qualidade de Baixada/).click();
   console.log("OK meta, destino comercial e vínculo A17");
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
 async function validarLargura(elemento) {
   for(const width of [375,1440]) {
     await p.setViewportSize({width,height:840});
     if(!await elemento.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && el.getBoundingClientRect().right<=window.innerWidth+1)) {
       throw Error('Conteúdo ultrapassa o painel em '+width);
     }
   }
 }
 await open('rtv');
 await p.getByText(/16,45/).waitFor();
 await p.getByText('01/03/2026',{exact:true}).waitFor();
 await validarLargura(p.locator('article').filter({hasText:'Comissão líquida'}));
 console.log('OK RTV · comissão, vencimento e dispositivos');
 await shot('copiar','Copiar link');await shot('funil','Funil das minhas indicações');await shot('carteira','Minha carteira');await shot('atividade','Registrar atividade');
 await open('coop');
 await p.getByText("4%",{exact:true}).waitFor();
 await p.getByText("25%",{exact:true}).waitFor();
 await p.getByText(/pelo menos cinco cooperados/).waitFor();
 await validarLargura(p.locator('section[aria-labelledby="uso-convenio"]'));
 console.log('OK cooperativa · investimento, adesão e privacidade');
 await shot('pacote','Pacote e pagamento');await shot('convites','Carteira e convites');await shot('vagas',/vagas/i);
 await open('admin');await shot('master','NURA Audiovisual');await shot('perfil',null,'select');
 const menuNura=p.getByRole('navigation',{name:'Módulos e funções'});
 for(const [nome,funcao] of [['Planilha Operacional','Baixar Excel ou PDF'],['Linha do Tempo','Filtrar por módulo'],['Meat Intelligence 360°','Marmoreio sem lote'],['Rebanho','Sanidade & Campanhas'],['NURA Preventiva 360°','Radar regional'],['Pastagem','Cadastrar um piquete']]){
   await menuNura.getByRole('button',{name:nome,exact:true}).click();
   await menuNura.getByRole('button',{name:new RegExp(funcao)}).click();
   await p.getByRole('heading',{name:funcao,exact:true}).waitFor();
 }
 await p.getByLabel('Prévia por perfil').selectOption('2');
 await menuNura.getByRole('button',{name:'Meat Intelligence 360°',exact:true}).click();
 await p.getByText("Comparar planos",{exact:true}).waitFor();
 if(await p.locator("video").count())throw Error("Mídia restrita");
 await p.setViewportSize({width:375,height:780});
 await p.getByLabel("Módulo",{exact:true}).selectOption({label:"NURA Preventiva 360°"});
 await p.getByLabel("Função",{exact:true}).selectOption({label:"Guia · Sanidade"});
 await p.getByRole("heading",{name:"Sanidade",exact:true}).waitFor();
 if(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error("Largura no celular");
 await p.setViewportSize({width:1440,height:840});
 await p.getByLabel('Prévia por perfil').selectOption('0');
 console.log('OK NURA visual desktop, celular, perfis e módulos');
 await shot('estudio',/Estúdio audiovisual/);await shot('campanha',/Controle de publicação/);
 await menuNura.waitFor();
 await p.getByText(/Vídeo indisponível nesta sessão/).waitFor();
 // Reprodução de mídia efêmera em navegador, sem acesso à central nem arquivos de vídeo no projeto.
 await p.evaluate(async()=>{
   const canvas=document.createElement('canvas');
   canvas.width=160;canvas.height=90;
   const stream=canvas.captureStream(10), gravador=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'});
   const pronto=new Promise(resolve=>gravador.ondataavailable=e=>resolve(e.data));
   gravador.start();
   for(let i=0;i<10;i++){canvas.getContext('2d').fillRect(i*4,0,4,12);await new Promise(r=>setTimeout(r,85))}
   gravador.stop();
   const dados=await pronto;
   stream.getTracks().forEach(t=>t.stop());
   window.testeAula='https://aulas.invalid/#teste';
   window.pedidos=[];
   const original=window.fetch;
   window.fetch=async(url,o)=>{
     if(url!=='https://aulas.invalid/conteudo')return original(url,o);
     window.pedidos.push(JSON.parse(o.body).n);
     return new Response(dados,{headers:{'Content-Type':'video/mp4'}});
   };
 });
 await menuNura.getByRole('button',{name:'Pastagem',exact:true}).click();
 const centro=p.getByRole('region',{name:'Aula selecionada'});
 await centro.getByRole('button',{name:/Vacinação e clima/}).click();
 await centro.getByRole('heading',{name:'NURA Preventiva 360°'}).waitFor();
 await menuNura.getByRole('button',{name:'Engorda',exact:true}).click();
 await centro.getByRole('button',{name:/Meat Intelligence/}).click();
 await centro.getByRole('heading',{name:'Meat Intelligence 360°'}).waitFor();
 const link=centro.getByRole('link',{name:/Abrir módulo/});
 if(await link.getAttribute('target')!=='_blank'||await link.getAttribute('href')!=='/pt/meat-intelligence')throw Error('Destino incorreto');
 const video=centro.locator('video');
 await video.waitFor();
 await video.evaluate(async v=>{window.anterior=v;v.muted=true;await v.play()});
 await p.waitForFunction(()=>window.anterior.currentTime>0.05);
 await centro.getByRole('button',{name:/Abrir guia/}).click();
 await video.waitFor({state:'hidden'});
 if(!await video.evaluate(v=>v.paused))throw Error('Guia manteve áudio ativo');
 await centro.getByRole('button',{name:/Voltar à aula/}).click();
 await video.waitFor();
 if(!await video.evaluate(v=>v===window.anterior&&v.currentTime>0&&window.pedidos.filter(n=>n===113).length===1))throw Error('Vídeo recarregado');
 console.log('OK atalhos, reprodução, pausa no guia e retorno sem download repetido');
 await open('director');await shot('audit','Auditoria das fontes');await shot('controle','Controladoria financeira');await shot('chat','Consultoria NURA');
 if(await p.locator('textarea').count())await p.locator('textarea').first().fill('Quais registros ainda preciso conferir antes de fechar o mês?');
 await shot('chatbox',null,'textarea');
 for(const file of fs.readdirSync('estudio'))if(!['painel','historico','qual','rom','escala','gordura','dieta','bonus','custo','saldo','baixar','abrir','fotoLocal'].includes(file.split('.')[0]))fs.unlinkSync('estudio/'+file);
 fs.writeFileSync('estudio/telas.json',JSON.stringify(screens));
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
