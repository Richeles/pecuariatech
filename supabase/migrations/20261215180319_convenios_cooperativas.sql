create table public.cooperativa_pacotes (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(nome) between 2 and 120),
  operador_id uuid not null references auth.users(id),
  criado_por uuid not null references auth.users(id),
  vagas numeric check (vagas > 0 and vagas < 'Infinity'::numeric and vagas = trunc(vagas)),
  meses integer not null check (meses in (6, 12)),
  desconto integer not null check (desconto between 0 and 100),
  preco_base_centavos integer not null check (preco_base_centavos > 0),
  preco_base_negociado boolean not null default false,
  preco_vaga_centavos integer not null check (preco_vaga_centavos >= 0),
  total_centavos numeric generated always as (preco_vaga_centavos::numeric * coalesce(vagas, 1)) stored,
  meio_pagamento text not null check (meio_pagamento in ('mercadopago', 'banco', 'gratuidade')),
  pagamento_referencia text,
  pago_em timestamptz,
  pagamento_direto_forma text check (pagamento_direto_forma in ('dinheiro', 'pix', 'transferencia')),
  pagamento_direto_confirmado_por uuid references auth.users(id),
  gratuidade_liberada_em timestamptz,
  gratuidade_liberada_por uuid references auth.users(id),
  expira_em timestamptz,
  suspenso_em timestamptz,
  checkout_iniciado_em timestamptz,
  checkout_url text,
  criado_em timestamptz not null default now(),
  unique (meio_pagamento, pagamento_referencia),
  check (vagas is not null or meio_pagamento = 'gratuidade' or preco_base_negociado),
  check ((meio_pagamento = 'gratuidade' and desconto = 100 and preco_vaga_centavos = 0) or
         (meio_pagamento <> 'gratuidade' and desconto < 100 and preco_vaga_centavos > 0)),
  check ((pagamento_direto_forma is null and pagamento_direto_confirmado_por is null) or
         (meio_pagamento = 'banco' and pago_em is not null and
          pagamento_direto_forma is not null and pagamento_direto_confirmado_por is not null)),
  check (
    (expira_em is null and pago_em is null and pagamento_referencia is null and
     gratuidade_liberada_em is null and gratuidade_liberada_por is null) or
    (meio_pagamento <> 'gratuidade' and pago_em is not null and pagamento_referencia is not null and
     expira_em is not null and expira_em > pago_em and
     gratuidade_liberada_em is null and gratuidade_liberada_por is null) or
    (meio_pagamento = 'gratuidade' and pago_em is null and pagamento_referencia is null and
     gratuidade_liberada_em is not null and gratuidade_liberada_por is not null and
     expira_em is not null and expira_em > gratuidade_liberada_em)
  )
);

create index cooperativa_pacotes_operador_idx on public.cooperativa_pacotes (operador_id, criado_em desc);

create table public.cooperativa_pagamentos_revertidos (
  pacote_id uuid not null references public.cooperativa_pacotes(id),
  referencia text not null,
  revertido_em timestamptz not null default now(),
  primary key (pacote_id, referencia)
);

create table public.cooperativa_convites (
  id uuid primary key default gen_random_uuid(),
  pacote_id uuid not null references public.cooperativa_pacotes(id),
  email text not null check (length(email) between 3 and 254 and email = lower(btrim(email))),
  criado_em timestamptz not null default now(),
  resgatado_por uuid references auth.users(id),
  resgatado_em timestamptz,
  revogado_em timestamptz,
  acompanhamento_autorizado_em timestamptz,
  check (acompanhamento_autorizado_em is null or resgatado_em is not null),
  check ((resgatado_por is null) = (resgatado_em is null)),
  check (revogado_em is null or resgatado_em is null),
  unique (pacote_id, resgatado_por)
);

create unique index cooperativa_convite_email_idx on public.cooperativa_convites (pacote_id, email)
  where revogado_em is null;
