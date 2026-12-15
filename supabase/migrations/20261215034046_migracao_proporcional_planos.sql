-- Short-lived checkout quotes are private. The existing payment ledger and
-- subscription history remain the source of settled money and transitions.
create table public.cotacoes_migracao_assinatura (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  assinatura_id uuid not null,
  assinatura_versao timestamp not null,
  plano_origem text not null,
  plano_destino text not null,
  periodo text not null check (periodo in ('mensal', 'trimestral', 'anual')),
  preco_centavos integer not null check (preco_centavos > 0),
  credito_centavos integer not null check (credito_centavos >= 0 and credito_centavos < preco_centavos),
  emitida_em timestamptz not null,
  expira_em timestamptz not null check (expira_em > emitida_em),
  preferencia_url text,
  payment_id text unique,
  liquidada_em timestamptz
);

alter table public.cotacoes_migracao_assinatura enable row level security;
revoke all on public.cotacoes_migracao_assinatura from public, anon, authenticated;
grant select, insert, update on public.cotacoes_migracao_assinatura to service_role;
create index on public.cotacoes_migracao_assinatura (user_id, emitida_em desc);

create function public.cotar_migracao_assinatura(
  p_user_id uuid, p_plano text, p_periodo text, p_preco integer,
  p_fim_oferta timestamptz, p_confirmacao integer default null
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_assinatura public.assinaturas%rowtype;
  v_cotacao public.cotacoes_migracao_assinatura%rowtype;
  v_pagamento public.financeiro_logs%rowtype;
  v_agora timestamptz;
  v_hoje date;
  v_expira timestamptz;
  v_fim_ciclo date;
  v_meses integer;
  v_credito integer;
  v_base integer;
  v_total integer;
  v_criar boolean := false;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text, 0));
  v_agora := pg_catalog.clock_timestamp();
  v_hoje := (v_agora at time zone 'America/Cuiaba')::date;

  select * into v_assinatura from public.assinaturas where user_id = p_user_id for update;
  if not found or v_assinatura.status not in ('ativo', 'ativa')
     or v_assinatura.valor_pago <= 0
     or v_hoje not between v_assinatura.data_inicio and v_assinatura.data_fim
     or v_assinatura.atualizado_em is null then
    return pg_catalog.jsonb_build_object('erro', 'assinatura_paga_necessaria');
  end if;

  if p_periodo not in ('mensal', 'trimestral', 'anual') or p_preco is null or p_preco <= 0
     or not exists (
       select 1 from public.planos atual
       join public.planos destino on destino.codigo = p_plano and destino.ativo
       where atual.codigo = v_assinatura.plano and destino.nivel_ordem > atual.nivel_ordem
     ) then
    return pg_catalog.jsonb_build_object('erro', 'plano_superior_necessario');
  end if;

  -- Repeated requests use a single provider preference. The extra interval
  -- leaves time for an in-flight payment notification to be reconciled.
  select * into v_cotacao from public.cotacoes_migracao_assinatura
   where user_id = p_user_id and payment_id is null
     and expira_em + interval '2 hours' > v_agora
   order by emitida_em desc limit 1;

  if found then
    if v_cotacao.plano_destino <> p_plano or v_cotacao.periodo <> p_periodo
       or v_cotacao.assinatura_id <> v_assinatura.id
       or v_cotacao.assinatura_versao <> v_assinatura.atualizado_em
       or v_cotacao.expira_em <= v_agora then
      return pg_catalog.jsonb_build_object('erro', 'migracao_em_andamento');
    end if;
    if p_confirmacao is not null and p_confirmacao <> v_cotacao.preco_centavos - v_cotacao.credito_centavos then
      return pg_catalog.jsonb_build_object('erro', 'cotacao_alterada');
    end if;
  else
    -- Require a confirmed financial record for the active plan and value.
    select * into v_pagamento from public.financeiro_logs
     where user_id = p_user_id and plano = v_assinatura.plano
       and evento = 'approved' and validado and moeda = 'BRL'
       and valor = v_assinatura.valor_pago
     order by criado_em desc, id desc limit 1;

    v_meses := case v_pagamento.periodo when 'mensal' then 1 when 'trimestral' then 3 when 'anual' then 12 end;
    v_fim_ciclo := (v_assinatura.data_inicio + pg_catalog.make_interval(months => v_meses))::date;
    if not found or v_fim_ciclo is null or v_fim_ciclo <> v_assinatura.data_fim + 1 then
      return pg_catalog.jsonb_build_object('erro', 'ciclo_sem_credito_confirmado');
    end if;

    v_base := pg_catalog.round(v_pagamento.valor * 100)::integer;
    select v_base + credito_centavos into v_total from public.cotacoes_migracao_assinatura
     where payment_id = v_pagamento.payment_id and liquidada_em is not null;
    v_base := coalesce(v_total, v_base);
    v_credito := pg_catalog.round(v_base::numeric * (v_fim_ciclo - v_hoje) / (v_fim_ciclo - v_assinatura.data_inicio))::integer;
    v_total := p_preco - v_credito;

    if v_total <= 0 then
      return pg_catalog.jsonb_build_object('erro', 'diferenca_sem_cobranca');
    end if;
    if p_confirmacao is not null and p_confirmacao <> v_total then
      return pg_catalog.jsonb_build_object('erro', 'cotacao_alterada');
    end if;

    v_expira := least(
      v_agora + interval '30 minutes',
      coalesce(p_fim_oferta, 'infinity'::timestamptz),
      ((v_hoje + 1)::timestamp at time zone 'America/Cuiaba')
    );
    if v_expira <= v_agora + interval '1 minute' then
      return pg_catalog.jsonb_build_object('erro', 'cotacao_alterada');
    end if;

    if p_confirmacao is not null then
      insert into public.cotacoes_migracao_assinatura (
        user_id, assinatura_id, assinatura_versao, plano_origem, plano_destino,
        periodo, preco_centavos, credito_centavos, emitida_em, expira_em
      ) values (
        p_user_id, v_assinatura.id, v_assinatura.atualizado_em, v_assinatura.plano, p_plano,
        p_periodo, p_preco, v_credito, v_agora, v_expira
      ) returning * into v_cotacao;
      v_criar := true;
    else
      v_cotacao.preco_centavos := p_preco;
      v_cotacao.credito_centavos := v_credito;
      v_cotacao.emitida_em := v_agora;
      v_cotacao.expira_em := v_expira;
    end if;
  end if;

  return pg_catalog.jsonb_build_object(
    'id', v_cotacao.id, 'criar_preferencia', v_criar, 'preferencia_url', v_cotacao.preferencia_url,
    'preco_centavos', v_cotacao.preco_centavos, 'credito_centavos', v_cotacao.credito_centavos,
    'total_centavos', v_cotacao.preco_centavos - v_cotacao.credito_centavos,
    'emitida_em', v_cotacao.emitida_em, 'expira_em', v_cotacao.expira_em,
    'plano_origem', v_assinatura.plano
  );
