// Somente banco descartável em memória. PGLITE_MODULE aponta para módulo já disponível
// em ambiente de QA. Não instalar no bundle SaaS nem usar credenciais de produção.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const { PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : '@electric-sql/pglite');
const db = new PGlite();
const sql = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const A='10000000-0000-4000-8000-000000000001', B='10000000-0000-4000-8000-000000000002';
const hash=x=>x.repeat(64);
const base=[A,hash('a'),hash('b'),'2026-12-01','2026-12-03',15990,'despesa','Suplementação mineral','NF-e sintética','PIX',hash('c'),hash('d')];
let total=0;
try {
  // Estrutura mínima fiel às colunas e constraints observadas em produção, sem dados reais.
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create table public.movimentacoes(id uuid primary key default gen_random_uuid(),user_id uuid not null,descricao text,tipo text check(tipo in ('receita','despesa')),valor numeric,categoria text,data_lancamento date,criado_em timestamptz default now());
    create table public.financeiro_lancamentos(id uuid primary key default gen_random_uuid(),user_id uuid not null,data date not null,tipo text not null check(tipo in ('receita','custo')),valor numeric not null check(valor>=0),categoria text not null,descricao text,criado_em timestamptz default now());
    create table public.plano_contas_biofinanceiro(tipo text,biologico boolean,ativo boolean,nome text,codigo text);
    grant select,insert,update,delete on public.movimentacoes,public.financeiro_lancamentos to service_role;
    grant select on public.plano_contas_biofinanceiro to service_role;
  `);
  await db.exec(sql('../../supabase/migrations/20261205130000_unificar_fontes_financeiro_views.sql'));
  await db.exec('grant select on public.financeiro_movimentos_unificados_view,public.financeiro_mensal_view,public.vw_financeiro_resumo,public.financeiro_lancamentos_classificados_v2 to service_role');
  await db.exec(sql('./conciliacao-definitiva.sql'));
  const call=async(args=base)=> (await db.query('select public.confirmar_conciliacao_integral($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) as r',args)).rows[0].r;
  const ok=(actual,expected)=>{assert.deepEqual(actual,expected);total++};
  const patch=(entries)=>{const a=[...base];for(const [i,value] of entries)a[i]=value;return a};
  const count=async()=>Number((await db.query('select count(*) as n from public.movimentacoes')).rows[0].n);
  await db.exec('set role anon');await assert.rejects(call());total++;
  await db.exec('set role authenticated');await assert.rejects(call());total++;
  await assert.rejects(db.query('select * from public.financeiro_conciliacao_vinculos'));total++;
  await db.exec('set role service_role');
  for(const [i,value] of [[0,null],[1,'malformado'],[2,null],[3,null],[4,'2026-12-20'],[5,0],[5,-1],[6,'custo'],[7,''],[8,''],[9,'Dinheiro'],[10,null],[11,'fake']])ok((await call(patch([[i,value]]))).status,'invalido');
  ok(await count(),0);
  const primeiro=await call();ok(primeiro.status,'criado');ok(await count(),1);
  ok(await call(),{status:'existente',movimento_id:primeiro.movimento_id});ok(await count(),1);
  // O mesmo FITID numa nova exportação do banco não cria nova movimentação.
  ok((await call(patch([[11,hash('e')]]))).status,'existente');
  ok((await call(patch([[2,hash('e')]]))).status,'conflito');
  ok((await call(patch([[1,hash('e')]]))).status,'conflito');
  ok((await call(patch([[5,10000]]))).status,'conflito');
  ok((await call(patch([[7,'outra categoria']]))).status,'conflito');
  ok(await count(),1);
  const resumo=await db.query('select total_despesas,qtde_despesas from public.vw_financeiro_resumo where user_id=$1',[A]);
  ok(Number(resumo.rows[0].total_despesas),159.9);ok(Number(resumo.rows[0].qtde_despesas),1);
  const dre=await db.query('select custo_total,resultado_operacional from public.financeiro_mensal_view where user_id=$1',[A]);
  ok(Number(dre.rows[0].custo_total),159.9);ok(Number(dre.rows[0].resultado_operacional),-159.9);
  // Identidades iguais não atravessam titulares.
  const outro=await call(patch([[0,B]]));ok(outro.status,'criado');assert.notEqual(outro.movimento_id,primeiro.movimento_id);total++;
  // Legado nas duas fontes permanece preservado; coincidência não é contabilizada duas vezes.
  await db.query("insert into public.financeiro_lancamentos(user_id,data,tipo,valor,categoria) values ($1,'2026-12-01','custo',25,'Teste')",[A]);
  ok((await call(patch([[1,hash('1')],[2,hash('2')],[5,2500]]))).status,'revisar_legado');
  await db.query("insert into public.movimentacoes(user_id,data_lancamento,tipo,valor,categoria) values ($1,'2026-12-04','despesa',35,'Teste')",[A]);
  ok((await call(patch([[1,hash('3')],[2,hash('4')],[5,3500]]))).status,'revisar_legado');
  ok(await count(),3);
  // Falha da segunda escrita reverte a primeira: não deixa lançamento órfão.
  await db.exec('reset role; alter table public.financeiro_conciliacao_vinculos add constraint teste_falha check (centavos<>7777); set role service_role');
  await assert.rejects(call(patch([[1,hash('5')],[2,hash('6')],[5,7777]])));total++;
  ok(await count(),3);
  ok(Number((await db.query('select count(*) as n from public.financeiro_conciliacao_vinculos')).rows[0].n),2);
  // Exclusão legada não pode apagar lançamento conciliado sem futura trilha de estorno.
  await assert.rejects(db.query('delete from public.movimentacoes where id=$1',[primeiro.movimento_id]));total++;
  ok(await count(),3);
  console.log(total+' verificações SQL isoladas aprovadas (idempotência, titular, DRE, legado, atomicidade, permissões).');
} finally {await db.close()}
