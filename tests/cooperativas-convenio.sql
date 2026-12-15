\set ON_ERROR_STOP on
begin;

create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text not null unique, email_confirmed_at timestamptz);
insert into auth.users (id, email, email_confirmed_at) values
  ('10000000-0000-4000-8000-000000000001','admin@example.test',now()),
  ('10000000-0000-4000-8000-000000000002','cooperativa@example.test',now()),
  ('10000000-0000-4000-8000-000000000003','cooperado@example.test',now()),
  ('10000000-0000-4000-8000-000000000004','outra@example.test',now()),
  ('10000000-0000-4000-8000-000000000005','pendente@example.test',null);
create table public.planos_precos (plano_codigo text primary key, ativo boolean, preco_anual numeric);
insert into public.planos_precos values ('premium_dominus',true,9899.70);

\ir ../supabase/migrations/20261215180319_convenios_cooperativas.sql

set local role service_role;

do $$
declare
  admin constant uuid := '10000000-0000-4000-8000-000000000001';
  operador constant uuid := '10000000-0000-4000-8000-000000000002';
  cooperado constant uuid := '10000000-0000-4000-8000-000000000003';
  outra constant uuid := '10000000-0000-4000-8000-000000000004';
  pendente constant uuid := '10000000-0000-4000-8000-000000000005';
  pacote uuid;
  lote_banco uuid;
  lote_pix uuid;
  lote_gratuito uuid;
  codigo uuid;
  restantes uuid;
  vigencia timestamptz;
