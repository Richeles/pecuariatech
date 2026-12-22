-- Alteração aditiva candidata; só aplicar em produção após autorização e verificação.
create table public.financeiro_arquivos_permanentes (
  titular uuid not null,
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  tipo text not null check (tipo in ('nfe','ofx')),
  bytes bigint not null check (bytes between 1 and 2097152),
  fase text not null default 'reservado' check (fase in ('reservado','armazenado')),
  versao text check (length(versao) between 1 and 1024),
  criado_em timestamptz not null default now(),
  primary key(titular,sha256),
  check ((fase='armazenado') = (versao is not null))
);
alter table public.financeiro_arquivos_permanentes enable row level security;
revoke all on public.financeiro_arquivos_permanentes from public,anon,authenticated,service_role;
grant select,insert,update on public.financeiro_arquivos_permanentes to service_role;

create function public.reservar_financeiro_permanente(p_titular uuid,p_sha256 text,p_tipo text,p_bytes bigint)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare a public.financeiro_arquivos_permanentes%rowtype; total bigint; qtd bigint; proprio bigint; qprop bigint;
begin
  if p_titular is null or p_sha256 is null or p_sha256 !~ '^[a-f0-9]{64}$'
    or p_tipo is null or p_tipo not in ('nfe','ofx') or p_bytes is null or p_bytes not between 1 and 2097152
    then return jsonb_build_object('status','invalido'); end if;
  -- Mesmo lock do piloto. Tetos particionados: piloto 8 GB + definitivo 0,5 GB.
  -- Margem de 1,5 GB frente ao cap B2 de 10 GB para objetos externos/versionamento.
  perform pg_catalog.pg_advisory_xact_lock(20261216,82568000);
  select * into a from public.financeiro_arquivos_permanentes where titular=p_titular and sha256=p_sha256;
  if found then
    if a.tipo<>p_tipo or a.bytes<>p_bytes then return jsonb_build_object('status','conflito'); end if;
    return jsonb_build_object('status','existente','fase',a.fase,'versao',a.versao);
  end if;
  select coalesce(sum(bytes),0),count(*),coalesce(sum(bytes) filter(where titular=p_titular),0),count(*) filter(where titular=p_titular)
    into total,qtd,proprio,qprop from public.financeiro_arquivos_permanentes;
  if total+p_bytes>500000000 or qtd>=10000 or proprio+p_bytes>50000000 or qprop>=200
    then return jsonb_build_object('status','cheio'); end if;
  insert into public.financeiro_arquivos_permanentes(titular,sha256,tipo,bytes) values(p_titular,p_sha256,p_tipo,p_bytes);
  return jsonb_build_object('status','criado');
end; $$;
revoke all on function public.reservar_financeiro_permanente(uuid,text,text,bigint) from public,anon,authenticated;
grant execute on function public.reservar_financeiro_permanente(uuid,text,text,bigint) to service_role;