create index cooperativa_convite_titular_idx on public.cooperativa_convites (resgatado_por)
  where resgatado_por is not null;
create index cooperativa_convite_pacote_idx on public.cooperativa_convites (pacote_id, criado_em);

alter table public.cooperativa_pacotes enable row level security;
alter table public.cooperativa_convites enable row level security;
alter table public.cooperativa_pagamentos_revertidos enable row level security;
revoke all on public.cooperativa_pacotes, public.cooperativa_convites, public.cooperativa_pagamentos_revertidos from public, anon, authenticated;
grant select, insert, update on public.cooperativa_pacotes to service_role;
grant select on public.cooperativa_convites to service_role;
grant select, insert on public.cooperativa_pagamentos_revertidos to service_role;

create function public.cooperativa_criar_pacote(
  p_nome text, p_email text, p_admin uuid, p_vagas numeric,
  p_meses integer, p_desconto integer, p_meio text, p_preco_base_centavos integer default null
) returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  operador uuid;
  base integer;
  preco integer;
  pacote uuid;
begin
  select id into operador from auth.users where lower(email) = lower(btrim(p_email))
    and email_confirmed_at is not null;
  if operador is null then
    raise exception using message = 'operador_sem_conta_confirmada', errcode = 'P0001';
  end if;

  if p_meses is null or p_meses not in (6, 12) or p_desconto is null or
     p_meio is null or p_meio not in ('mercadopago', 'banco', 'gratuidade') or
     (p_meio = 'gratuidade' and p_desconto <> 100) or
     (p_meio <> 'gratuidade' and p_desconto not between 0 and 99) then
    raise exception using message = 'pacote_invalido', errcode = 'P0001';
  end if;

  if p_preco_base_centavos is not null then
    base := p_preco_base_centavos;
  else
    select round(preco_anual::numeric * 100 * p_meses / 12)::integer into strict base
      from public.planos_precos where plano_codigo = 'premium_dominus' and ativo and preco_anual > 0;
  end if;
  preco := round(base::numeric * (100 - p_desconto) / 100)::integer;
  if (p_vagas is not null and not (p_vagas > 0 and p_vagas < 'Infinity'::numeric and p_vagas = trunc(p_vagas)))
     or (p_meio <> 'gratuidade' and (preco <= 0 or (p_vagas is null and p_preco_base_centavos is null))) then
    raise exception using message = 'total_pacote_invalido', errcode = 'P0001';
  end if;

  insert into public.cooperativa_pacotes (
    nome, operador_id, criado_por, vagas, meses, desconto, preco_base_centavos, preco_base_negociado, preco_vaga_centavos, meio_pagamento
  ) values (
    btrim(p_nome), operador, p_admin, p_vagas, p_meses, p_desconto, base, p_preco_base_centavos is not null, preco, p_meio
  ) returning id into pacote;
  return pacote;
end;
$$;

create function public.cooperativa_confirmar_pagamento(
  p_pacote uuid, p_meio text, p_referencia text, p_total_centavos numeric
) returns boolean
language plpgsql
security invoker set search_path = ''
as $$
declare
  pacote public.cooperativa_pacotes;
  instante timestamptz := now();
begin
  select * into pacote from public.cooperativa_pacotes where id = p_pacote for update;
  if pacote.id is null or p_meio is distinct from pacote.meio_pagamento or p_meio not in ('mercadopago', 'banco')
     or p_total_centavos is distinct from pacote.total_centavos
     or p_referencia is null or length(btrim(p_referencia)) not between 3 and 128 then
    return false;
  end if;
  if pacote.suspenso_em is not null then return false; end if;
  if p_meio = 'mercadopago' and pacote.checkout_iniciado_em is null then return false; end if;
  if p_meio = 'mercadopago' and exists (
    select 1 from public.cooperativa_pagamentos_revertidos r
    where r.pacote_id = p_pacote and r.referencia = btrim(p_referencia)
  ) then return false; end if;
  if pacote.pago_em is not null then
    return pacote.pagamento_referencia = btrim(p_referencia);
  end if;

  update public.cooperativa_pacotes
     set pagamento_referencia = btrim(p_referencia),
         pago_em = instante,
         expira_em = instante + make_interval(months => pacote.meses)
   where id = pacote.id;
  return true;
