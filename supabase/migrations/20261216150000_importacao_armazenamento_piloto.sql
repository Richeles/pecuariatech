create table public.importacao_armazenamento_piloto (
  id uuid primary key,
  titular uuid not null,
  bytes bigint not null check (bytes between 1 and 3000000000),
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  fase text not null default 'reservado' check (
    fase in ('reservado', 'enviando', 'finalizando', 'armazenado', 'cancelando', 'excluindo', 'liberado')
  ),
  upload_id text,
  versao text,
  criado_em timestamptz not null default now(),
  check (fase not in ('enviando', 'finalizando') or upload_id is not null),
  check (fase not in ('armazenado', 'excluindo') or versao is not null)
);

alter table public.importacao_armazenamento_piloto enable row level security;
revoke all on public.importacao_armazenamento_piloto from public, anon, authenticated;
grant select, update on public.importacao_armazenamento_piloto to service_role;

create unique index importacao_armazenamento_piloto_um_ativo
  on public.importacao_armazenamento_piloto (titular) where fase <> 'liberado';

create function public.reservar_importacao_armazenamento_piloto(
  p_id uuid,
  p_titular uuid,
  p_bytes bigint,
  p_sha256 text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  sessao public.importacao_armazenamento_piloto%rowtype;
  reservado bigint;
  ativos bigint;
begin
  perform pg_catalog.pg_advisory_xact_lock(20261216, 82568000);

  select * into sessao from public.importacao_armazenamento_piloto where id = p_id;
  if found then
    if sessao.titular is distinct from p_titular
      or sessao.bytes is distinct from p_bytes or sessao.sha256 is distinct from p_sha256 then
      return jsonb_build_object('status', 'conflito');
    end if;
    return jsonb_build_object('status', 'existente', 'sessao', to_jsonb(sessao));
  end if;

  if exists (
    select 1 from public.importacao_armazenamento_piloto
    where titular = p_titular and fase <> 'liberado'
  ) then
    return jsonb_build_object('status', 'titular_ocupado');
  end if;

  select coalesce(sum(bytes), 0), count(*) into reservado, ativos
    from public.importacao_armazenamento_piloto where fase <> 'liberado';
  if reservado + p_bytes > 8000000000 or ativos >= 12 then
    return jsonb_build_object('status', 'cheio');
  end if;

  insert into public.importacao_armazenamento_piloto (id, titular, bytes, sha256)
    values (p_id, p_titular, p_bytes, p_sha256) returning * into sessao;
  return jsonb_build_object('status', 'criado', 'sessao', to_jsonb(sessao));
end;
$$;

revoke all on function public.reservar_importacao_armazenamento_piloto(uuid, uuid, bigint, text)
  from public, anon, authenticated;
grant execute on function public.reservar_importacao_armazenamento_piloto(uuid, uuid, bigint, text)
  to service_role;
