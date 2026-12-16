create table if not exists public.engorda_apuracao_carcacas (
  user_id uuid not null,
  engorda_id uuid not null,
  data_abate date not null,
  frigorifico text not null check (length(btrim(frigorifico)) between 1 and 120),
  referencia text not null check (length(btrim(referencia)) between 1 and 120),
  fazenda_total integer not null check (fazenda_total between 1 and 1000000),
  descarte_fazenda integer not null check (descarte_fazenda between 0 and fazenda_total),
  recebidos integer not null check (recebidos between 1 and 1000000),
  descarte_frigorifico integer not null check (descarte_frigorifico >= 0 and descarte_frigorifico < recebidos),
  peso_saida_fazenda_kg numeric(12,3) check (peso_saida_fazenda_kg > 0 and peso_saida_fazenda_kg < 1000000000),
  peso_recepcao_kg numeric(12,3) check (peso_recepcao_kg > 0 and peso_recepcao_kg < 1000000000),
  peso_vivo_kg numeric(12,3) not null check (peso_vivo_kg > 0 and peso_vivo_kg < 1000000000),
  carcaca_kg numeric(12,3) not null check (carcaca_kg > 0 and carcaca_kg <= peso_vivo_kg),
  valor_liquido_brl numeric(11,2) check (valor_liquido_brl >= 0 and valor_liquido_brl < 1000000000),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, engorda_id),
  foreign key (engorda_id, user_id) references public.engorda (id, user_id) on delete cascade
);

alter table public.engorda_apuracao_carcacas enable row level security;
revoke all on public.engorda_apuracao_carcacas from public, anon, authenticated;
grant select, insert, update on public.engorda_apuracao_carcacas to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('engorda-carcacas-privado', 'engorda-carcacas-privado', false, 2097152, array['image/jpeg'])
on conflict (id) do nothing;
