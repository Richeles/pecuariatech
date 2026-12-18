-- Ambiente descartável do CI. Somente estrutura e funções, sem registros reais.
-- A rotina e as colunas calculadas foram conferidas no Supabase em 18/12/2026.
\set ON_ERROR_STOP on
begin;
do $$ begin
  if current_database() <> 'teste_rtv' then raise exception 'Use a base isolada teste_rtv'; end if;
end $$;
create schema auth;
create function auth.role() returns text language sql as $$select 'service_role'::text$$;
create table assinaturas(id uuid primary key, user_id uuid, plano text);
create table rtv_colaboradores(id uuid primary key);
create table rtv_carteira(rtv_id uuid, produtor_user_id uuid, data_atribuicao timestamptz, data_encerramento timestamptz, criado_em timestamptz, id uuid default gen_random_uuid());
create table rtv_atribuicoes_vendas(rtv_id uuid, produtor_user_id uuid, assinatura_id uuid unique, atribuido_por uuid, atribuido_em timestamptz, percentual_comissao numeric(5,2) default 10.00);
create table rtv_comissoes(
 id uuid primary key default gen_random_uuid(), rtv_id uuid, produtor_user_id uuid, assinatura_id uuid,
 payment_id text unique, valor_base numeric, percentual numeric, status text, ocorrido_em timestamptz, limite_comissao_em timestamptz, atualizado_em timestamptz,
 valor_comissao numeric generated always as (round(valor_base*percentual/100,2)) stored);
create table rtv_comissoes_ajustes(
 id uuid primary key default gen_random_uuid(), comissao_id uuid, rtv_id uuid, refund_id text unique, valor_base_estornado numeric, percentual numeric, ocorrido_em timestamptz,
 valor_ajuste numeric generated always as (-round(valor_base_estornado*percentual/100,2)) stored);
create table rtv_notificacoes(id uuid default gen_random_uuid(), rtv_id uuid, produtor_user_id uuid, assinatura_id uuid, chave_evento text unique, tipo text, titulo text, mensagem text, payload jsonb, ocorrido_em timestamptz);

