create table public.propriedades_pastagem (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  nome text not null,
  chave text generated always as (lower(btrim(nome))) stored,
  area_ha numeric not null check (area_ha > 0),
  unique (user_id, chave),
  unique (id, user_id)
);
alter table public.propriedades_pastagem enable row level security;
revoke all on public.propriedades_pastagem from public, anon, authenticated;
grant select, insert, update on public.propriedades_pastagem to service_role;

alter table public.pastagem add column propriedade_id uuid;
alter table public.pastagem add constraint pastagem_propriedade_titular_fk
  foreign key (propriedade_id, user_id) references public.propriedades_pastagem(id, user_id) on delete set null (propriedade_id);
create index on public.pastagem(propriedade_id, user_id);

create unique index if not exists engorda_id_user_uk on public.engorda(id, user_id);
create table public.lotacoes_pastagem (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  lote_id uuid not null,
  pastagem_id uuid not null,
  piquete_id uuid,
  entrada_em timestamptz not null default now(),
  saida_em timestamptz,
  foreign key (lote_id, user_id) references public.engorda(id, user_id) on delete cascade,
  foreign key (pastagem_id, user_id) references public.pastagem(id, user_id) on delete cascade,
  foreign key (piquete_id, pastagem_id, user_id) references public.piquetes(id, pastagem_id, user_id) on delete set null (piquete_id)
);
create unique index lotacoes_pastagem_ativas_uidx on public.lotacoes_pastagem(user_id, lote_id) where saida_em is null;
alter table public.lotacoes_pastagem enable row level security;
revoke all on public.lotacoes_pastagem from public, anon, authenticated;
grant select, insert, update on public.lotacoes_pastagem to service_role;

