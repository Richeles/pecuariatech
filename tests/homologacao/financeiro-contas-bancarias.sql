-- Aditivo: não altera tabelas existentes, não migra nem reclassifica lançamentos.
create table public.financeiro_contas_bancarias (
  titular uuid not null,
  conta_hash text not null check(conta_hash ~ '^[a-f0-9]{64}$'),
  apelido text not null check(length(trim(apelido)) between 1 and 80),
  banco text not null check(banco ~ '^[A-Za-z0-9._-]{1,32}$'),
  final text not null check(length(final) between 1 and 4),
  criado_em timestamptz not null default now(),
  primary key(titular,conta_hash)
);
create table public.financeiro_conciliacao_contas (
  titular uuid not null,
  nota_hash text not null,
  conta_hash text not null,
  primary key(titular,nota_hash),
  foreign key(titular,nota_hash) references public.financeiro_conciliacao_vinculos(titular,nota_hash) on delete restrict,
  foreign key(titular,conta_hash) references public.financeiro_contas_bancarias(titular,conta_hash) on delete restrict
);
create index financeiro_conciliacao_contas_conta_idx on public.financeiro_conciliacao_contas(titular,conta_hash);
alter table public.financeiro_contas_bancarias enable row level security;
alter table public.financeiro_conciliacao_contas enable row level security;
revoke all on public.financeiro_contas_bancarias,public.financeiro_conciliacao_contas from public,anon,authenticated,service_role;
grant select,insert on public.financeiro_contas_bancarias,public.financeiro_conciliacao_contas to service_role;

create function public.cadastrar_financeiro_conta_bancaria(p_titular uuid,p_conta_hash text,p_apelido text,p_banco text,p_final text)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
  if p_titular is null or p_conta_hash is null or p_conta_hash !~ '^[a-f0-9]{64}$'
    or p_apelido is null or length(trim(p_apelido)) not between 1 and 80
    or p_banco is null or p_banco !~ '^[A-Za-z0-9._-]{1,32}$'
    or p_final is null or length(p_final) not between 1 and 4 then
    return jsonb_build_object('status','invalido');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_titular::text,20261223));
  if exists(select 1 from public.financeiro_contas_bancarias where titular=p_titular and conta_hash=p_conta_hash)
    then return jsonb_build_object('status','existente'); end if;
  if (select count(*) from public.financeiro_contas_bancarias where titular=p_titular)>=50
    then return jsonb_build_object('status','cheio'); end if;
  insert into public.financeiro_contas_bancarias(titular,conta_hash,apelido,banco,final)
    values(p_titular,p_conta_hash,trim(p_apelido),p_banco,p_final);
  return jsonb_build_object('status','criado');
end; $$;
revoke all on function public.cadastrar_financeiro_conta_bancaria(uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.cadastrar_financeiro_conta_bancaria(uuid,text,text,text,text) to service_role;

-- Reutiliza a função transacional homologada, incluindo bloqueio de duplicidades legadas.
-- A ponte e o lançamento são confirmados na mesma transação.
create function public.confirmar_conciliacao_conta(
  p_titular uuid,p_conta_hash text,p_nota_hash text,p_banco_hash text,
  p_data_nota date,p_data_extrato date,p_centavos bigint,p_natureza text,
  p_categoria text,p_descricao text,p_pagamento text,p_nota_sha256 text,p_extrato_sha256 text
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare r jsonb;
begin
  if not exists(select 1 from public.financeiro_contas_bancarias where titular=p_titular and conta_hash=p_conta_hash)
    then return jsonb_build_object('status','conta_nao_cadastrada'); end if;
  r:=public.confirmar_conciliacao_integral(p_titular,p_nota_hash,p_banco_hash,p_data_nota,p_data_extrato,
    p_centavos,p_natureza,p_categoria,p_descricao,p_pagamento,p_nota_sha256,p_extrato_sha256);
  if r->>'status'='criado' then
    insert into public.financeiro_conciliacao_contas(titular,nota_hash,conta_hash)
      values(p_titular,p_nota_hash,p_conta_hash);
  elsif r->>'status'='existente' and not exists(select 1 from public.financeiro_conciliacao_contas
    where titular=p_titular and nota_hash=p_nota_hash and conta_hash=p_conta_hash) then
    return jsonb_build_object('status','revisar_legado');
  end if;
  return r;
end; $$;
revoke all on function public.confirmar_conciliacao_conta(uuid,text,text,text,date,date,bigint,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.confirmar_conciliacao_conta(uuid,text,text,text,date,date,bigint,text,text,text,text,text,text) to service_role;
