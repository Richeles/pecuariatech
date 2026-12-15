-- A preferência recebe até 30 minutos para iniciar o checkout.
-- O Pix tem 35 minutos adicionais a partir desse limite para compensar.
-- A aprovação continua limitada por expira_em no webhook.
create or replace function public.cotar_migracao_assinatura(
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
      v_agora + interval '65 minutes',
      coalesce(p_fim_oferta, 'infinity'::timestamptz),
      ((v_hoje + 1)::timestamp at time zone 'America/Cuiaba')
    );
    if v_expira <= v_agora + interval '36 minutes' then
      return pg_catalog.jsonb_build_object('erro', 'janela_pagamento_encerrando');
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
    'checkout_expira_em', case
      when v_cotacao.expira_em - v_cotacao.emitida_em > interval '35 minutes'
      then v_cotacao.expira_em - interval '35 minutes'
    end,
    'plano_origem', v_assinatura.plano
  );
end;
$$;
