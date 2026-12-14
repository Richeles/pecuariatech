\set ON_ERROR_STOP on
BEGIN;

DO $$
BEGIN
  IF current_database() <> 'pecuariatech_ci' THEN
    RAISE EXCEPTION 'Este teste exige o banco efêmero pecuariatech_ci';
  END IF;
END;
$$;

CREATE TABLE public.assinaturas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE,
  plano text NOT NULL,
  status text NOT NULL CHECK (status IN ('ativo', 'cancelado', 'expirado')),
  valor_pago numeric NOT NULL,
  data_inicio date NOT NULL,
  data_fim date NOT NULL,
  criado_em timestamp,
  atualizado_em timestamp
);

CREATE TABLE public.financeiro_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  plano text NOT NULL,
  periodo text NOT NULL,
  valor numeric NOT NULL,
  moeda text NOT NULL,
  origem text NOT NULL,
  evento text NOT NULL,
  payment_id text NOT NULL UNIQUE,
  external_reference text NOT NULL,
  criado_em timestamptz NOT NULL,
  validado boolean NOT NULL,
  motivo_invalidacao text
);

\ir fixtures/mercadopago-ativacao-rpc.sql

CREATE TEMP TABLE compras_simuladas (
  plano text NOT NULL,
  periodo text NOT NULL,
  nivel integer NOT NULL,
  user_id uuid NOT NULL DEFAULT gen_random_uuid(),
  payment_id text NOT NULL DEFAULT gen_random_uuid()::text,
  dias_aprovacao timestamptz NOT NULL DEFAULT '2026-01-15T15:00:00Z',
  vencimento date NOT NULL
) ON COMMIT DROP;

INSERT INTO compras_simuladas (plano, nivel, periodo, vencimento)
SELECT planos.plano, planos.nivel, ciclos.periodo, ciclos.vencimento
FROM (VALUES ('basico', 1), ('profissional', 2), ('ultra', 3), ('empresarial', 4), ('premium_dominus', 5)) AS planos(plano, nivel)
CROSS JOIN (VALUES
  ('mensal', '2026-02-14'::date),
  ('trimestral', '2026-04-14'::date),
  ('anual', '2027-01-14'::date)
) AS ciclos(periodo, vencimento);

DO $$
DECLARE
  compra compras_simuladas%ROWTYPE;
  resultado jsonb;
  referencia text;
BEGIN
  FOR compra IN SELECT * FROM compras_simuladas LOOP
    referencia := compra.user_id::text || '|' || compra.plano || '|' || compra.periodo;

    resultado := public.processar_pagamento_mercadopago(
      compra.payment_id, compra.user_id, compra.plano, compra.periodo,
      1.23, 'BRL', referencia, compra.dias_aprovacao
    );
    IF resultado->>'assinatura_atualizada' IS DISTINCT FROM 'true' THEN
      RAISE EXCEPTION 'Ativação não foi registrada para %/%', compra.plano, compra.periodo;
    END IF;

    resultado := public.processar_pagamento_mercadopago(
      compra.payment_id, compra.user_id, compra.plano, compra.periodo,
      1.23, 'BRL', referencia, compra.dias_aprovacao
    );
    IF resultado->>'idempotente' IS DISTINCT FROM 'true' THEN
      RAISE EXCEPTION 'Uma segunda notificação não foi reconhecida para %/%', compra.plano, compra.periodo;
    END IF;

    IF NOT EXISTS (
      SELECT FROM public.assinaturas
      WHERE user_id = compra.user_id AND plano = compra.plano AND status = 'ativo'
        AND data_inicio = '2026-01-15' AND data_fim = compra.vencimento AND valor_pago = 1.23
    ) OR NOT EXISTS (
      SELECT FROM public.financeiro_logs
      WHERE payment_id = compra.payment_id AND user_id = compra.user_id
        AND plano = compra.plano AND periodo = compra.periodo AND validado
        AND evento = 'approved' AND origem = 'mercadopago'
    ) THEN
      RAISE EXCEPTION 'Assinatura e registro financeiro divergentes para %/%', compra.plano, compra.periodo;
    END IF;
  END LOOP;
END;
$$;

SELECT json_agg(json_build_object('plano', a.plano, 'periodo', c.periodo, 'nivel', c.nivel)
         ORDER BY c.nivel, c.periodo)
FROM compras_simuladas c
JOIN public.assinaturas a ON a.user_id = c.user_id AND a.status = 'ativo'
JOIN public.financeiro_logs f ON f.payment_id = c.payment_id AND f.validado;

ROLLBACK;