exception when unique_violation then
  return false;
end;
$$;

create function public.cooperativa_confirmar_recebimento_direto(
  p_pacote uuid, p_admin uuid, p_forma text, p_referencia text, p_total_centavos numeric
) returns boolean
language plpgsql
security invoker set search_path = ''
as $$
declare
  pacote public.cooperativa_pacotes;
  referencia text := nullif(btrim(p_referencia), '');
begin
  if p_admin is null or p_forma is null or p_forma not in ('dinheiro', 'pix', 'transferencia') then
    return false;
  end if;
  if p_forma = 'dinheiro' and referencia is null then
    referencia := 'DINHEIRO-' || p_pacote::text;
  end if;

  select * into pacote from public.cooperativa_pacotes where id = p_pacote for update;
  if pacote.id is null or pacote.meio_pagamento <> 'banco' or pacote.suspenso_em is not null or
     p_total_centavos is distinct from pacote.total_centavos or
     referencia is null or length(referencia) not between 3 and 128 then
    return false;
  end if;
  if pacote.pago_em is not null then
    return pacote.pagamento_direto_forma is not distinct from p_forma and
           pacote.pagamento_referencia = referencia;
  end if;

  if not public.cooperativa_confirmar_pagamento(p_pacote, 'banco', referencia, p_total_centavos) then
    return false;
  end if;
  update public.cooperativa_pacotes
    set pagamento_direto_forma = p_forma, pagamento_direto_confirmado_por = p_admin
    where id = p_pacote;
  return true;
end;
$$;

create function public.cooperativa_liberar_gratuidade(p_pacote uuid, p_admin uuid)
returns boolean
language plpgsql
security invoker set search_path = ''
as $$
declare
  pacote public.cooperativa_pacotes;
  instante timestamptz := now();
begin
  select * into pacote from public.cooperativa_pacotes where id = p_pacote for update;
  if p_admin is null or pacote.id is null or pacote.meio_pagamento <> 'gratuidade' or
     pacote.suspenso_em is not null then
    return false;
  end if;
  if pacote.gratuidade_liberada_em is not null then return true; end if;

  update public.cooperativa_pacotes
    set gratuidade_liberada_em = instante,
        gratuidade_liberada_por = p_admin,
        expira_em = instante + make_interval(months => pacote.meses)
    where id = p_pacote;
  return true;
end;
$$;

create function public.cooperativa_reverter_pagamento(
  p_pacote uuid, p_referencia text, p_total_centavos numeric
) returns boolean
language plpgsql
security invoker set search_path = ''
as $$
declare
  pacote public.cooperativa_pacotes;
begin
  select * into pacote from public.cooperativa_pacotes where id = p_pacote for update;
  if pacote.id is null or pacote.meio_pagamento <> 'mercadopago' or
     p_total_centavos is distinct from pacote.total_centavos or
     p_referencia is null or p_referencia !~ '^[0-9]{1,40}$' then
    return false;
  end if;

  insert into public.cooperativa_pagamentos_revertidos (pacote_id, referencia)
    values (pacote.id, p_referencia) on conflict do nothing;

  if pacote.pagamento_referencia = p_referencia and pacote.suspenso_em is null then
    update public.cooperativa_pacotes set suspenso_em = now() where id = pacote.id;
  end if;
  return true;
end;
$$;

create function public.cooperativa_gerar_convites(p_pacote uuid, p_operador uuid, p_emails text[])
returns integer
language plpgsql
security definer set search_path = ''
as $$
declare
  pacote public.cooperativa_pacotes;
  novos text[];