CREATE OR REPLACE FUNCTION public.rtv_processar_pagamento_confirmado(p_assinatura_id uuid, p_payment_id text, p_valor_pago numeric, p_pago_em timestamp with time zone DEFAULT now())
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid;
  v_plano text;
  v_rtv_id uuid;
  v_atribuicao_produtor_user_id uuid;
  v_percentual numeric(5,2);
  v_atribuido_em timestamptz;
  v_limite timestamptz;
  v_comissao_id uuid;
  v_notificacao_id uuid;
  v_nova_atribuicao boolean := false;
  v_comissao_elegivel boolean := false;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;

  if p_assinatura_id is null
     or nullif(btrim(coalesce(p_payment_id, '')), '') is null
     or length(p_payment_id) > 160
     or p_valor_pago is null or p_valor_pago <= 0
     or p_pago_em is null then
    raise exception 'invalid_payment_payload' using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.rtv_notificacoes n
    where n.chave_evento = 'mp-payment:' || btrim(p_payment_id) || ':approved'
  ) then
    return jsonb_build_object('processed', true, 'duplicate', true);
  end if;

  select a.user_id, a.plano
    into v_user_id, v_plano
  from public.assinaturas a
  where a.id = p_assinatura_id;

  if not found then
    raise exception 'subscription_not_found' using errcode = 'P0002';
  end if;

  select av.rtv_id, av.produtor_user_id, av.percentual_comissao, av.atribuido_em
    into v_rtv_id, v_atribuicao_produtor_user_id, v_percentual, v_atribuido_em
  from public.rtv_atribuicoes_vendas av
  where av.assinatura_id = p_assinatura_id;

  if found and v_atribuicao_produtor_user_id is distinct from v_user_id then
    raise exception 'rtv_attribution_producer_mismatch' using errcode = '23514';
  end if;

  if not found then


    select ca.rtv_id
      into v_rtv_id
    from public.rtv_carteira ca
    join public.rtv_colaboradores c on c.id = ca.rtv_id
    where ca.produtor_user_id = v_user_id
      and ca.data_atribuicao <= p_pago_em
      and (ca.data_encerramento is null or p_pago_em < ca.data_encerramento)

    order by ca.data_atribuicao desc, ca.criado_em desc, ca.id desc
    limit 1;

    if not found then
      return jsonb_build_object(
        'processed', true,
        'attributed', false,
        'commission_created', false,
        'reason', 'no_historical_portfolio_assignment'
      );
    end if;


    insert into public.rtv_atribuicoes_vendas (
      rtv_id,
      produtor_user_id,
      assinatura_id,
      atribuido_por,
      atribuido_em,
      percentual_comissao
    ) values (
      v_rtv_id,
      v_user_id,
      p_assinatura_id,
      null,
      p_pago_em,
      10.00
    )
    on conflict (assinatura_id) do nothing;

    v_nova_atribuicao := found;


    select av.rtv_id, av.produtor_user_id, av.percentual_comissao, av.atribuido_em
      into v_rtv_id, v_atribuicao_produtor_user_id, v_percentual, v_atribuido_em
    from public.rtv_atribuicoes_vendas av
    where av.assinatura_id = p_assinatura_id;

    if not found then
      raise exception 'rtv_attribution_missing_after_insert' using errcode = 'P0002';
    end if;

    if v_atribuicao_produtor_user_id is distinct from v_user_id then
      raise exception 'rtv_attribution_producer_mismatch' using errcode = '23514';
    end if;
  end if;

  v_limite := v_atribuido_em + interval '12 months';
  v_comissao_elegivel := p_pago_em >= v_atribuido_em and p_pago_em < v_limite;

  if v_comissao_elegivel then
    insert into public.rtv_comissoes (
      rtv_id,
      produtor_user_id,
      assinatura_id,
      payment_id,
      valor_base,
      percentual,
      status,
      ocorrido_em,
      limite_comissao_em
    ) values (
      v_rtv_id,
      v_user_id,
      p_assinatura_id,
      btrim(p_payment_id),
      round(p_valor_pago, 2),
      v_percentual,
      'disponivel',
      p_pago_em,
      v_limite
    )
    on conflict (payment_id) do nothing
    returning id into v_comissao_id;
  end if;

  insert into public.rtv_notificacoes (
    rtv_id,
    produtor_user_id,
    assinatura_id,
    chave_evento,
    tipo,
    titulo,
    mensagem,
    payload,
    ocorrido_em
  ) values (
    v_rtv_id,
    v_user_id,
    p_assinatura_id,
    'mp-payment:' || btrim(p_payment_id) || ':approved',
    case when v_nova_atribuicao then 'venda_confirmada' else 'pagamento_confirmado' end,
    case when v_nova_atribuicao then 'Nova venda confirmada' else 'Pagamento de cliente confirmado' end,
    'Pagamento confirmado para o plano ' || coalesce(v_plano, 'contratado') || '.',
    jsonb_build_object(
      'plano', v_plano,
      'assinatura_id', p_assinatura_id,
      'comissao_gerada', (v_comissao_id is not null),
      'percentual_comissao', v_percentual
    ),
    p_pago_em
  )
  on conflict (chave_evento) do nothing
  returning id into v_notificacao_id;

  return jsonb_build_object(
    'processed', true,
    'attributed', true,
    'new_attribution', v_nova_atribuicao,
    'commission_eligible', v_comissao_elegivel,
    'commission_created', (v_comissao_id is not null),
    'commission_id', v_comissao_id,
    'notification_created', (v_notificacao_id is not null),
    'commission_rate', v_percentual,
    'commission_limit', v_limite
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.rtv_processar_estorno_pagamento(p_assinatura_id uuid, p_payment_id text, p_refund_id text, p_valor_estornado numeric, p_estornado_em timestamp with time zone DEFAULT now())
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_comissao public.rtv_comissoes%rowtype;
  v_total_anterior numeric(14,2);
  v_ajuste_id uuid;
  v_notificacao_id uuid;
  v_rtv_id uuid;
  v_percentual numeric(5,2);
  v_user_id uuid;
  v_atribuicao_produtor_user_id uuid;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;

  if p_assinatura_id is null
     or nullif(btrim(coalesce(p_payment_id, '')), '') is null
     or nullif(btrim(coalesce(p_refund_id, '')), '') is null
     or p_valor_estornado is null or p_valor_estornado <= 0 then
    raise exception 'invalid_refund_payload' using errcode = '22023';
  end if;

  select a.user_id
    into v_user_id
  from public.assinaturas a
  where a.id = p_assinatura_id;

  if not found then
    raise exception 'subscription_not_found' using errcode = 'P0002';
  end if;

  select a.id
    into v_ajuste_id
  from public.rtv_comissoes_ajustes a
  where a.refund_id = btrim(p_refund_id);

  if found then
    return jsonb_build_object(
      'processed', true,
      'duplicate', true,
      'adjustment_id', v_ajuste_id
    );
  end if;

  select *
    into v_comissao
  from public.rtv_comissoes c
  where c.payment_id = btrim(p_payment_id)
    and c.assinatura_id = p_assinatura_id
  for update;

  if found then
    if v_comissao.produtor_user_id is distinct from v_user_id then
      raise exception 'rtv_commission_producer_mismatch' using errcode = '23514';
    end if;

    select coalesce(sum(a.valor_base_estornado), 0)
      into v_total_anterior
    from public.rtv_comissoes_ajustes a
    where a.comissao_id = v_comissao.id;

    if v_total_anterior + round(p_valor_estornado, 2) > v_comissao.valor_base then
      raise exception 'refund_exceeds_payment_balance' using errcode = '22003';
    end if;

    insert into public.rtv_comissoes_ajustes (
      comissao_id,
      rtv_id,
      refund_id,
      valor_base_estornado,
      percentual,
      ocorrido_em
    ) values (
      v_comissao.id,
      v_comissao.rtv_id,
      btrim(p_refund_id),
      round(p_valor_estornado, 2),
      v_comissao.percentual,
      coalesce(p_estornado_em, now())
    )
    on conflict (refund_id) do nothing
    returning id into v_ajuste_id;

    if v_ajuste_id is not null
       and v_total_anterior + round(p_valor_estornado, 2) >= v_comissao.valor_base
       and v_comissao.status = 'disponivel' then
      update public.rtv_comissoes
      set status = 'estornada', atualizado_em = now()
      where id = v_comissao.id;
    end if;

    v_rtv_id := v_comissao.rtv_id;
    v_percentual := v_comissao.percentual;
  else


    select av.rtv_id, av.produtor_user_id, av.percentual_comissao
      into v_rtv_id, v_atribuicao_produtor_user_id, v_percentual
    from public.rtv_atribuicoes_vendas av
    where av.assinatura_id = p_assinatura_id;

    if found and v_atribuicao_produtor_user_id is distinct from v_user_id then
      raise exception 'rtv_attribution_producer_mismatch' using errcode = '23514';
    end if;
  end if;

  if v_rtv_id is not null then
    insert into public.rtv_notificacoes (
      rtv_id,
      produtor_user_id,
      assinatura_id,
      chave_evento,
      tipo,
      titulo,
      mensagem,
      payload,
      ocorrido_em
    ) values (
      v_rtv_id,
      v_user_id,
      p_assinatura_id,
      'mp-refund:' || btrim(p_refund_id),
      'pagamento_estornado',
      'Estorno de pagamento identificado',
      'Um pagamento de cliente foi estornado. O ajuste comercial foi registrado para conferência.',
      jsonb_build_object(
        'payment_id', btrim(p_payment_id),
        'refund_id', btrim(p_refund_id)
      ),
      coalesce(p_estornado_em, now())
    )
    on conflict (chave_evento) do nothing
    returning id into v_notificacao_id;
  end if;

  return jsonb_build_object(
    'processed', true,
    'adjustment_created', (v_ajuste_id is not null),
    'adjustment_id', v_ajuste_id,
    'notification_created', (v_notificacao_id is not null),
    'rtv_attributed', (v_rtv_id is not null)
  );
end;
$function$;

do $$
declare
  vendedor uuid := gen_random_uuid();
  cliente uuid;
  assinatura uuid;
  base timestamptz := '2026-02-01T12:00:00Z';
  venda record;
  evento jsonb;
begin
  insert into rtv_colaboradores values(vendedor);
  for venda in select * from (values
    ('basico',189.97,19.00), ('profissional',389.97,39.00),
    ('ultra',589.97,59.00), ('empresarial',789.97,79.00), ('premium_dominus',989.97,99.00)
  ) x(plano,pago,esperado) loop
    cliente := gen_random_uuid();
    assinatura := gen_random_uuid();
    insert into assinaturas values(assinatura,cliente,venda.plano);
    insert into rtv_carteira(rtv_id,produtor_user_id,data_atribuicao) values(vendedor,cliente,base);
    perform rtv_processar_pagamento_confirmado(assinatura,venda.plano,venda.pago,base);
    assert exists(select from rtv_comissoes where payment_id = venda.plano and percentual=10 and valor_comissao=venda.esperado and rtv_id=vendedor);
    evento := rtv_processar_pagamento_confirmado(assinatura,venda.plano,venda.pago,base);
    assert (evento->>'duplicate')::boolean;
    perform rtv_processar_pagamento_confirmado(assinatura,'desc-'||venda.plano,75.65,base+interval '1 month');
    assert exists(select from rtv_comissoes where payment_id='desc-'||venda.plano and valor_comissao=7.57);
    perform rtv_processar_estorno_pagamento(assinatura,venda.plano,'parcial-'||venda.plano,25.50,base+interval '2 days');
    assert exists(select from rtv_comissoes_ajustes where refund_id='parcial-'||venda.plano and valor_ajuste=-2.55);
    perform rtv_processar_estorno_pagamento(assinatura,venda.plano,'fim-'||venda.plano,venda.pago-25.50,base+interval '3 days');
    assert exists(select from rtv_comissoes where payment_id=venda.plano and status='estornada');
    perform rtv_processar_pagamento_confirmado(assinatura,'fim-'||venda.plano,venda.pago,base+interval '12 months');
    assert not exists(select from rtv_comissoes where payment_id='fim-'||venda.plano);
    raise notice 'RTV % aprovado, 10%%, comissão %', venda.plano, venda.esperado;
  end loop;
  assert (select count(*) from rtv_comissoes) = 10;
  assinatura := gen_random_uuid();
  insert into assinaturas values(assinatura,gen_random_uuid(),'basico');
  perform rtv_processar_pagamento_confirmado(assinatura,'sem-vinculo',189.97,base);
  assert not exists(select from rtv_comissoes where assinatura_id=assinatura);
end;
$$;
rollback;
