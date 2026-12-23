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
  // Replica o ACL padrão de produção (ALL para service_role nas novas tabelas).
  await db.exec('alter default privileges grant all on tables to service_role');
  await db.exec(sql('./financeiro-permanente.sql'));
  await db.exec(sql('./financeiro-contas-bancarias.sql'));
  const ok=(a,b)=>{assert.deepEqual(a,b);total++};
  const banco=hash('9'), outro=hash('8');
  const cadastro=async(t=A,c=banco)=> (await db.query('select public.cadastrar_financeiro_conta_bancaria($1,$2,$3,$4,$5) as r',[t,c,'Conta QA','001','1234'])).rows[0].r;
  const call=async(t=A,c=banco,override={})=>{
    const a=[t,c,...base.slice(1)]; for(const [i,v] of Object.entries(override)) a[Number(i)]=v;
    return (await db.query('select public.confirmar_conciliacao_conta('+a.map((_,i)=>'$'+(i+1)).join(',')+') as r',a)).rows[0].r;
  };
  const count=async(table)=>Number((await db.query('select count(*) as n from public.'+table)).rows[0].n);
  for(const role of ['anon','authenticated']){
    await db.exec('set role '+role);
    await assert.rejects(cadastro()); total++;
    await assert.rejects(call()); total++;
    await assert.rejects(db.query('select * from public.financeiro_contas_bancarias'));total++;
    await assert.rejects(db.query('select * from public.financeiro_conciliacao_contas'));total++;
    await db.exec('reset role');
  }
  await db.exec('set role service_role');
  for(const tabela of ['financeiro_contas_bancarias','financeiro_conciliacao_contas']){
    for(const perm of ['DELETE','UPDATE','TRUNCATE']){
      ok((await db.query("select has_table_privilege('service_role',$1,$2) as p",['public.'+tabela,perm])).rows[0].p,false);
    }
  }
  ok((await cadastro(null)).status,'invalido');
  ok((await cadastro(A,'invalid')).status,'invalido');
  ok((await call()).status,'conta_nao_cadastrada');
  ok(await count('movimentacoes'),0);
  ok((await cadastro()).status,'criado');
  ok((await cadastro()).status,'existente');
  ok((await cadastro(B,outro)).status,'criado');
  ok(await count('financeiro_contas_bancarias'),2);
  ok((await call(A,outro)).status,'conta_nao_cadastrada');
  ok((await call()).status,'evidencia_pendente');
  for(const t of [A,B])for(const [h,tipo] of [[hash('c'),'nfe'],[hash('d'),'ofx']]){
    const r=await db.query('select public.reservar_financeiro_permanente($1,$2,$3,100) as r',[t,h,tipo]);ok(r.rows[0].r.status,'criado');
    ok((await db.query("select public.confirmar_financeiro_permanente($1,$2,'v1') as r",[t,h])).rows[0].r,true);
  }
  const primeiro=await call();ok(primeiro.status,'criado');ok(await count('movimentacoes'),1);ok(await count('financeiro_conciliacao_contas'),1);
  ok((await call()).status,'existente');ok(await count('movimentacoes'),1);
  ok((await call(B,banco)).status,'conta_nao_cadastrada');
  ok((await call(B,outro)).status,'criado');ok(await count('movimentacoes'),2);
  ok(await count('financeiro_conciliacao_contas'),2);
  const vinculo=await db.query('select conta_hash from public.financeiro_conciliacao_contas where titular=$1',[A]);ok(vinculo.rows[0].conta_hash,banco);
  await assert.rejects(db.query('insert into public.financeiro_conciliacao_contas(titular,nota_hash,conta_hash) values($1,$2,$3)',[B,hash('a'),banco]));total++;
  const resumo=await db.query('select total_despesas from public.vw_financeiro_resumo where user_id=$1',[A]);ok(Number(resumo.rows[0].total_despesas),159.9);
  // Uma falha na ponte reverte inclusive o lançamento produzido pela função legada.
  await db.exec("reset role; alter table public.financeiro_conciliacao_contas add constraint teste_rollback check(nota_hash <> repeat('1',64)); set role service_role");
  await assert.rejects(call(A,banco,{2:hash('1'),3:hash('2'),6:7777}));total++;
  ok(await count('movimentacoes'),2);ok(await count('financeiro_conciliacao_vinculos'),2);
  for(let i=0;i<49;i++)ok((await cadastro(A,(i+100).toString(16).padStart(64,'0'))).status,'criado');
  ok((await cadastro(A,hash('7'))).status,'cheio');ok((await cadastro(A,banco)).status,'existente');
  console.log(total+' verificações SQL bancárias: acesso, escopo, atomicidade, CFO, deduplicação e limites.');
} finally {await db.close()}
