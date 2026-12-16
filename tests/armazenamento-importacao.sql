\set ON_ERROR_STOP on
create role anon;
create role authenticated;
create role service_role;
\ir ../supabase/migrations/20261216150000_importacao_armazenamento_piloto.sql

do $$
declare
  titular uuid := '00000000-0000-4000-8000-000000000001';
  outro uuid := '00000000-0000-4000-8000-000000000002';
  terceiro_titular uuid := '00000000-0000-4000-8000-000000000003';
  primeiro uuid := '10000000-0000-4000-8000-000000000001';
  segundo uuid := '10000000-0000-4000-8000-000000000002';
  terceiro uuid := '10000000-0000-4000-8000-000000000003';
  hash text := repeat('c', 64);
  resultado jsonb;
begin
  if has_table_privilege('authenticated', 'public.importacao_armazenamento_piloto', 'SELECT')
    or has_function_privilege('anon', 'public.reservar_importacao_armazenamento_piloto(uuid, uuid, bigint, text)', 'EXECUTE') then
    raise exception 'O piloto foi exposto ao acesso direto';
  end if;
  resultado := public.reservar_importacao_armazenamento_piloto(primeiro, titular, 2500000000, hash);
  if resultado->>'status' <> 'criado' then raise exception 'Falha ao reservar 2,5 GB'; end if;
  resultado := public.reservar_importacao_armazenamento_piloto(primeiro, titular, 2500000000, hash);
  if resultado->>'status' <> 'existente' then raise exception 'Reserva duplicada'; end if;
  resultado := public.reservar_importacao_armazenamento_piloto(primeiro, outro, 2500000000, hash);
  if resultado->>'status' <> 'conflito' or resultado ? 'sessao' then raise exception 'Sessão exposta a outro titular'; end if;
  resultado := public.reservar_importacao_armazenamento_piloto(primeiro, titular, 2500000000, repeat('a', 64));
  if resultado->>'status' <> 'conflito' then raise exception 'Mesmo ID aceitou conteúdo diferente'; end if;
  resultado := public.reservar_importacao_armazenamento_piloto(terceiro, titular, 100, hash);
  if resultado->>'status' <> 'titular_ocupado' then raise exception 'Titular abriu mais de uma transferência'; end if;
  perform public.reservar_importacao_armazenamento_piloto(segundo, outro, 3000000000, hash);
  resultado := public.reservar_importacao_armazenamento_piloto(terceiro, terceiro_titular, 3000000000, hash);
  if resultado->>'status' <> 'cheio' then raise exception 'O limite de 8 GB foi excedido'; end if;
  update public.importacao_armazenamento_piloto set fase = 'cancelando' where id = segundo;
  resultado := public.reservar_importacao_armazenamento_piloto(terceiro, terceiro_titular, 3000000000, hash);
  if resultado->>'status' <> 'cheio' then raise exception 'Vaga liberada antes da confirmação'; end if;
  update public.importacao_armazenamento_piloto set fase = 'liberado' where id = segundo;
  resultado := public.reservar_importacao_armazenamento_piloto(terceiro, terceiro_titular, 3000000000, hash);
  if resultado->>'status' <> 'criado' then raise exception 'Reserva confirmada não retornou ao teto disponível'; end if;
end;
$$;
