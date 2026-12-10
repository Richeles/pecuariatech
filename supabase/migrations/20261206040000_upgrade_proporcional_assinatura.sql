-- PecuariaTech — Upgrade proporcional de assinatura
-- Regra: crédito sobre o valor líquido efetivamente pago, somente pelos dias não utilizados.
-- O preço oficial de cada plano continua vindo de public.planos_precos.
-- Checkout normal mantém seu contrato; esta migration apenas registra cobertura e adiciona
-- a transação específica de upgrade utilizada pelo webhook oficial do Mercado Pago.
-- NÃO aplicar em produção sem revisão/aprovação explícita.

BEGIN;

ALTER TABLE public.financeiro_logs
  ADD COLUMN IF NOT EXISTS assinatura_id uuid
    REFERENCES public.assinaturas(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cobertura_inicio date,
  ADD COLUMN IF NOT EXISTS cobertura_fim date,
  ADD COLUMN IF NOT EXISTS cobertura_dias integer,
  ADD COLUMN IF NOT EXISTS ciclo_dias integer,
  ADD COLUMN IF NOT EXISTS cobertura_valor numeric(14,2),
  ADD COLUMN IF NOT EXISTS plano_cobertura text,
  ADD COLUMN IF NOT EXISTS cobertura_ativa boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS operacao text NOT NULL DEFAULT 'assinatura',
  ADD COLUMN IF NOT EXISTS credito_utilizado numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS valor_destino_proporcional numeric(14,2),
  ADD COLUMN IF NOT EXISTS upgrade_historico_id uuid
    REFERENCES public.historico_assinaturas(id) ON DELETE SET NULL;

ALTER TABLE public.historico_assinaturas
  ADD COLUMN IF NOT EXISTS assinatura_id uuid
    REFERENCES public.assinaturas(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS payment_id text,
  ADD COLUMN IF NOT EXISTS periodo text,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'aprovada',
  ADD COLUMN IF NOT EXISTS external_reference text,
  ADD COLUMN IF NOT EXISTS preference_id text,
  ADD COLUMN IF NOT EXISTS checkout_url text,
  ADD COLUMN IF NOT EXISTS quote_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS cobertura_payment_id text,
  ADD COLUMN IF NOT EXISTS cobertura_inicio date,
  ADD COLUMN IF NOT EXISTS cobertura_fim date,
  ADD COLUMN IF NOT EXISTS cobertura_dias integer,
  ADD COLUMN IF NOT EXISTS ciclo_dias integer,
  ADD COLUMN IF NOT EXISTS valor_orcado numeric(14,2),
  ADD COLUMN IF NOT EXISTS valor_destino_proporcional numeric(14,2),
  ADD COLUMN IF NOT EXISTS promocao_id uuid,
  ADD COLUMN IF NOT EXISTS desconto_percentual smallint NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'financeiro_logs_operacao_check'
      AND conrelid = 'public.financeiro_logs'::regclass
  ) THEN
    ALTER TABLE public.financeiro_logs
      ADD CONSTRAINT financeiro_logs_operacao_check
      CHECK (operacao IN ('assinatura', 'upgrade'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'financeiro_logs_cobertura_dias_check'
      AND conrelid = 'public.financeiro_logs'::regclass
  ) THEN
    ALTER TABLE public.financeiro_logs
      ADD CONSTRAINT financeiro_logs_cobertura_dias_check
      CHECK (
        (cobertura_dias IS NULL OR cobertura_dias > 0) AND
        (ciclo_dias IS NULL OR ciclo_dias > 0) AND
        (cobertura_inicio IS NULL OR cobertura_fim IS NULL OR cobertura_fim >= cobertura_inicio) AND
        credito_utilizado >= 0
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'historico_assinaturas_status_check'
      AND conrelid = 'public.historico_assinaturas'::regclass
  ) THEN
    ALTER TABLE public.historico_assinaturas
      ADD CONSTRAINT historico_assinaturas_status_check
      CHECK (status IN ('preparando', 'pendente', 'aprovada', 'expirada', 'falha'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'historico_assinaturas_periodo_check'
      AND conrelid = 'public.historico_assinaturas'::regclass
  ) THEN
    ALTER TABLE public.historico_assinaturas
      ADD CONSTRAINT historico_assinaturas_periodo_check
      CHECK (periodo IS NULL OR periodo IN ('mensal', 'trimestral', 'anual'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS historico_assinaturas_payment_id_uidx
  ON public.historico_assinaturas(payment_id)
  WHERE payment_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS historico_assinaturas_external_reference_uidx
  ON public.historico_assinaturas(external_reference)
  WHERE external_reference IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS historico_assinaturas_pending_user_uidx
  ON public.historico_assinaturas(user_id)
  WHERE status IN ('preparando', 'pendente');

CREATE INDEX IF NOT EXISTS financeiro_logs_assinatura_cobertura_idx
  ON public.financeiro_logs(assinatura_id, cobertura_ativa, cobertura_fim);

-- Backfill conservador: só habilita upgrade legado quando existe exatamente
-- um pagamento aprovado válido e o intervalo fecha exatamente com a assinatura.
-- Históricos acumulados/ambíguos ficam sem cobertura_ativa e falham fechados.
WITH pagamentos_unicos AS (
  SELECT
    s.id AS assinatura_id,
    s.user_id,
    s.plano,
    s.data_inicio,
    s.data_fim,
    fl.id AS financeiro_log_id,
    fl.valor,
    fl.periodo,
    count(*) OVER (PARTITION BY s.id) AS quantidade_pagamentos,
    CASE fl.periodo
      WHEN 'mensal' THEN (s.data_inicio + interval '1 month')::date - 1
      WHEN 'trimestral' THEN (s.data_inicio + interval '3 months')::date - 1
      WHEN 'anual' THEN (s.data_inicio + interval '12 months')::date - 1
      ELSE NULL
    END AS fim_calculado
  FROM public.assinaturas s
  JOIN public.financeiro_logs fl
    ON fl.user_id = s.user_id
   AND fl.plano = s.plano
   AND fl.validado = true
   AND lower(fl.evento) = 'approved'
  WHERE s.status = 'ativo'
    AND s.data_inicio <= (now() AT TIME ZONE 'America/Cuiaba')::date
    AND s.data_fim >= (now() AT TIME ZONE 'America/Cuiaba')::date
    AND fl.periodo IN ('mensal', 'trimestral', 'anual')
)
UPDATE public.financeiro_logs fl
   SET assinatura_id = p.assinatura_id,
       cobertura_inicio = p.data_inicio,
       cobertura_fim = p.data_fim,
       cobertura_dias = (p.data_fim - p.data_inicio) + 1,
       ciclo_dias = (p.data_fim - p.data_inicio) + 1,
       cobertura_valor = round(p.valor, 2),
       plano_cobertura = p.plano,
       cobertura_ativa = true,
       operacao = 'assinatura',
       credito_utilizado = 0
  FROM pagamentos_unicos p
 WHERE fl.id = p.financeiro_log_id
   AND p.quantidade_pagamentos = 1
   AND p.fim_calculado = p.data_fim
   AND p.valor > 0;

CREATE OR REPLACE FUNCTION public.processar_pagamento_mercadopago(
  p_payment_id text,
  p_user_id uuid,
  p_plano text,
  p_periodo text,
  p_valor numeric,
  p_moeda text,
  p_external_reference text,
  p_data_aprovacao timestamp with time zone
)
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
  v_dias_ciclo integer;
  v_meses integer;
  v_renovacao_acumulada boolean := false;
BEGIN
  IF p_payment_id IS NULL OR pg_catalog.btrim(p_payment_id) = '' THEN
    RAISE EXCEPTION 'payment_id obrigatório' USING ERRCODE = '22023';
  END IF;

  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'user_id obrigatório' USING ERRCODE = '22023';
  END IF;

  IF p_plano IS NULL OR p_plano NOT IN (
    'basico', 'profissional', 'ultra', 'empresarial', 'premium_dominus'
  ) THEN
    RAISE EXCEPTION 'plano comercial inválido' USING ERRCODE = '22023';
  END IF;

  IF p_periodo IS NULL OR p_periodo NOT IN ('mensal', 'trimestral', 'anual') THEN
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

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text, 0)
  );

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

  SELECT s.*
    INTO v_assinatura
    FROM public.assinaturas AS s
   WHERE s.user_id = p_user_id
   FOR UPDATE;

  v_assinatura_existe := FOUND;
  v_data_inicio := v_data_aprovacao;
  v_inicio_novo_periodo := v_data_aprovacao;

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

  v_data_fim :=
    (v_inicio_novo_periodo + pg_catalog.make_interval(months => v_meses))::date - 1;

  v_dias_ciclo := (v_data_fim - v_inicio_novo_periodo) + 1;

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
      user_id, plano, status, valor_pago, data_inicio, data_fim, criado_em, atualizado_em
    )
    VALUES (
      p_user_id, p_plano, 'ativo', p_valor, v_data_inicio, v_data_fim,
      pg_catalog.now()::timestamp, pg_catalog.now()::timestamp
    )
    RETURNING id INTO v_assinatura.id;
  END IF;

  INSERT INTO public.financeiro_logs (
    payment_id, user_id, plano, periodo, valor, moeda, origem, evento,
    external_reference, criado_em, validado, motivo_invalidacao,
    assinatura_id, cobertura_inicio, cobertura_fim, cobertura_dias, ciclo_dias,
    cobertura_valor, plano_cobertura, cobertura_ativa, operacao,
    credito_utilizado, valor_destino_proporcional, upgrade_historico_id
  )
  VALUES (
    p_payment_id, p_user_id, p_plano, p_periodo, p_valor, p_moeda,
    'mercadopago', 'approved', p_external_reference, pg_catalog.now(), true, NULL,
    v_assinatura.id, v_inicio_novo_periodo, v_data_fim, v_dias_ciclo, v_dias_ciclo,
    round(p_valor, 2), p_plano, true, 'assinatura',
    0, NULL, NULL
  )
  ON CONFLICT (payment_id)
  DO UPDATE SET
    valor = EXCLUDED.valor,
    moeda = EXCLUDED.moeda,
    origem = EXCLUDED.origem,
    evento = 'approved',
    criado_em = EXCLUDED.criado_em,
    validado = true,
    motivo_invalidacao = NULL,
    assinatura_id = EXCLUDED.assinatura_id,
    cobertura_inicio = EXCLUDED.cobertura_inicio,
    cobertura_fim = EXCLUDED.cobertura_fim,
    cobertura_dias = EXCLUDED.cobertura_dias,
    ciclo_dias = EXCLUDED.ciclo_dias,
    cobertura_valor = EXCLUDED.cobertura_valor,
    plano_cobertura = EXCLUDED.plano_cobertura,
    cobertura_ativa = true,
    operacao = 'assinatura',
    credito_utilizado = 0,
    valor_destino_proporcional = NULL,
    upgrade_historico_id = NULL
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

CREATE OR REPLACE FUNCTION public.processar_upgrade_assinatura_mercadopago(
  p_historico_id uuid,
  p_payment_id text,
  p_valor_pago numeric,
  p_external_reference text,
  p_data_aprovacao timestamp with time zone
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_hist public.historico_assinaturas%ROWTYPE;
  v_assinatura public.assinaturas%ROWTYPE;
  v_cobertura public.financeiro_logs%ROWTYPE;
  v_preco numeric(14,2);
  v_desconto integer;
  v_dias_restantes integer;
  v_credito numeric(14,2);
  v_destino numeric(14,2);
  v_cobrado numeric(14,2);
  v_periodo_dias integer;
  v_preco_periodo numeric(14,2);
  v_data_transicao date;
  v_log_id uuid;
  v_nivel_atual integer;
  v_nivel_novo integer;
  v_coberturas_ativas integer;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'service_role_required' USING ERRCODE = '42501';
  END IF;

  IF p_historico_id IS NULL OR p_external_reference IS NULL OR p_data_aprovacao IS NULL THEN
    RAISE EXCEPTION 'invalid_upgrade_payload' USING ERRCODE = '22023';
  END IF;

  SELECT h.*
    INTO v_hist
    FROM public.historico_assinaturas h
   WHERE h.id = p_historico_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'upgrade_intent_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_hist.status = 'aprovada' THEN
    IF v_hist.payment_id IS NOT DISTINCT FROM p_payment_id
       AND COALESCE(v_hist.valor_pago, 0) = COALESCE(p_valor_pago, 0) THEN
      RETURN pg_catalog.jsonb_build_object(
        'ok', true, 'idempotente', true,
        'assinatura_atualizada', false, 'payment_id', v_hist.payment_id
      );
    END IF;
    RAISE EXCEPTION 'upgrade_intent_already_processed' USING ERRCODE = '23505';
  END IF;

  IF v_hist.status <> 'pendente' THEN
    RAISE EXCEPTION 'upgrade_intent_not_pending' USING ERRCODE = '22023';
  END IF;

  IF v_hist.external_reference IS DISTINCT FROM p_external_reference THEN
    RAISE EXCEPTION 'upgrade_external_reference_mismatch' USING ERRCODE = '23514';
  END IF;

  IF v_hist.quote_expires_at IS NULL
     OR p_data_aprovacao > v_hist.quote_expires_at THEN
    RAISE EXCEPTION 'upgrade_quote_expired' USING ERRCODE = '22023';
  END IF;

  IF v_hist.assinatura_id IS NULL
     OR v_hist.cobertura_payment_id IS NULL
     OR v_hist.cobertura_inicio IS NULL
     OR v_hist.cobertura_fim IS NULL
     OR v_hist.periodo NOT IN ('mensal', 'trimestral', 'anual') THEN
    RAISE EXCEPTION 'upgrade_coverage_snapshot_incomplete' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_hist.user_id::text, 0)
  );

  SELECT s.*
    INTO v_assinatura
    FROM public.assinaturas s
   WHERE s.id = v_hist.assinatura_id
     AND s.user_id = v_hist.user_id
   FOR UPDATE;

  IF NOT FOUND
     OR v_assinatura.status <> 'ativo'
     OR v_assinatura.plano IS DISTINCT FROM v_hist.plano_antigo
     OR v_assinatura.data_fim IS DISTINCT FROM v_hist.cobertura_fim THEN
    RAISE EXCEPTION 'subscription_changed_after_upgrade_quote' USING ERRCODE = '23514';
  END IF;

  SELECT p.nivel_ordem
    INTO v_nivel_atual
    FROM public.planos p
   WHERE p.codigo = v_hist.plano_antigo
     AND p.ativo = true;

  SELECT p.nivel_ordem
    INTO v_nivel_novo
    FROM public.planos p
   WHERE p.codigo = v_hist.plano_novo
     AND p.ativo = true;

  IF v_nivel_atual IS NULL OR v_nivel_novo IS NULL
     OR v_nivel_novo <= v_nivel_atual THEN
    RAISE EXCEPTION 'upgrade_target_not_higher' USING ERRCODE = '22023';
  END IF;

  SELECT count(*)::integer
    INTO v_coberturas_ativas
    FROM public.financeiro_logs fl
   WHERE fl.assinatura_id = v_hist.assinatura_id
     AND fl.cobertura_ativa = true
     AND fl.validado = true
     AND lower(fl.evento) = 'approved'
     AND fl.cobertura_fim >= v_hist.cobertura_inicio;

  IF v_coberturas_ativas <> 1 THEN
    RAISE EXCEPTION 'upgrade_requires_single_active_paid_cycle' USING ERRCODE = '22023';
  END IF;

  IF v_hist.cobertura_inicio > v_hist.cobertura_fim
     OR v_hist.cobertura_dias IS NULL
     OR v_hist.ciclo_dias IS NULL
     OR v_hist.cobertura_dias <= 0
     OR v_hist.ciclo_dias <= 0 THEN
    RAISE EXCEPTION 'upgrade_coverage_invalid' USING ERRCODE = '22023';
  END IF;

  SELECT fl.*
    INTO v_cobertura
    FROM public.financeiro_logs fl
   WHERE fl.assinatura_id = v_hist.assinatura_id
     AND fl.payment_id = v_hist.cobertura_payment_id
     AND fl.cobertura_ativa = true
     AND fl.validado = true
     AND lower(fl.evento) = 'approved'
   FOR UPDATE;

  IF NOT FOUND
     OR v_cobertura.plano_cobertura IS DISTINCT FROM v_hist.plano_antigo
     OR v_cobertura.cobertura_fim IS DISTINCT FROM v_hist.cobertura_fim
     OR v_cobertura.cobertura_inicio > v_hist.cobertura_inicio
     OR v_cobertura.cobertura_valor IS NULL
     OR v_cobertura.cobertura_dias IS NULL
     OR v_cobertura.ciclo_dias IS DISTINCT FROM v_hist.ciclo_dias THEN
    RAISE EXCEPTION 'upgrade_coverage_changed_after_quote' USING ERRCODE = '23514';
  END IF;

  v_data_transicao := v_hist.cobertura_inicio;
  v_dias_restantes := (v_hist.cobertura_fim - v_data_transicao) + 1;

  IF v_dias_restantes <= 0
     OR v_dias_restantes > v_cobertura.cobertura_dias THEN
    RAISE EXCEPTION 'upgrade_days_invalid' USING ERRCODE = '22023';
  END IF;

  IF v_hist.cobertura_dias IS DISTINCT FROM v_dias_restantes THEN
    RAISE EXCEPTION 'upgrade_days_snapshot_mismatch' USING ERRCODE = '23514';
  END IF;

  v_credito := round(
    v_cobertura.cobertura_valor * v_dias_restantes / v_cobertura.cobertura_dias,
    2
  );

  SELECT
    CASE v_hist.periodo
      WHEN 'mensal' THEN pp.preco_mensal
      WHEN 'trimestral' THEN pp.preco_trimestral
      WHEN 'anual' THEN pp.preco_anual
    END
    INTO v_preco_periodo
  FROM public.planos_precos pp
  WHERE pp.plano_codigo = v_hist.plano_novo
    AND pp.ativo = true
  FOR SHARE;

  IF v_preco_periodo IS NULL OR v_preco_periodo <= 0 THEN
    RAISE EXCEPTION 'upgrade_target_price_unavailable' USING ERRCODE = '22023';
  END IF;

  v_desconto := COALESCE(v_hist.desconto_percentual, 0);

  IF v_desconto < 0 OR v_desconto > 75 THEN
    RAISE EXCEPTION 'upgrade_discount_invalid' USING ERRCODE = '22023';
  END IF;

  v_destino := round(
    (v_preco_periodo * (100 - v_desconto) / 100)
      * v_dias_restantes / v_hist.ciclo_dias,
    2
  );

  -- Crédito excedente não é convertido em saldo futuro.
  v_credito := least(v_credito, v_destino);
  v_cobrado := greatest(0, v_destino - v_credito);

  IF round(COALESCE(v_hist.valor_orcado, 0), 2) <> v_cobrado THEN
    RAISE EXCEPTION 'upgrade_quote_amount_changed' USING ERRCODE = '23514';
  END IF;

  IF v_cobrado > 0 THEN
    IF nullif(btrim(COALESCE(p_payment_id, '')), '') IS NULL
       OR p_valor_pago IS NULL
       OR round(p_valor_pago, 2) <> v_cobrado THEN
      RAISE EXCEPTION 'upgrade_payment_amount_mismatch' USING ERRCODE = '23514';
    END IF;
  ELSE
    IF p_payment_id IS NOT NULL OR COALESCE(p_valor_pago, 0) <> 0 THEN
      RAISE EXCEPTION 'upgrade_credit_only_payload_invalid' USING ERRCODE = '23514';
    END IF;
  END IF;

  UPDATE public.financeiro_logs
     SET cobertura_inicio = v_data_transicao,
         cobertura_dias = v_dias_restantes,
         cobertura_valor = v_destino,
         plano_cobertura = v_hist.plano_novo,
         credito_utilizado = v_credito,
         valor_destino_proporcional = v_destino,
         upgrade_historico_id = v_hist.id
   WHERE id = v_cobertura.id
     AND cobertura_ativa = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'upgrade_coverage_update_failed' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.assinaturas
     SET plano = v_hist.plano_novo,
         atualizado_em = pg_catalog.now()::timestamp
   WHERE id = v_assinatura.id;

  IF v_cobrado > 0 THEN
    INSERT INTO public.financeiro_logs (
      payment_id, user_id, plano, periodo, valor, moeda, origem, evento,
      external_reference, criado_em, validado, motivo_invalidacao,
      assinatura_id, cobertura_inicio, cobertura_fim, cobertura_dias, ciclo_dias,
      cobertura_valor, plano_cobertura, cobertura_ativa, operacao,
      credito_utilizado, valor_destino_proporcional, upgrade_historico_id
    )
    VALUES (
      p_payment_id, v_hist.user_id, v_hist.plano_novo, v_hist.periodo,
      v_cobrado, 'BRL', 'mercadopago', 'approved',
      p_external_reference, pg_catalog.now(), true, NULL,
      v_hist.assinatura_id, v_data_transicao, v_hist.cobertura_fim,
      v_dias_restantes, v_hist.ciclo_dias, v_destino,
      v_hist.plano_novo, false, 'upgrade',
      v_credito, v_destino, v_hist.id
    )
    RETURNING id INTO v_log_id;
  END IF;

  UPDATE public.historico_assinaturas
     SET status = 'aprovada',
         payment_id = p_payment_id,
         valor_pago = v_cobrado,
         credito_utilizado = v_credito,
         valor_destino_proporcional = v_destino,
         data_transicao = pg_catalog.now()::timestamp
   WHERE id = v_hist.id;

  RETURN pg_catalog.jsonb_build_object(
    'ok', true,
    'idempotente', false,
    'assinatura_atualizada', true,
    'sem_cobranca', (v_cobrado = 0),
    'payment_id', p_payment_id,
    'plano_anterior', v_hist.plano_antigo,
    'plano_novo', v_hist.plano_novo,
    'credito_utilizado', v_credito,
    'valor_destino_proporcional', v_destino,
    'valor_pago', v_cobrado,
    'data_fim_preservada', v_hist.cobertura_fim
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.processar_upgrade_assinatura_mercadopago(
  uuid, text, numeric, text, timestamp with time zone
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.processar_upgrade_assinatura_mercadopago(
  uuid, text, numeric, text, timestamp with time zone
) TO service_role;

COMMIT;
