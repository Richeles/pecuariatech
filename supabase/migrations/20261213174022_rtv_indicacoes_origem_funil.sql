-- RTV Referral Origin + Funnel
-- Additive migration. Does not execute during Preview; apply only after explicit production approval.
-- Signup attribution is optional: missing/invalid referral codes never block Auth signup.

begin;

alter table public.rtv_colaboradores
  add column if not exists codigo_indicacao text;

update public.rtv_colaboradores
set codigo_indicacao = 'PT-RTV-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))
where codigo_indicacao is null or btrim(codigo_indicacao) = '';

alter table public.rtv_colaboradores
  alter column codigo_indicacao
  set default ('PT-RTV-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)));

alter table public.rtv_colaboradores
  alter column codigo_indicacao set not null;

create unique index if not exists rtv_colaboradores_codigo_indicacao_uidx
  on public.rtv_colaboradores (codigo_indicacao);

comment on column public.rtv_colaboradores.codigo_indicacao is
  'Código permanente e único do link público de indicação deste RTV.';

create table if not exists public.rtv_indicacoes (
  id uuid primary key default gen_random_uuid(),
  produtor_user_id uuid not null unique references auth.users(id) on delete restrict,
  rtv_id uuid null references public.rtv_colaboradores(id) on delete restrict,
  codigo_indicacao text null,
  origem text not null
    check (origem in ('rtv_link', 'campanha_utm', 'direto_sem_utm', 'admin_manual')),
  vinculo_status text not null
    check (vinculo_status in ('vinculado', 'sem_rtv', 'codigo_invalido', 'carteira_preexistente')),
  etapa_funil text not null default 'novo_lead'
    check (etapa_funil in ('novo_lead', 'contato_iniciado', 'negociacao', 'convertido', 'perdido')),
  utm_source text null,
  utm_medium text null,
  utm_campaign text null,
  utm_content text null,
  utm_term text null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint rtv_indicacoes_vinculo_rtv_ck
    check (
      (vinculo_status in ('vinculado', 'carteira_preexistente') and rtv_id is not null)
      or (vinculo_status in ('sem_rtv', 'codigo_invalido') and rtv_id is null)
    )
);

create index if not exists rtv_indicacoes_rtv_funil_idx
  on public.rtv_indicacoes (rtv_id, etapa_funil, criado_em desc)
  where rtv_id is not null;

create index if not exists rtv_indicacoes_origem_data_idx
  on public.rtv_indicacoes (origem, criado_em desc);

alter table public.rtv_indicacoes enable row level security;
alter table public.rtv_indicacoes force row level security;

revoke all on table public.rtv_indicacoes from public, anon, authenticated;
grant select on table public.rtv_indicacoes to authenticated;
grant update (etapa_funil) on table public.rtv_indicacoes to authenticated;
grant all on table public.rtv_indicacoes to service_role;

drop policy if exists rtv_indicacoes_select_owner_or_master on public.rtv_indicacoes;
create policy rtv_indicacoes_select_owner_or_master
  on public.rtv_indicacoes
  for select
  to authenticated
  using (
    (select public.is_admin_master())
    or exists (
      select 1
      from public.rtv_colaboradores c
      where c.id = rtv_indicacoes.rtv_id
        and c.user_id = (select auth.uid())
        and c.ativo is true
    )
  );

drop policy if exists rtv_indicacoes_update_owner_or_master on public.rtv_indicacoes;
create policy rtv_indicacoes_update_owner_or_master
  on public.rtv_indicacoes
  for update
  to authenticated
  using (
    (select public.is_admin_master())
    or exists (
      select 1
      from public.rtv_colaboradores c
      where c.id = rtv_indicacoes.rtv_id
        and c.user_id = (select auth.uid())
        and c.ativo is true
    )
  )
  with check (
    -- Conversão nunca pode ser marcada manualmente via Data API.
    -- O trigger SECURITY DEFINER do pagamento aprovado atualiza a etapa
    -- pelo caminho interno da transação oficial do Mercado Pago.
    etapa_funil <> 'convertido'
    and (
      (select public.is_admin_master())
      or exists (
        select 1
        from public.rtv_colaboradores c
        where c.id = rtv_indicacoes.rtv_id
          and c.user_id = (select auth.uid())
          and c.ativo is true
      )
    )
  );

create or replace function public.rtv_indicacoes_set_atualizado_em()
returns trigger
language plpgsql
security invoker
set search_path to 'pg_catalog', 'public'
as $function$
begin
  new.atualizado_em := now();
  return new;
end;
$function$;

drop trigger if exists rtv_indicacoes_set_atualizado_em_trg on public.rtv_indicacoes;
create trigger rtv_indicacoes_set_atualizado_em_trg
before update on public.rtv_indicacoes
for each row
execute function public.rtv_indicacoes_set_atualizado_em();

-- Keep the existing signup hook: profile creation remains unchanged.
-- Attribution is an isolated, fail-open subtransaction so it cannot reject a normal signup.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_code text := nullif(left(upper(btrim(coalesce(v_meta ->> 'pecuariatech_rtv_ref', ''))), 64), '');
  v_utm_source text := nullif(left(btrim(coalesce(v_meta ->> 'pecuariatech_utm_source', '')), 120), '');
  v_utm_medium text := nullif(left(btrim(coalesce(v_meta ->> 'pecuariatech_utm_medium', '')), 120), '');
  v_utm_campaign text := nullif(left(btrim(coalesce(v_meta ->> 'pecuariatech_utm_campaign', '')), 160), '');
  v_utm_content text := nullif(left(btrim(coalesce(v_meta ->> 'pecuariatech_utm_content', '')), 160), '');
  v_utm_term text := nullif(left(btrim(coalesce(v_meta ->> 'pecuariatech_utm_term', '')), 160), '');
  v_rtv_id uuid;
  v_origem text;
  v_vinculo_status text;
begin
  insert into public.profiles (id)
  values (new.id)
  on conflict (id) do nothing;

  -- RTV invitations are collaborator accounts, not producer leads.
  if coalesce(v_meta ->> 'app_source', '') <> 'pecuariatech_rtv' then
    begin
      v_rtv_id := null;

      if v_code ~ '^PT-RTV-[A-F0-9]{12}$' then
        select c.id
          into v_rtv_id
        from public.rtv_colaboradores c
        where c.codigo_indicacao = v_code
          and c.ativo is true
        limit 1;
      end if;

      if v_rtv_id is not null then
        v_origem := 'rtv_link';

        if exists (
          select 1
          from public.rtv_carteira ca
          where ca.produtor_user_id = new.id
            and ca.status = 'ativa'
        ) then
          -- Never silently transfer an existing active portfolio.
          v_vinculo_status := 'carteira_preexistente';
        else
          begin
            insert into public.rtv_carteira (
              rtv_id,
              produtor_user_id,
              status,
              atribuido_por
            ) values (
              v_rtv_id,
              new.id,
              'ativa',
              null
            );

            v_vinculo_status := 'vinculado';
          exception
            when unique_violation then
              v_vinculo_status := 'carteira_preexistente';
          end;
        end if;
      else
        v_origem := case
          when v_utm_source is not null
            or v_utm_medium is not null
            or v_utm_campaign is not null
          then 'campanha_utm'
          else 'direto_sem_utm'
        end;

        v_vinculo_status := case
          when v_code is not null then 'codigo_invalido'
          else 'sem_rtv'
        end;
      end if;

      insert into public.rtv_indicacoes (
        produtor_user_id,
        rtv_id,
        codigo_indicacao,
        origem,
        vinculo_status,
        etapa_funil,
        utm_source,
        utm_medium,
        utm_campaign,
        utm_content,
        utm_term
      ) values (
        new.id,
        v_rtv_id,
        v_code,
        v_origem,
        v_vinculo_status,
        'novo_lead',
        v_utm_source,
        v_utm_medium,
        v_utm_campaign,
        v_utm_content,
        v_utm_term
      )
      on conflict (produtor_user_id) do nothing;

    exception
      when others then
        -- A falha de tracking nunca impede o cadastro do produtor.
        raise warning '[RTV_SIGNUP_ATTRIBUTION] attribution skipped; SQLSTATE=%', SQLSTATE;
    end;
  end if;

  return new;
exception
  when others then
    -- Preserve the legacy fail-open contract of handle_new_user().
    return new;
end;
$function$;

-- A conversão comercial só é confirmada pela notificação gerada pela RPC
-- oficial após a validação do pagamento. Atribuição administrativa isolada
-- não deve ser tratada como venda paga.
create or replace function public.rtv_indicacoes_marcar_conversao()
returns trigger
language plpgsql
security invoker
set search_path to 'pg_catalog', 'public'
as $function$
begin
  begin
    update public.rtv_indicacoes
    set etapa_funil = 'convertido'
    where produtor_user_id = new.produtor_user_id
      and rtv_id = new.rtv_id
      and vinculo_status = 'vinculado';
  exception
    when others then
      -- Tracking não pode bloquear a transação de pagamento/comissão.
      raise warning '[RTV_FUNNEL_CONVERSION] update skipped; SQLSTATE=%', SQLSTATE;
  end;

  return new;
end;
$function$;

drop trigger if exists rtv_indicacoes_conversao_trg on public.rtv_atribuicoes_vendas;
drop trigger if exists rtv_indicacoes_conversao_trg on public.rtv_notificacoes;
create trigger rtv_indicacoes_conversao_trg
after insert on public.rtv_notificacoes
for each row
when (new.tipo in ('venda_confirmada', 'pagamento_confirmado'))
execute function public.rtv_indicacoes_marcar_conversao();

-- Trigger functions are not public RPC endpoints. The database triggers execute
-- them internally; API roles do not need direct EXECUTE privileges.
revoke all on function public.rtv_indicacoes_set_atualizado_em() from public, anon, authenticated, service_role;
revoke all on function public.rtv_indicacoes_marcar_conversao() from public, anon, authenticated, service_role;

comment on table public.rtv_indicacoes is
  'Origem do cadastro, indicação RTV, parâmetros UTM e funil comercial. Não substitui rtv_carteira nem rtv_atribuicoes_vendas.';

commit;