end;
$$;

create function public.liquidar_migracao_assinatura(
  p_cotacao uuid, p_payment_id text, p_user_id uuid, p_plano text, p_periodo text,
  p_valor numeric, p_moeda text, p_criado_em timestamptz, p_aprovado_em timestamptz
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_cotacao public.cotacoes_migracao_assinatura%rowtype;
  v_assinatura public.assinaturas%rowtype;
  v_log public.financeiro_logs%rowtype;
  v_inicio date;
  v_fim date;
  v_referencia text := p_user_id::text || '|' || p_plano || '|' || p_periodo;
  v_motivo text;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text, 0));
  select * into v_cotacao from public.cotacoes_migracao_assinatura where id = p_cotacao for update;
  if not found or v_cotacao.user_id <> p_user_id or v_cotacao.plano_destino <> p_plano
     or v_cotacao.periodo <> p_periodo or p_payment_id is null or pg_catalog.btrim(p_payment_id) = ''
     or p_valor is null or p_valor <= 0 or p_moeda is distinct from 'BRL'
     or p_criado_em is null or p_aprovado_em is null or p_aprovado_em < p_criado_em then
    return pg_catalog.jsonb_build_object('erro', 'migracao_invalida');
  end if;

  select * into v_log from public.financeiro_logs where payment_id = p_payment_id for update;
  if found then
    if v_log.user_id = p_user_id and v_log.valor = p_valor and v_log.external_reference = v_referencia
       and v_cotacao.payment_id = p_payment_id and v_cotacao.liquidada_em is not null and v_log.validado then
      return pg_catalog.jsonb_build_object('ok', true, 'idempotente', true, 'assinatura_atualizada', false);
    end if;
    if v_log.user_id = p_user_id and not v_log.validado and
       v_log.external_reference = 'pt-upgrade:' || p_cotacao::text then
      return pg_catalog.jsonb_build_object('revisao', true);
    end if;
    return pg_catalog.jsonb_build_object('erro', 'pagamento_ja_registrado');
  end if;

  select * into v_assinatura from public.assinaturas where user_id = p_user_id for update;
  v_inicio := (p_aprovado_em at time zone 'America/Cuiaba')::date;
  v_motivo := case
    when v_cotacao.payment_id is not null then 'migracao_ja_liquidada'
    when p_valor * 100 <> v_cotacao.preco_centavos - v_cotacao.credito_centavos then 'migracao_valor_divergente'
    -- Provider timestamps may be serialized without milliseconds.
    when p_criado_em < pg_catalog.date_trunc('second', v_cotacao.emitida_em)
      or p_aprovado_em > v_cotacao.expira_em then 'migracao_expirada'
    when v_assinatura.id is distinct from v_cotacao.assinatura_id
      or v_assinatura.atualizado_em is distinct from v_cotacao.assinatura_versao
      or v_assinatura.plano is distinct from v_cotacao.plano_origem
      or v_assinatura.status not in ('ativo', 'ativa')
      or v_inicio not between v_assinatura.data_inicio and v_assinatura.data_fim
      then 'migracao_assinatura_alterada'
  end;

  if v_motivo is not null then
    -- Preserve evidence of approved funds for reconciliation. An amount
    -- marked for review never activates benefits or generates commission.
    insert into public.financeiro_logs (
      payment_id, user_id, plano, periodo, valor, moeda, origem, evento,
      external_reference, validado, motivo_invalidacao
    ) values (
      p_payment_id, p_user_id, p_plano, p_periodo, p_valor, p_moeda, 'mercadopago', 'approved',
      'pt-upgrade:' || p_cotacao::text, false, v_motivo
    );
    return pg_catalog.jsonb_build_object('revisao', true);
  end if;

  -- Reuse the approved-payment transaction and ledger. An upgrade begins
  -- a new cycle because the unused balance of the old cycle is consumed.
  perform public.processar_pagamento_mercadopago(
    p_payment_id, p_user_id, p_plano, p_periodo, p_valor, p_moeda, v_referencia, p_aprovado_em
  );

  v_fim := (v_inicio + pg_catalog.make_interval(months => case p_periodo
    when 'mensal' then 1 when 'trimestral' then 3 when 'anual' then 12 end))::date - 1;
  update public.assinaturas set data_inicio = v_inicio, data_fim = v_fim where id = v_assinatura.id;
  insert into public.historico_assinaturas (
    user_id, plano_antigo, plano_novo, valor_pago, credito_utilizado, data_transicao
  ) values (
    p_user_id, v_cotacao.plano_origem, p_plano, p_valor, v_cotacao.credito_centavos / 100.0,
    p_aprovado_em at time zone 'UTC'
  );
  update public.cotacoes_migracao_assinatura
     set payment_id = p_payment_id, liquidada_em = p_aprovado_em where id = p_cotacao;

  return pg_catalog.jsonb_build_object(
    'ok', true, 'idempotente', false, 'assinatura_atualizada', true,
    'renovacao_acumulada', false, 'data_inicio', v_inicio, 'data_fim', v_fim,
    'plano', p_plano, 'payment_id', p_payment_id
  );
end;
$$;

revoke execute on function public.cotar_migracao_assinatura(uuid,text,text,integer,timestamptz,integer) from public, anon, authenticated;
grant execute on function public.cotar_migracao_assinatura(uuid,text,text,integer,timestamptz,integer) to service_role;
revoke execute on function public.liquidar_migracao_assinatura(uuid,text,uuid,text,text,numeric,text,timestamptz,timestamptz) from public, anon, authenticated;
grant execute on function public.liquidar_migracao_assinatura(uuid,text,uuid,text,text,numeric,text,timestamptz,timestamptz) to service_role;