begin
  select * into pacote from public.cooperativa_pacotes
    where id = p_pacote and operador_id = p_operador for update;
  if pacote.id is null then
    raise exception using message = 'pacote_indisponivel', errcode = 'P0001';
  end if;
  if pacote.expira_em is null or pacote.expira_em <= now() or pacote.suspenso_em is not null then
    raise exception using message = 'pacote_inativo', errcode = 'P0001';
  end if;

  if coalesce(cardinality(p_emails), 0) not between 1 and 1000 then
    raise exception using message = 'convites_invalidos', errcode = 'P0001';
  end if;

  select array(select distinct lower(btrim(e)) from unnest(p_emails) as e
    where not exists (select 1 from public.cooperativa_convites c
      where c.pacote_id = pacote.id and c.email = lower(btrim(e)) and c.revogado_em is null)) into novos;

  if pacote.vagas is not null
     and (select count(*) from public.cooperativa_convites where pacote_id = pacote.id and revogado_em is null)
       + cardinality(novos) > pacote.vagas then
    raise exception using message = 'vagas_esgotadas', errcode = 'P0001';
  end if;

  insert into public.cooperativa_convites (pacote_id, email)
    select pacote.id, e from unnest(novos) as e;
  return cardinality(novos);
end;
$$;

create function public.cooperativa_revogar_convite(p_codigo uuid, p_operador uuid)
returns boolean
language plpgsql
security definer set search_path = ''
as $$
declare
  pacote uuid;
begin
  select p.id into pacote
    from public.cooperativa_pacotes p join public.cooperativa_convites c on c.pacote_id = p.id
    where c.id = p_codigo and p.operador_id = p_operador for update of p;
  if pacote is null then return false; end if;
  update public.cooperativa_convites set revogado_em = now()
    where id = p_codigo and pacote_id = pacote and revogado_em is null and resgatado_em is null;
  return found;
end;
$$;

create function public.cooperativa_resgatar_convite(p_codigo uuid, p_usuario uuid)
returns boolean
language plpgsql
security definer set search_path = ''
as $$
declare
  pacote public.cooperativa_pacotes;
  convite public.cooperativa_convites;
begin
  select p.* into pacote from public.cooperativa_pacotes p
    join public.cooperativa_convites c on c.pacote_id = p.id
    where c.id = p_codigo for update of p;
  if pacote.id is null or pacote.expira_em is null or pacote.expira_em <= now() or pacote.suspenso_em is not null then
    return false;
  end if;

  select c.* into convite from public.cooperativa_convites c
    join auth.users u on u.id = p_usuario and lower(u.email) = c.email and u.email_confirmed_at is not null
    where c.id = p_codigo and c.revogado_em is null for update of c;
  if convite.id is null then return false; end if;
  if convite.resgatado_por is not null then return convite.resgatado_por = p_usuario; end if;

  update public.cooperativa_convites set resgatado_por = p_usuario, resgatado_em = now()
    where id = convite.id;
  return true;
exception when unique_violation then
  return false;
end;
$$;

create function public.cooperativa_vigencia(p_usuario uuid) returns timestamptz
language sql stable security invoker set search_path = ''
as $$
  select max(p.expira_em)
  from public.cooperativa_convites c
  join public.cooperativa_pacotes p on p.id = c.pacote_id
  where c.resgatado_por = p_usuario and c.revogado_em is null and p.expira_em > now() and p.suspenso_em is null;
$$;

create function public.cooperativa_autorizar_acompanhamento(p_codigo uuid, p_usuario uuid, p_autorizar boolean)
returns boolean
language plpgsql
security definer set search_path = ''
as $$
begin
  if p_autorizar is null then return false; end if;
  update public.cooperativa_convites
  set acompanhamento_autorizado_em = case
    when p_autorizar then coalesce(acompanhamento_autorizado_em, now())
    else null
  end
  where id = p_codigo and resgatado_por = p_usuario and revogado_em is null;
  return found;
end;
$$;

