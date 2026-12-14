-- Definição de referência extraída em consulta somente leitura do Supabase.
-- Migração aplicada 20261114135028_atomic_mercadopago_subscription_activation.
-- Fixture da regressão. A rotina é carregada apenas no banco efêmero da CI.
CREATE OR REPLACE FUNCTION public.processar_pagamento_mercadopago(p_payment_id text, p_user_id uuid, p_plano text, p_periodo text, p_valor numeric, p_moeda text, p_external_reference text, p_data_aprovacao timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_log public.financeiro_logs%ROWTYPE;
  v_assinatura public.assinaturas%ROWTYPE;
  v_log_id uuid;
  v_assinatura_existe boolean := false;
  v_data_aprovacao date;
  v_data_inicio date;
  v_inicio_novo_periodo date;
  v_data_fim date;
  v_meses integer;
  v_renovacao_acumulada boolean := false;
BEGIN
  -- Validação defensiva do contrato recebido pela API.
  IF p_payment_id IS NULL OR pg_catalog.btrim(p_payment_id) = '' THEN
    RAISE EXCEPTION 'payment_id obrigatório' USING ERRCODE = '22023';
  END IF;

  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'user_id obrigatório' USING ERRCODE = '22023';
  END IF;

  IF p_plano IS NULL OR p_plano NOT IN (
    'basico',
    'profissional',
    'ultra',
    'empresarial',
    'premium_dominus'
  ) THEN
    RAISE EXCEPTION 'plano comercial inválido' USING ERRCODE = '22023';
  END IF;

  IF p_periodo IS NULL OR p_periodo NOT IN (
    'mensal',
    'trimestral',
    'anual'
  ) THEN
    RAISE EXCEPTION 'período inválido' USING ERRCODE = '22023';
  END IF;

  IF p_valor IS NULL OR p_valor <= 0 OR p_moeda IS DISTINCT FROM 'BRL' THEN
    RAISE EXCEPTION 'valor ou moeda inválidos' USING ERRCODE = '22023';
  END IF;

  IF p_external_reference IS DISTINCT FROM (
    p_user_id::text || '|' || p_plano || '|' || p_periodo
  ) THEN
    RAISE EXCEPTION 'external_reference não corresponde ao pagamento' USING ERRCODE = '22023';
  END IF;

  IF p_data_aprovacao IS NULL THEN
    RAISE EXCEPTION 'data de aprovação obrigatória' USING ERRCODE = '22023';
  END IF;

  v_data_aprovacao :=
    (p_data_aprovacao AT TIME ZONE 'America/Cuiaba')::date;

  -- Serializa pagamentos simultâneos do mesmo usuário.
  -- O lock permanece até o commit/rollback da chamada RPC.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text, 0)
  );

  -- Verifica idempotência e conflito de identidade do payment_id.
  SELECT fl.*
    INTO v_log
    FROM public.financeiro_logs AS fl
   WHERE fl.payment_id = p_payment_id
   FOR UPDATE;

  IF FOUND THEN
    IF
      v_log.user_id IS DISTINCT FROM p_user_id OR
      v_log.plano IS DISTINCT FROM p_plano OR
      v_log.periodo IS DISTINCT FROM p_periodo OR
      v_log.external_reference IS DISTINCT FROM p_external_reference
    THEN
      RAISE EXCEPTION 'payment_id associado a dados diferentes' USING ERRCODE = '23505';
    END IF;

    -- Só considera concluído quando o marcador transacional foi gravado.
    IF
      COALESCE(v_log.validado, false) = true AND
      pg_catalog.lower(v_log.evento) = 'approved'
    THEN
      RETURN pg_catalog.jsonb_build_object(
        'ok', true,
        'idempotente', true,
        'assinatura_atualizada', false,
        'renovacao_acumulada', false
      );
    END IF;
  END IF;

  -- Obtém a assinatura única do usuário.
  SELECT s.*
    INTO v_assinatura
    FROM public.assinaturas AS s
   WHERE s.user_id = p_user_id
   FOR UPDATE;

  v_assinatura_existe := FOUND;

  v_data_inicio := v_data_aprovacao;
  v_inicio_novo_periodo := v_data_aprovacao;

  -- Renovação: não perde dias que já estavam pagos.
  IF
    v_assinatura_existe AND
    v_assinatura.status = 'ativo' AND
    v_assinatura.data_fim >= v_data_aprovacao
  THEN
    v_data_inicio := v_assinatura.data_inicio;
    v_inicio_novo_periodo := v_assinatura.data_fim + 1;
    v_renovacao_acumulada := true;
  END IF;

  v_meses := CASE p_periodo
    WHEN 'mensal' THEN 1
    WHEN 'trimestral' THEN 3
    WHEN 'anual' THEN 12
  END;

  -- data_fim é inclusiva para o Gate:
  -- encerra no dia anterior ao aniversário do próximo ciclo.
  v_data_fim :=
    (v_inicio_novo_periodo + pg_catalog.make_interval(months => v_meses))::date - 1;

  IF v_assinatura_existe THEN
    UPDATE public.assinaturas
       SET plano = p_plano,
           status = 'ativo',
           valor_pago = p_valor,
           data_inicio = v_data_inicio,
           data_fim = v_data_fim,
           atualizado_em = pg_catalog.now()::timestamp
     WHERE id = v_assinatura.id;
  ELSE
    INSERT INTO public.assinaturas (
      user_id,
      plano,
      status,
      valor_pago,
      data_inicio,
      data_fim,
      criado_em,
      atualizado_em
    )
    VALUES (
      p_user_id,
      p_plano,
      'ativo',
      p_valor,
      v_data_inicio,
      v_data_fim,
      pg_catalog.now()::timestamp,
      pg_catalog.now()::timestamp
    );
  END IF;

  -- Registra o pagamento aprovado na mesma transação da assinatura.
  -- Se esta gravação falhar, a atualização da assinatura também sofre rollback.
  INSERT INTO public.financeiro_logs (
    payment_id,
    user_id,
    plano,
    periodo,
    valor,
    moeda,
    origem,
    evento,
    external_reference,
    criado_em,
    validado,
    motivo_invalidacao
  )
  VALUES (
    p_payment_id,
    p_user_id,
    p_plano,
    p_periodo,
    p_valor,
    p_moeda,
    'mercadopago',
    'approved',
    p_external_reference,
    pg_catalog.now(),
    true,
    NULL
  )
  ON CONFLICT (payment_id)
  DO UPDATE SET
    valor = EXCLUDED.valor,
    moeda = EXCLUDED.moeda,
    origem = EXCLUDED.origem,
    evento = 'approved',
    criado_em = EXCLUDED.criado_em,
    validado = true,
    motivo_invalidacao = NULL
  WHERE
    public.financeiro_logs.user_id = EXCLUDED.user_id AND
    public.financeiro_logs.plano = EXCLUDED.plano AND
    public.financeiro_logs.periodo = EXCLUDED.periodo AND
    public.financeiro_logs.external_reference = EXCLUDED.external_reference
  RETURNING id INTO v_log_id;

  IF v_log_id IS NULL THEN
    RAISE EXCEPTION 'conflito no registro do pagamento' USING ERRCODE = '23505';
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'ok', true,
    'idempotente', false,
    'assinatura_atualizada', true,
    'renovacao_acumulada', v_renovacao_acumulada,
    'data_inicio', v_data_inicio,
    'data_fim', v_data_fim,
    'plano', p_plano,
    'payment_id', p_payment_id
  );
END;
$function$;
