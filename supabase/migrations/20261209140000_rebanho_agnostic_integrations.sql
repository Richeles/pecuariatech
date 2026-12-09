-- PecuariaTech — integração agnóstica de leitores RFID, coleiras e sensores.
-- Migration aditiva. Não altera registros legados nem habilita escrita pública.

create table if not exists public.rebanho_integracoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  nome text not null,
  provedor text not null default 'generic',
  status text not null default 'active'
    check (status in ('active', 'paused', 'revoked')),
  token_hash text not null unique,
  field_map jsonb not null default '{}'::jsonb
    check (jsonb_typeof(field_map) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz,
  constraint rebanho_integracoes_nome_length
    check (char_length(nome) between 2 and 100),
  constraint rebanho_integracoes_provedor_length
    check (char_length(provedor) between 2 and 80)
);

create index if not exists idx_rebanho_integracoes_user_status
  on public.rebanho_integracoes (user_id, status);

create unique index if not exists idx_rebanho_integracoes_id_user
  on public.rebanho_integracoes (id, user_id);

-- Chave composta permite que o banco impeça pareamento entre titulares,
-- inclusive em operações que não passem pela API da aplicação.
create unique index if not exists idx_animais_id_user_id
  on public.animais (id, user_id);

create table if not exists public.rebanho_integracao_animais (
  id uuid primary key default gen_random_uuid(),
  integration_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  animal_id uuid not null,
  external_animal_id text not null,
  chip_rfid text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint rebanho_integracao_animais_integration_owner_fk
    foreign key (integration_id, user_id)
    references public.rebanho_integracoes (id, user_id)
    on delete cascade,
  constraint rebanho_integracao_animais_animal_owner_fk
    foreign key (animal_id, user_id)
    references public.animais (id, user_id)
    on delete cascade,
  constraint rebanho_integracao_animais_external_unique
    unique (integration_id, external_animal_id),
  constraint rebanho_integracao_animais_chip_unique
    unique (integration_id, chip_rfid),
  constraint rebanho_integracao_animais_external_length
    check (char_length(external_animal_id) between 1 and 180),
  constraint rebanho_integracao_animais_chip_length
    check (chip_rfid is null or char_length(chip_rfid) between 1 and 180)
);

create index if not exists idx_rebanho_integracao_animais_owner_animal
  on public.rebanho_integracao_animais (user_id, animal_id);

alter table public.rebanho_integracoes enable row level security;
alter table public.rebanho_integracao_animais enable row level security;

drop policy if exists rebanho_integracoes_owner_all
  on public.rebanho_integracoes;
create policy rebanho_integracoes_owner_all
  on public.rebanho_integracoes
  for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists rebanho_integracao_animais_owner_all
  on public.rebanho_integracao_animais;
create policy rebanho_integracao_animais_owner_all
  on public.rebanho_integracao_animais
  for all
  to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.rebanho_integracoes integration
      where integration.id = integration_id
        and integration.user_id = (select auth.uid())
    )
    and exists (
      select 1
      from public.animais animal
      where animal.id = animal_id
        and animal.user_id = (select auth.uid())
    )
  )
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.rebanho_integracoes integration
      where integration.id = integration_id
        and integration.user_id = (select auth.uid())
    )
    and exists (
      select 1
      from public.animais animal
      where animal.id = animal_id
        and animal.user_id = (select auth.uid())
    )
  );

-- Toda a administração passa pelo gateway autenticado da aplicação.
-- Não expor token_hash nem permitir escrita direta por clientes Supabase.
revoke all on public.rebanho_integracoes from public, anon, authenticated;
revoke all on public.rebanho_integracao_animais from public, anon, authenticated;
grant all on public.rebanho_integracoes to service_role;
grant all on public.rebanho_integracao_animais to service_role;

-- Associa cada evento recebido ao conector que o originou e permite
-- deduplicação por event_id sem tocar nas linhas de telemetria antigas.
alter table public.animal_dados
  add column if not exists integration_id uuid
    references public.rebanho_integracoes(id) on delete set null,
  add column if not exists external_event_id text;

create unique index if not exists uq_animal_dados_integration_event
  on public.animal_dados (integration_id, external_event_id)
  where integration_id is not null and external_event_id is not null;

create index if not exists idx_animal_dados_integration_reading
  on public.animal_dados (integration_id, leitura_em desc);