create function public.importar_mapa_pastagem(p_user_id uuid, p_registros jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  r record;
  v_propriedade uuid;
  v_pastagem uuid;
  v_piquete uuid;
  v_lote uuid;
  v_movimento public.lotacoes_pastagem%rowtype;
  v_propriedades uuid[] := '{}';
  v_pastagens uuid[] := '{}';
  v_piquetes uuid[] := '{}';
  v_lotes uuid[] := '{}';
  v_ativos integer;
begin
  if p_user_id is null or jsonb_typeof(p_registros) is distinct from 'array'
     or jsonb_array_length(p_registros) not between 1 and 2000 then
    raise exception using errcode='22023', message='O mapa deve conter entre 1 e 2.000 linhas.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('mapa-pastagem:' || p_user_id::text, 0));

  if exists (
    select 1 from jsonb_array_elements(p_registros) t(item)
    group by lower(btrim(item->>'propriedade')), lower(btrim(item->>'pastagem'))
    having count(distinct item->>'area_propriedade_ha') > 1
        or count(distinct item->>'area_pastagem_ha') > 1
        or count(distinct lower(btrim(item->>'tipo_pastagem'))) > 1
  ) or exists (
    select 1 from jsonb_array_elements(p_registros) t(item)
    group by lower(btrim(item->>'propriedade')), lower(btrim(item->>'pastagem')), item->>'numero_piquete'
    having count(distinct item->>'piquete') > 1 or count(distinct item->>'area_piquete_ha') > 1
  ) or exists (
    select 1 from jsonb_array_elements(p_registros) t(item)
    group by lower(btrim(item->>'propriedade'))
    having count(distinct item->>'area_propriedade_ha') > 1
  ) then
    raise exception using errcode='22023', message='Há áreas, tipos ou nomes conflitantes para a mesma divisão no arquivo.';
  end if;

  for r in
    select * from jsonb_to_recordset(p_registros) as x(
      propriedade text, area_propriedade_ha numeric, pastagem text, area_pastagem_ha numeric,
      tipo_pastagem text, piquete text, numero_piquete integer, area_piquete_ha numeric, lote text
    )
  loop
    if coalesce(length(btrim(r.propriedade)),0) not between 1 and 160
       or coalesce(length(btrim(r.pastagem)),0) not between 1 and 160
       or coalesce(length(btrim(r.tipo_pastagem)),0) not between 1 and 120
       or coalesce(r.area_propriedade_ha,0) <= 0 or coalesce(r.area_pastagem_ha,0) <= 0 then
      raise exception using errcode='22023', message='Informe propriedade, pastagem, tipo de pastagem e áreas positivas.';
    end if;
    if (r.piquete is not null or r.numero_piquete is not null or r.area_piquete_ha is not null)
       and (coalesce(length(btrim(r.piquete)),0) not between 1 and 120
        or coalesce(r.numero_piquete,0) <= 0 or coalesce(r.area_piquete_ha,0) <= 0) then
      raise exception using errcode='22023', message='Preencha nome, número e área positiva do piquete.';
    end if;

    insert into public.propriedades_pastagem(user_id,nome,area_ha)
    values(p_user_id,btrim(r.propriedade),r.area_propriedade_ha)
    on conflict(user_id,chave) do update set nome=excluded.nome,area_ha=excluded.area_ha
    returning id into v_propriedade;
    v_propriedades := pg_catalog.array_append(v_propriedades,v_propriedade);

    select (array_agg(id))[1], count(*) into v_pastagem,v_ativos from public.pastagem
    where user_id=p_user_id and propriedade_id=v_propriedade and lower(btrim(nome))=lower(btrim(r.pastagem));
    if v_ativos=0 then
      select (array_agg(id))[1], count(*) into v_pastagem,v_ativos from public.pastagem
      where user_id=p_user_id and propriedade_id is null and lower(btrim(nome))=lower(btrim(r.pastagem));
    end if;
    if v_ativos>1 then
      raise exception using errcode='22023', message='Há pastagens com nomes iguais. Identifique cada área antes de importar.';
    elsif v_pastagem is null then
      insert into public.pastagem(user_id,nome,area,tipo_forragem,propriedade_id)
      values(p_user_id,btrim(r.pastagem),r.area_pastagem_ha,btrim(r.tipo_pastagem),v_propriedade)
      returning id into v_pastagem;
    else
      update public.pastagem set propriedade_id=v_propriedade,area=r.area_pastagem_ha,tipo_forragem=btrim(r.tipo_pastagem)
      where id=v_pastagem and user_id=p_user_id;
    end if;
    v_pastagens := pg_catalog.array_append(v_pastagens,v_pastagem);

    v_piquete := null;
    if r.numero_piquete is not null then
      insert into public.piquetes(user_id,pastagem_id,numero,nome,area_ha,tipo_pasto,status)
      values(p_user_id,v_pastagem,r.numero_piquete,btrim(r.piquete),r.area_piquete_ha,btrim(r.tipo_pastagem),'disponivel')
      on conflict(pastagem_id,numero) where pastagem_id is not null and numero is not null
      do update set nome=excluded.nome,area_ha=excluded.area_ha,tipo_pasto=excluded.tipo_pasto
      returning id into v_piquete;
      v_piquetes := pg_catalog.array_append(v_piquetes,v_piquete);
    end if;

    if nullif(btrim(r.lote),'') is not null then
      select (array_agg(id))[1], count(*) into v_lote,v_ativos from public.engorda
      where user_id=p_user_id and lower(btrim(lote))=lower(btrim(r.lote)) and (data_fim is null or data_fim >= current_date);
      if v_ativos<>1 then
        raise exception using errcode='22023', message='Cada lote informado deve corresponder a um único lote de Engorda ativo da conta.';
      end if;
      if v_lote=any(v_lotes) then
        raise exception using errcode='22023', message='Informe cada lote em apenas uma linha do mapa.';
      end if;
      v_lotes := pg_catalog.array_append(v_lotes,v_lote);
      select * into v_movimento from public.lotacoes_pastagem
      where user_id=p_user_id and lote_id=v_lote and saida_em is null for update;
      if not found or v_movimento.pastagem_id<>v_pastagem or v_movimento.piquete_id is distinct from v_piquete then
        update public.lotacoes_pastagem set saida_em=pg_catalog.now() where id=v_movimento.id and user_id=p_user_id;
        insert into public.lotacoes_pastagem(user_id,lote_id,pastagem_id,piquete_id)
        values(p_user_id,v_lote,v_pastagem,v_piquete);
      end if;
    end if;
  end loop;

  if exists (
    select 1 from public.pastagem p join public.propriedades_pastagem faz on p.propriedade_id=faz.id and p.user_id=faz.user_id
    where p.user_id=p_user_id and faz.id=any(v_propriedades)
    group by faz.id,faz.area_ha having sum(p.area::numeric)>faz.area_ha
  ) or exists (
    select 1 from public.piquetes q join public.pastagem p on q.pastagem_id=p.id and q.user_id=p.user_id
    where p.user_id=p_user_id and p.id=any(v_pastagens)
    group by p.id,p.area having sum(q.area_ha::numeric)>p.area::numeric
  ) then
    raise exception using errcode='22023', message='A soma das subdivisões ultrapassa a área da propriedade ou da pastagem.';
  end if;

  return jsonb_build_object('propriedades', (select count(distinct id) from unnest(v_propriedades) as id),
    'pastagens',(select count(distinct id) from unnest(v_pastagens) as id),
    'piquetes',(select count(distinct id) from unnest(v_piquetes) as id),'lotes',cardinality(v_lotes));
end;
$$;
revoke execute on function public.importar_mapa_pastagem(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.importar_mapa_pastagem(uuid,jsonb) to service_role;
