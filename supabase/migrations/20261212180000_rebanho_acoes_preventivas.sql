-- NURA Rebanho — ações preventivas rastreáveis.
-- Migration aditiva: não altera tabelas, views ou registros operacionais existentes.
-- O acesso é exclusivamente server-side pela Service Role após sessão, titularidade e Plan Gate.

create table if not exists public.rebanho_acoes_preventivas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  animal_id uuid null references public.animais(id) on delete set null,

  alert_id text not null,
  alert_title text not null,
  alert_message text not null,
  alert_level text not null
    check (alert_level in ('info', 'attention', 'critical')),
  alert_source text not null default 'nura_rebanho'
    check (alert_source = 'nura_rebanho'),
  rule_id text null,
  rule_version text null,
  alert_snapshot jsonb not null default '{}'::jsonb
    check (jsonb_typeof(alert_snapshot) = 'object'),

  titulo text not null,
  descricao text not null,
  responsavel text not null,
  prazo date null,
  prioridade text not null default 'normal'
    check (prioridade in ('baixa', 'normal', 'alta', 'critica')),
  status text not null default 'pendente'
    check (status in ('pendente', 'em_andamento', 'concluida', 'cancelada')),

  conclusao_observacao text null,
  evidencia_texto text null,
  evidencia_url text null,

  historico jsonb not null default '[]'::jsonb
    check (jsonb_typeof(historico) = 'array'),

  started_at timestamptz null,
  completed_at timestamptz null,
  cancelled_at timestamptz null,

  created_by uuid not null references auth.users(id),
  updated_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_rebanho_acoes_user_status_prazo
  on public.rebanho_acoes_preventivas (user_id, status, prazo);

create index if not exists idx_rebanho_acoes_user_created
  on public.rebanho_acoes_preventivas (user_id, created_at desc);

create index if not exists idx_rebanho_acoes_animal
  on public.rebanho_acoes_preventivas (animal_id)
  where animal_id is not null;

alter table public.rebanho_acoes_preventivas enable row level security;
alter table public.rebanho_acoes_preventivas force row level security;

revoke all on table public.rebanho_acoes_preventivas from public, anon, authenticated;
grant select, insert, update, delete on table public.rebanho_acoes_preventivas to service_role;

comment on table public.rebanho_acoes_preventivas is
  'Plano de ações preventivas da NURA Rebanho. Não representa tratamento ou procedimento veterinário realizado.';