begin
  pacote := public.cooperativa_criar_pacote('Cooperativa Teste','cooperativa@example.test',admin,2,12,50,'mercadopago',800000);
  lote_banco := public.cooperativa_criar_pacote('Pacote bancário','cooperativa@example.test',admin,1000,6,0,'banco');
  lote_pix := public.cooperativa_criar_pacote('Pacote Pix direto','cooperativa@example.test',admin,50,6,0,'banco',100);
  lote_gratuito := public.cooperativa_criar_pacote('Pacote gratuito','cooperativa@example.test',admin,100,12,100,'gratuidade');
  assert (select total_centavos from public.cooperativa_pacotes where id = pacote) = 800000;
  assert (select total_centavos from public.cooperativa_pacotes where id = lote_banco) = 494985000;
  assert (select total_centavos from public.cooperativa_pacotes where id = lote_gratuito) = 0;

  begin
    perform public.cooperativa_gerar_convites(lote_gratuito,operador,array['cooperado@example.test']);
    raise exception 'Emitiu convite antes da autorização da gratuidade';
  exception when sqlstate 'P0001' then
    assert sqlerrm = 'pacote_inativo';
  end;

  begin
    perform public.cooperativa_gerar_convites(pacote,operador,array['cooperado@example.test']);
    raise exception 'Emitiu convite antes da confirmação';
  exception when sqlstate 'P0001' then
    assert sqlerrm = 'pacote_inativo';
  end;

  assert not public.cooperativa_confirmar_pagamento(pacote,'mercadopago','510',799999);
  assert not public.cooperativa_confirmar_pagamento(pacote,'banco','510',800000);
  assert public.cooperativa_reverter_pagamento(pacote,'511',800000);
  assert not public.cooperativa_confirmar_pagamento(pacote,'mercadopago','511',800000);
  assert (select suspenso_em from public.cooperativa_pacotes where id = pacote) is null;

  assert public.cooperativa_confirmar_pagamento(pacote,'mercadopago','512',800000);
  select expira_em into vigencia from public.cooperativa_pacotes where id = pacote;
  assert public.cooperativa_confirmar_pagamento(pacote,'mercadopago','512',800000);
  assert (select expira_em from public.cooperativa_pacotes where id = pacote) = vigencia;
  assert not public.cooperativa_confirmar_pagamento(pacote,'mercadopago','513',800000);

  begin
    perform public.cooperativa_gerar_convites(pacote,outra,array['cooperado@example.test']);
    raise exception 'Outra conta emitiu um convite';
  exception when sqlstate 'P0001' then
    assert sqlerrm = 'pacote_indisponivel';
  end;
  assert public.cooperativa_gerar_convites(pacote,operador,array['cooperado@example.test','pendente@example.test']) = 2;
  assert public.cooperativa_gerar_convites(pacote,operador,array['COOPERADO@example.test']) = 0;
  begin
    perform public.cooperativa_gerar_convites(pacote,operador,array['extra@example.test']);
    raise exception 'O convênio ultrapassou as vagas';
  exception when sqlstate 'P0001' then
    assert sqlerrm = 'vagas_esgotadas';
  end;

  select id into codigo from public.cooperativa_convites where pacote_id=pacote and email='cooperado@example.test';
  select id into restantes from public.cooperativa_convites where pacote_id=pacote and email='pendente@example.test';
  assert not public.cooperativa_resgatar_convite(codigo,outra);
  assert not public.cooperativa_resgatar_convite(restantes,pendente);
  assert public.cooperativa_resgatar_convite(codigo,cooperado);
  assert public.cooperativa_resgatar_convite(codigo,cooperado);
  assert public.cooperativa_vigencia(cooperado) = vigencia;

  assert not public.cooperativa_revogar_convite(codigo,operador);
  assert public.cooperativa_revogar_convite(restantes,operador);
  assert public.cooperativa_gerar_convites(pacote,operador,array['extra@example.test']) = 1;
  assert public.cooperativa_reverter_pagamento(pacote,'513',800000);
  assert public.cooperativa_vigencia(cooperado) = vigencia;
  assert public.cooperativa_reverter_pagamento(pacote,'512',800000);
  assert public.cooperativa_vigencia(cooperado) is null;
  assert not public.cooperativa_confirmar_pagamento(pacote,'mercadopago','512',800000);

  assert not public.cooperativa_liberar_gratuidade(lote_banco,admin);
  assert not public.cooperativa_confirmar_recebimento_direto(lote_banco,admin,'dinheiro',null,494984999);
  assert public.cooperativa_confirmar_recebimento_direto(lote_banco,admin,'dinheiro',null,494985000);
  assert public.cooperativa_confirmar_recebimento_direto(lote_banco,outra,'dinheiro',null,494985000);
  assert not public.cooperativa_confirmar_recebimento_direto(lote_banco,admin,'transferencia','BANCO-1000',494985000);
  assert (select pagamento_direto_forma = 'dinheiro' and pagamento_direto_confirmado_por = admin
          and pagamento_referencia = 'DINHEIRO-' || lote_banco::text and pago_em is not null
          from public.cooperativa_pacotes where id = lote_banco);
  assert public.cooperativa_gerar_convites(lote_banco,operador,
    array(select 'cooperado-' || n || '@example.test' from generate_series(1,1000) n)) = 1000;

  assert not public.cooperativa_confirmar_recebimento_direto(lote_pix,admin,'pix',null,5000);
  assert public.cooperativa_confirmar_recebimento_direto(lote_pix,admin,'pix','PIX-50',5000);

  assert not public.cooperativa_confirmar_pagamento(lote_gratuito,'gratuidade','SEM-COBRANCA',0);
  assert not public.cooperativa_confirmar_recebimento_direto(lote_gratuito,admin,'dinheiro',null,0);
  assert public.cooperativa_liberar_gratuidade(lote_gratuito,admin);
  assert public.cooperativa_liberar_gratuidade(lote_gratuito,outra);
  assert (select gratuidade_liberada_por = admin and pago_em is null and pagamento_referencia is null
          from public.cooperativa_pacotes where id = lote_gratuito);
  assert public.cooperativa_gerar_convites(lote_gratuito,operador,
    array['cooperado@example.test'] || array(select 'gratuito-' || n || '@example.test' from generate_series(1,99) n)) = 100;
  select id into codigo from public.cooperativa_convites where pacote_id=lote_gratuito and email='cooperado@example.test';
  assert public.cooperativa_resgatar_convite(codigo,cooperado);
  assert public.cooperativa_vigencia(cooperado) = (select expira_em from public.cooperativa_pacotes where id = lote_gratuito);
end
$$;

reset role;
set local role authenticated;

do $$
begin
  assert not has_table_privilege(current_user,'public.cooperativa_pacotes','SELECT');
  assert not has_table_privilege(current_user,'public.cooperativa_convites','SELECT');
  assert not has_table_privilege(current_user,'public.cooperativa_pagamentos_revertidos','SELECT');
  assert not has_function_privilege(current_user,'public.cooperativa_resgatar_convite(uuid, uuid)','EXECUTE');
  assert not has_function_privilege(current_user,'public.cooperativa_confirmar_pagamento(uuid, text, text, bigint)','EXECUTE');
  assert not has_function_privilege(current_user,'public.cooperativa_confirmar_recebimento_direto(uuid, uuid, text, text, bigint)','EXECUTE');
  assert not has_function_privilege(current_user,'public.cooperativa_liberar_gratuidade(uuid, uuid)','EXECUTE');
end
$$;

rollback;