create function public.cooperativa_acompanhamento(p_pacote uuid, p_operador uuid)
returns text
language plpgsql stable
security invoker set search_path = ''
as $$
declare
  fim date := date_trunc('month', now() at time zone 'America/Sao_Paulo')::date;
  inicio date := (fim - interval '1 month')::date;
  titulares bigint;
  movimentados bigint;
begin
  if not exists (
    select 1 from public.cooperativa_pacotes
    where id = p_pacote and operador_id = p_operador and suspenso_em is null and expira_em > now()
  ) then return null; end if;

  select count(*), count(*) filter (where exists (
    select 1
    from public.animal_piquete_historico h
    where h.user_id = c.resgatado_por
      and ((h.data_entrada >= inicio and h.data_entrada < fim)
        or (h.data_saida >= inicio and h.data_saida < fim))
  ))
  into titulares, movimentados
  from public.cooperativa_convites c
  where c.pacote_id = p_pacote and c.revogado_em is null
    and c.resgatado_em < (inicio::timestamp at time zone 'America/Sao_Paulo')
    and c.acompanhamento_autorizado_em < (inicio::timestamp at time zone 'America/Sao_Paulo');

  return case
    when titulares < 5 then 'insuficiente'
    when movimentados::numeric / titulares < 0.25 then 'abaixo_25'
    when movimentados::numeric / titulares < 0.50 then 'de_25_a_49'
    when movimentados::numeric / titulares < 0.75 then 'de_50_a_74'
    else 'de_75_a_100'
  end;
end;
$$;

create function public.cooperativa_receita_checkout(p_inicio date default null, p_fim date default null)
returns jsonb
language sql stable
security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'pacotes_confirmados', count(*),
    'total_centavos', coalesce(sum(total_centavos), 0)::text
  )
  from public.cooperativa_pacotes
  where meio_pagamento = 'mercadopago'
    and checkout_iniciado_em is not null and pago_em is not null
    and pagamento_referencia is not null and suspenso_em is null and total_centavos > 0
    and (p_inicio is null or pago_em >= (p_inicio::timestamp at time zone 'America/Sao_Paulo'))
    and (p_fim is null or pago_em < (p_fim::timestamp at time zone 'America/Sao_Paulo'));
$$;

revoke execute on function public.cooperativa_criar_pacote(text,text,uuid,numeric,integer,integer,text,integer),
  public.cooperativa_confirmar_pagamento(uuid,text,text,numeric),
  public.cooperativa_confirmar_recebimento_direto(uuid,uuid,text,text,numeric),
  public.cooperativa_liberar_gratuidade(uuid,uuid),
  public.cooperativa_reverter_pagamento(uuid,text,numeric),
  public.cooperativa_gerar_convites(uuid,uuid,text[]),
  public.cooperativa_revogar_convite(uuid,uuid),
  public.cooperativa_resgatar_convite(uuid,uuid),
  public.cooperativa_vigencia(uuid),
  public.cooperativa_autorizar_acompanhamento(uuid,uuid,boolean),
  public.cooperativa_acompanhamento(uuid,uuid),
  public.cooperativa_receita_checkout(date,date)
  from public, anon, authenticated;

grant execute on function public.cooperativa_criar_pacote(text,text,uuid,numeric,integer,integer,text,integer),
  public.cooperativa_confirmar_pagamento(uuid,text,text,numeric),
  public.cooperativa_confirmar_recebimento_direto(uuid,uuid,text,text,numeric),
  public.cooperativa_liberar_gratuidade(uuid,uuid),
  public.cooperativa_reverter_pagamento(uuid,text,numeric),
  public.cooperativa_gerar_convites(uuid,uuid,text[]),
  public.cooperativa_revogar_convite(uuid,uuid),
  public.cooperativa_resgatar_convite(uuid,uuid),
  public.cooperativa_vigencia(uuid),
  public.cooperativa_autorizar_acompanhamento(uuid,uuid,boolean),
  public.cooperativa_acompanhamento(uuid,uuid),
  public.cooperativa_receita_checkout(date,date)
  to service_role;