create function public.confirmar_financeiro_permanente(p_titular uuid,p_sha256 text,p_versao text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare a public.financeiro_arquivos_permanentes%rowtype;
begin
  if p_versao is null or length(p_versao) not between 1 and 1024 then return false; end if;
  select * into a from public.financeiro_arquivos_permanentes where titular=p_titular and sha256=p_sha256 for update;
  if not found then return false; end if;
  if a.fase='armazenado' then return a.versao=p_versao; end if;
  update public.financeiro_arquivos_permanentes set fase='armazenado',versao=p_versao
    where titular=p_titular and sha256=p_sha256;
  return true;
end; $$;
revoke all on function public.confirmar_financeiro_permanente(uuid,text,text) from public,anon,authenticated;
grant execute on function public.confirmar_financeiro_permanente(uuid,text,text) to service_role;

create table public.financeiro_conciliacao_vinculos (
  titular uuid not null,
  nota_hash text not null check (nota_hash ~ '^[a-f0-9]{64}$'),
  banco_hash text not null check (banco_hash ~ '^[a-f0-9]{64}$'),
  movimento_id uuid not null unique references public.movimentacoes(id) on delete restrict,
  data_nota date not null,
  data_extrato date not null,
  centavos bigint not null check (centavos between 1 and 999999999999),
  natureza text not null check (natureza in ('receita','despesa')),
  pagamento text not null check (pagamento in ('PIX','Transferência','Boleto','Cartão de débito','Outros')),
  nota_sha256 text not null check (nota_sha256 ~ '^[a-f0-9]{64}$'),
  extrato_sha256 text not null check (extrato_sha256 ~ '^[a-f0-9]{64}$'),
  criado_em timestamptz not null default now(),
  primary key (titular, nota_hash),
  unique (titular, banco_hash),
  foreign key (titular,nota_sha256) references public.financeiro_arquivos_permanentes(titular,sha256),
  foreign key (titular,extrato_sha256) references public.financeiro_arquivos_permanentes(titular,sha256)
);
alter table public.financeiro_conciliacao_vinculos enable row level security;
revoke all on public.financeiro_conciliacao_vinculos from public, anon, authenticated, service_role;
grant select, insert on public.financeiro_conciliacao_vinculos to service_role;

create function public.confirmar_conciliacao_integral(
  p_titular uuid,
  p_nota_hash text, p_banco_hash text,
  p_data_nota date, p_data_extrato date, p_centavos bigint, p_natureza text,
  p_categoria text, p_descricao text, p_pagamento text,
  p_nota_sha256 text, p_extrato_sha256 text
) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  v public.financeiro_conciliacao_vinculos%rowtype;
  v_id uuid;
begin
  if p_titular is null or p_nota_hash is null or p_nota_hash !~ '^[a-f0-9]{64}$'
    or p_banco_hash is null or p_banco_hash !~ '^[a-f0-9]{64}$'
    or p_nota_sha256 is null or p_nota_sha256 !~ '^[a-f0-9]{64}$'
    or p_extrato_sha256 is null or p_extrato_sha256 !~ '^[a-f0-9]{64}$'
    or p_data_nota is null or p_data_extrato is null
    or p_data_nota not between date '1900-01-01' and date '9998-12-31'
    or p_data_extrato not between date '1900-01-01' and date '9998-12-31'
    or abs(p_data_nota-p_data_extrato)>7
    or p_centavos is null or p_centavos not between 1 and 999999999999
    or p_natureza is null or p_natureza not in ('receita','despesa')
    or p_categoria is null or length(trim(p_categoria)) not between 1 and 150
    or p_descricao is null or length(trim(p_descricao)) not between 1 and 500
    or p_pagamento is null or p_pagamento not in ('PIX','Transferência','Boleto','Cartão de débito','Outros')
  then return jsonb_build_object('status','invalido'); end if;

  -- Evidências reais já verificadas por versão e hash no servidor.
  if not exists(select 1 from public.financeiro_arquivos_permanentes where titular=p_titular and sha256=p_nota_sha256 and tipo='nfe' and fase='armazenado')
     or not exists(select 1 from public.financeiro_arquivos_permanentes where titular=p_titular and sha256=p_extrato_sha256 and tipo='ofx' and fase='armazenado')
  then return jsonb_build_object('status','evidencia_pendente'); end if;
  -- Bloqueio curto, sem chamadas externas, para detectar inclusive escritores legados concorrentes.
  -- NOWAIT evita fila ou interrupção prolongada nos lançamentos existentes.
  begin
    lock table public.movimentacoes,public.financeiro_lancamentos in share row exclusive mode nowait;
  exception when lock_not_available then return jsonb_build_object('status','ocupado');
  end;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_titular::text, 20261222));
  select * into v from public.financeiro_conciliacao_vinculos
    where titular=p_titular and (nota_hash=p_nota_hash or banco_hash=p_banco_hash)
    order by nota_hash limit 1;
  if found then
    if v.nota_hash=p_nota_hash and v.banco_hash=p_banco_hash
      and v.data_nota=p_data_nota and v.data_extrato=p_data_extrato
      and v.centavos=p_centavos and v.natureza=p_natureza and v.pagamento=p_pagamento
      and exists (select 1 from public.movimentacoes m where m.id=v.movimento_id and m.user_id=p_titular
        and m.tipo=p_natureza and m.valor=p_centavos::numeric/100 and m.data_lancamento=p_data_nota
        and m.categoria=trim(p_categoria) and m.descricao=trim(p_descricao))
    then return jsonb_build_object('status','existente','movimento_id',v.movimento_id); end if;
    return jsonb_build_object('status','conflito');
  end if;

  -- Histórico sem chave fiscal/FITID não identifica com certeza uma duplicidade.
  -- Bloqueia coincidências de ambas as fontes e exige revisão humana.
  if exists (select 1 from public.financeiro_movimentos_unificados_view m
    where m.user_id=p_titular and m.tipo=p_natureza and m.valor=p_centavos::numeric/100
    and m.data between least(p_data_nota,p_data_extrato)-7 and greatest(p_data_nota,p_data_extrato)+7)
  then return jsonb_build_object('status','revisar_legado'); end if;

  insert into public.movimentacoes(user_id,descricao,tipo,valor,categoria,data_lancamento)
    values(p_titular,trim(p_descricao),p_natureza,p_centavos::numeric/100,trim(p_categoria),p_data_nota)
    returning id into v_id;
  insert into public.financeiro_conciliacao_vinculos(titular,nota_hash,banco_hash,movimento_id,data_nota,data_extrato,
    centavos,natureza,pagamento,nota_sha256,extrato_sha256)
    values(p_titular,p_nota_hash,p_banco_hash,v_id,p_data_nota,p_data_extrato,p_centavos,p_natureza,
      p_pagamento,p_nota_sha256,p_extrato_sha256);
  return jsonb_build_object('status','criado','movimento_id',v_id);
end;
$$;
revoke all on function public.confirmar_conciliacao_integral(uuid,text,text,date,date,bigint,text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.confirmar_conciliacao_integral(uuid,text,text,date,date,bigint,text,text,text,text,text,text) to service_role;
