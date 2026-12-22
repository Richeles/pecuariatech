-- SOMENTE HOMOLOGAÇÃO ISOLADA. Não é migration nem está ligado a nenhuma API.
-- Contrato candidato: um vínculo integral NF-e/OFX, uma movimentação existente.
-- Tokens SHA-256 devem ser derivados e validados pelo servidor após conferir
-- titularidade, evidência B2 versionada e identidade estável (não o hash do arquivo OFX).
-- Nenhum CPF, chave NF-e bruta, FITID, conta, URL assinada ou XML nesta tabela.
create table public.financeiro_conciliacao_vinculos (
  titular uuid not null,
  nota_hash text not null check (nota_hash ~ '^[a-f0-9]{64}$'),
  banco_hash text not null check (banco_hash ~ '^[a-f0-9]{64}$'),
  movimento_id uuid not null unique references public.movimentacoes(id) on delete restrict,
  data_nota date not null,
  data_extrato date not null,
  centavos bigint not null check (centavos between 1 and 999999999999),
  natureza text not null check (natureza in ('receita','despesa')),
  pagamento text not null check (pagamento in ('PIX','Transferência','Boleto','Cartão de crédito','Cartão de débito','Outros')),
  nota_sha256 text not null check (nota_sha256 ~ '^[a-f0-9]{64}$'),
  extrato_sha256 text not null check (extrato_sha256 ~ '^[a-f0-9]{64}$'),
  criado_em timestamptz not null default now(),
  primary key (titular, nota_hash),
  unique (titular, banco_hash)
);
alter table public.financeiro_conciliacao_vinculos enable row level security;
revoke all on public.financeiro_conciliacao_vinculos from public, anon, authenticated;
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
    or p_pagamento is null or p_pagamento not in ('PIX','Transferência','Boleto','Cartão de crédito','Cartão de débito','Outros')
  then return jsonb_build_object('status','invalido'); end if;

  -- Serializa o novo contrato por titular. Não serializa escritores legados:
  -- é proibido publicar enquanto estes puderem gravar duplicidades sem a mesma identidade.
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
