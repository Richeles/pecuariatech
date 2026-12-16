\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table public.engorda (id uuid not null, user_id uuid not null, unique(id,user_id));
\ir ../supabase/migrations/20261216112300_apuracao_carcacas.sql

insert into public.engorda values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001');
insert into public.engorda_apuracao_carcacas values
  ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',
   current_date,'Unidade 1','ROM-1',50,2,47,2,null,null,22500,11250,null,now());

do $test$
begin
  assert not has_table_privilege('authenticated','public.engorda_apuracao_carcacas','SELECT');
  assert not has_table_privilege('anon','public.engorda_apuracao_carcacas','SELECT');
  assert has_table_privilege('service_role','public.engorda_apuracao_carcacas','SELECT');
  assert exists (select 1 from storage.buckets where id='engorda-carcacas-privado' and not public and file_size_limit=2097152);
  begin
    update public.engorda_apuracao_carcacas set user_id='20000000-0000-0000-0000-000000000002';
    raise exception 'Apuração mudou de titular indevidamente';
  exception when foreign_key_violation then null;
  end;
  begin
    update public.engorda_apuracao_carcacas set carcaca_kg=30000;
    raise exception 'Peso inválido indevidamente aceito';
  exception when check_violation then null;
  end;
end
$test$;
rollback;
