BEGIN;

-- Composite owner keys support tenant-safe foreign keys from the new history.
CREATE UNIQUE INDEX IF NOT EXISTS animais_id_user_id_uk
  ON public.animais (id, user_id);

CREATE UNIQUE INDEX IF NOT EXISTS piquetes_id_pastagem_user_uk
  ON public.piquetes (id, pastagem_id, user_id);

-- Engorda is a productive phase; it is not synonymous with confinement.
ALTER TABLE public.engorda_animais
  ADD COLUMN IF NOT EXISTS sistema_manejo text NOT NULL DEFAULT 'nao_informado',
  ADD COLUMN IF NOT EXISTS base_alimentar text NOT NULL DEFAULT 'nao_informada',
  ADD COLUMN IF NOT EXISTS piquete_origem_id uuid,
  ADD COLUMN IF NOT EXISTS pastagem_origem_id uuid;

DO $constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conname = 'engorda_animais_sistema_manejo_ck'
      AND conrelid = 'public.engorda_animais'::regclass
  ) THEN
    ALTER TABLE public.engorda_animais
      ADD CONSTRAINT engorda_animais_sistema_manejo_ck
      CHECK (sistema_manejo IN (
        'a_pasto', 'semi_confinamento', 'confinamento', 'nao_informado'
      ));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conname = 'engorda_animais_base_alimentar_ck'
      AND conrelid = 'public.engorda_animais'::regclass
  ) THEN
    ALTER TABLE public.engorda_animais
      ADD CONSTRAINT engorda_animais_base_alimentar_ck
      CHECK (base_alimentar IN (
        'capim_pastejado', 'capim_cortado', 'feno', 'silagem',
        'suplementacao', 'mista', 'nao_informada'
      ));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conname = 'engorda_animais_origem_pair_ck'
      AND conrelid = 'public.engorda_animais'::regclass
  ) THEN
    ALTER TABLE public.engorda_animais
      ADD CONSTRAINT engorda_animais_origem_pair_ck
      CHECK (
        (piquete_origem_id IS NULL AND pastagem_origem_id IS NULL)
        OR
        (piquete_origem_id IS NOT NULL AND pastagem_origem_id IS NOT NULL)
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conname = 'engorda_animais_origem_piquete_fk'
      AND conrelid = 'public.engorda_animais'::regclass
  ) THEN
    ALTER TABLE public.engorda_animais
      ADD CONSTRAINT engorda_animais_origem_piquete_fk
      FOREIGN KEY (piquete_origem_id, pastagem_origem_id, user_id)
      REFERENCES public.piquetes (id, pastagem_id, user_id)
      ON UPDATE RESTRICT
      ON DELETE RESTRICT;
  END IF;
END;
$constraints$;

-- Individual location history. It remains active while the animal is in a
-- pasture-based Engorda phase; the productive association is independent.
CREATE TABLE IF NOT EXISTS public.animal_piquete_historico (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  animal_id uuid NOT NULL,
  piquete_id uuid NOT NULL,
  pastagem_id uuid NOT NULL,
  data_entrada date NOT NULL,
  data_saida date,
  observacoes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT animal_piquete_historico_animal_owner_fk
    FOREIGN KEY (animal_id, user_id)
    REFERENCES public.animais (id, user_id)
    ON DELETE RESTRICT,

  CONSTRAINT animal_piquete_historico_piquete_owner_fk
    FOREIGN KEY (piquete_id, pastagem_id, user_id)
    REFERENCES public.piquetes (id, pastagem_id, user_id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,

  CONSTRAINT animal_piquete_historico_period_ck
    CHECK (data_saida IS NULL OR data_saida > data_entrada),

  CONSTRAINT animal_piquete_historico_note_length_ck
    CHECK (observacoes IS NULL OR pg_catalog.char_length(observacoes) <= 1000)
);

CREATE INDEX IF NOT EXISTS animal_piquete_historico_owner_animal_period_idx
  ON public.animal_piquete_historico (user_id, animal_id, data_entrada DESC);

CREATE INDEX IF NOT EXISTS animal_piquete_historico_owner_piquete_period_idx
  ON public.animal_piquete_historico (user_id, piquete_id, data_entrada DESC);

CREATE UNIQUE INDEX IF NOT EXISTS animal_piquete_historico_one_active_per_animal_uidx
  ON public.animal_piquete_historico (user_id, animal_id)
  WHERE data_saida IS NULL;

ALTER TABLE public.animal_piquete_historico ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.animal_piquete_historico FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.animal_piquete_historico
  FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.animal_piquete_historico
  TO service_role;

CREATE OR REPLACE FUNCTION public.validar_animal_piquete_historico()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
BEGIN
  PERFORM 1
    FROM public.animais AS animal
   WHERE animal.id = NEW.animal_id
     AND animal.user_id = NEW.user_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'animal_owner_not_found'
      USING ERRCODE = '23503';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.piquetes AS piquete
     WHERE piquete.id = NEW.piquete_id
       AND piquete.pastagem_id = NEW.pastagem_id
       AND piquete.user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'paddock_pasture_owner_mismatch'
      USING ERRCODE = '23503';
  END IF;

  IF NEW.data_saida IS NOT NULL AND NEW.data_saida <= NEW.data_entrada THEN
    RAISE EXCEPTION 'location_end_must_follow_start'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.animal_piquete_historico AS existing
     WHERE existing.user_id = NEW.user_id
       AND existing.animal_id = NEW.animal_id
       AND existing.id <> NEW.id
       AND pg_catalog.daterange(existing.data_entrada, existing.data_saida, '[)')
           && pg_catalog.daterange(NEW.data_entrada, NEW.data_saida, '[)')
  ) THEN
    RAISE EXCEPTION 'animal_location_period_overlap'
      USING ERRCODE = '23P01';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.validar_animal_piquete_historico()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.validar_animal_piquete_historico()
  TO service_role;

DROP TRIGGER IF EXISTS animal_piquete_historico_validate_trg
  ON public.animal_piquete_historico;

CREATE TRIGGER animal_piquete_historico_validate_trg
  BEFORE INSERT OR UPDATE OF
    user_id, animal_id, piquete_id, pastagem_id, data_entrada, data_saida
  ON public.animal_piquete_historico
  FOR EACH ROW
  EXECUTE FUNCTION public.validar_animal_piquete_historico();

-- Explicit location event. Selecting a UUID is the operator's confirmation;
-- the legacy text field is never converted automatically to a foreign key.
CREATE OR REPLACE FUNCTION public.registrar_movimentacao_animal_piquete(
  p_user_id uuid,
  p_animal_id uuid,
  p_piquete_id uuid,
  p_data_entrada date,
  p_observacoes text DEFAULT NULL,
  p_confirmar_piquete_textual boolean DEFAULT false
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_animal public.animais%ROWTYPE;
  v_piquete public.piquetes%ROWTYPE;
  v_atual public.animal_piquete_historico%ROWTYPE;
  v_novo_id uuid;
BEGIN
  IF p_user_id IS NULL OR p_animal_id IS NULL OR p_piquete_id IS NULL
     OR p_data_entrada IS NULL THEN
    RAISE EXCEPTION 'location_required_fields_missing'
      USING ERRCODE = '22023';
  END IF;

  IF p_observacoes IS NOT NULL AND pg_catalog.char_length(p_observacoes) > 1000 THEN
    RAISE EXCEPTION 'location_note_too_long'
      USING ERRCODE = '22023';
  END IF;

  SELECT animal.*
    INTO v_animal
    FROM public.animais AS animal
   WHERE animal.id = p_animal_id
     AND animal.user_id = p_user_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'animal_owner_not_found'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT piquete.*
    INTO v_piquete
    FROM public.piquetes AS piquete
    JOIN public.pastagem AS pastagem
      ON pastagem.id = piquete.pastagem_id AND pastagem.user_id = piquete.user_id
   WHERE piquete.id = p_piquete_id
     AND piquete.user_id = p_user_id
   FOR SHARE OF piquete, pastagem;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'paddock_not_owned_or_not_linked_to_pasture'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT location.*
    INTO v_atual
    FROM public.animal_piquete_historico AS location
   WHERE location.user_id = p_user_id
     AND location.animal_id = p_animal_id
     AND location.data_saida IS NULL
   FOR UPDATE;

  IF FOUND THEN
    IF p_data_entrada < v_atual.data_entrada THEN
      RAISE EXCEPTION 'location_event_precedes_current_location'
        USING ERRCODE = '22007';
    END IF;

    IF v_atual.piquete_id = p_piquete_id THEN
      RETURN v_atual.id;
    END IF;

    IF NOT coalesce(p_confirmar_piquete_textual, false) THEN
      RAISE EXCEPTION 'paddock_change_confirmation_required'
        USING ERRCODE = 'P0001';
    END IF;

    IF p_data_entrada <= v_atual.data_entrada THEN
      RAISE EXCEPTION 'location_change_must_follow_current_start'
        USING ERRCODE = '22007';
    END IF;

    UPDATE public.animal_piquete_historico
       SET data_saida = p_data_entrada,
           updated_at = pg_catalog.now()
     WHERE id = v_atual.id
       AND user_id = p_user_id
       AND data_saida IS NULL;
  ELSE
    IF NULLIF(pg_catalog.btrim(v_animal.piquete_atual), '') IS NOT NULL
       AND pg_catalog.lower(pg_catalog.btrim(v_animal.piquete_atual))
           <> pg_catalog.lower(pg_catalog.btrim(v_piquete.nome))
       AND NOT coalesce(p_confirmar_piquete_textual, false) THEN
      RAISE EXCEPTION 'legacy_paddock_mismatch_confirmation_required'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  INSERT INTO public.animal_piquete_historico (
    user_id, animal_id, piquete_id, pastagem_id,
    data_entrada, observacoes
  )
  VALUES (
    p_user_id, p_animal_id, p_piquete_id, v_piquete.pastagem_id,
    p_data_entrada, p_observacoes
  )
  RETURNING id INTO v_novo_id;

  UPDATE public.animais
     SET piquete_atual = v_piquete.nome
   WHERE id = p_animal_id
     AND user_id = p_user_id;

  RETURN v_novo_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.registrar_movimentacao_animal_piquete(
  uuid, uuid, uuid, date, text, boolean
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_movimentacao_animal_piquete(
  uuid, uuid, uuid, date, text, boolean
) TO service_role;

-- Record the productive phase and any explicitly requested location change.
CREATE OR REPLACE FUNCTION public.registrar_engorda_animal_com_origem(
  p_user_id uuid,
  p_animal_id uuid,
  p_engorda_id uuid,
  p_data_entrada date,
  p_peso_entrada_kg numeric DEFAULT NULL,
  p_observacoes text DEFAULT NULL,
  p_sistema_manejo text DEFAULT 'nao_informado',
  p_base_alimentar text DEFAULT 'nao_informada',
  p_piquete_id uuid DEFAULT NULL,
  p_data_movimentacao date DEFAULT NULL,
  p_confirmar_piquete_atual boolean DEFAULT false,
  p_encerrar_piquete boolean DEFAULT false
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_lote public.engorda%ROWTYPE;
  v_localizacao public.animal_piquete_historico%ROWTYPE;
  v_id uuid;
  v_tem_localizacao boolean := false;
  v_sistema text := coalesce(p_sistema_manejo, 'nao_informado');
  v_base text := coalesce(p_base_alimentar, 'nao_informada');
BEGIN
  IF p_user_id IS NULL OR p_animal_id IS NULL OR p_engorda_id IS NULL
     OR p_data_entrada IS NULL THEN
    RAISE EXCEPTION 'engorda_required_fields_missing'
      USING ERRCODE = '22023';
  END IF;

  IF p_data_entrada > (pg_catalog.now() AT TIME ZONE 'America/Cuiaba')::date THEN
    RAISE EXCEPTION 'invalid_engorda_entry_date' USING ERRCODE = '22007';
  END IF;

  IF v_sistema NOT IN ('a_pasto', 'semi_confinamento', 'confinamento', 'nao_informado') THEN
    RAISE EXCEPTION 'invalid_engorda_system'
      USING ERRCODE = '22023';
  END IF;

  IF v_base NOT IN (
    'capim_pastejado', 'capim_cortado', 'feno', 'silagem',
    'suplementacao', 'mista', 'nao_informada'
  ) THEN
    RAISE EXCEPTION 'invalid_feed_base'
      USING ERRCODE = '22023';
  END IF;

  IF p_peso_entrada_kg IS NOT NULL AND p_peso_entrada_kg <= 0 THEN
    RAISE EXCEPTION 'entry_weight_must_be_positive'
      USING ERRCODE = '22023';
  END IF;

  IF p_observacoes IS NOT NULL AND pg_catalog.char_length(p_observacoes) > 1000 THEN
    RAISE EXCEPTION 'engorda_note_too_long'
      USING ERRCODE = '22023';
  END IF;

  PERFORM 1
    FROM public.animais AS animal
   WHERE animal.id = p_animal_id
     AND animal.user_id = p_user_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'animal_owner_not_found'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT lote.*
    INTO v_lote
    FROM public.engorda AS lote
   WHERE lote.id = p_engorda_id
     AND lote.user_id = p_user_id
   FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'engorda_lot_owner_not_found'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_lote.data_inicio IS NOT NULL AND p_data_entrada < v_lote.data_inicio THEN
    RAISE EXCEPTION 'engorda_entry_precedes_lot_start'
      USING ERRCODE = '22007';
  END IF;

  IF v_lote.data_fim IS NOT NULL AND p_data_entrada >= v_lote.data_fim THEN
    RAISE EXCEPTION 'engorda_entry_after_lot_end'
      USING ERRCODE = '22007';
  END IF;

  IF p_data_movimentacao IS NOT NULL AND (
    p_data_movimentacao > (pg_catalog.now() AT TIME ZONE 'America/Cuiaba')::date
    OR p_data_movimentacao > p_data_entrada
  ) THEN
    RAISE EXCEPTION 'invalid_paddock_movement_date'
      USING ERRCODE = '22007';
  END IF;

  IF p_encerrar_piquete IS TRUE THEN
    IF v_sistema NOT IN ('semi_confinamento', 'confinamento')
       OR p_piquete_id IS NULL OR p_data_movimentacao IS NULL
       OR p_confirmar_piquete_atual IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'invalid_pasture_departure'
        USING ERRCODE = '22023';
    END IF;

    UPDATE public.animal_piquete_historico
       SET data_saida = p_data_movimentacao,
           updated_at = pg_catalog.now()
     WHERE user_id = p_user_id
       AND animal_id = p_animal_id
       AND piquete_id = p_piquete_id
       AND data_saida IS NULL
       AND data_entrada < p_data_movimentacao
     RETURNING * INTO v_localizacao;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'pasture_departure_requires_active_location'
        USING ERRCODE = 'P0001';
    END IF;

    v_tem_localizacao := true;
    UPDATE public.animais
       SET piquete_atual = NULL
     WHERE id = p_animal_id AND user_id = p_user_id;
  ELSE
    IF p_piquete_id IS NOT NULL AND v_sistema <> 'a_pasto' THEN
      RAISE EXCEPTION 'paddock_registration_requires_pasture_system'
        USING ERRCODE = '22023';
    END IF;

    IF p_data_movimentacao IS NOT NULL THEN
      IF p_piquete_id IS NULL THEN
        RAISE EXCEPTION 'paddock_required_for_movement_date'
          USING ERRCODE = '22023';
      END IF;

      PERFORM public.registrar_movimentacao_animal_piquete(
        p_user_id, p_animal_id, p_piquete_id, p_data_movimentacao,
        p_observacoes, p_confirmar_piquete_atual
      );
    END IF;

    SELECT location.*
      INTO v_localizacao
      FROM public.animal_piquete_historico AS location
     WHERE location.user_id = p_user_id
       AND location.animal_id = p_animal_id
       AND location.data_entrada <= p_data_entrada
       AND (location.data_saida IS NULL OR location.data_saida > p_data_entrada)
     ORDER BY location.data_entrada DESC
     LIMIT 1
     FOR SHARE;

    v_tem_localizacao := FOUND;
    IF v_sistema = 'a_pasto' AND NOT v_tem_localizacao THEN
      RAISE EXCEPTION 'active_pasture_location_required_for_pasture_engorda'
        USING ERRCODE = 'P0001';
    END IF;
    IF p_piquete_id IS NOT NULL AND v_localizacao.piquete_id IS DISTINCT FROM p_piquete_id THEN
      RAISE EXCEPTION 'paddock_at_engorda_entry_mismatch'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  INSERT INTO public.engorda_animais (
    user_id, engorda_id, animal_id, data_entrada,
    peso_entrada_kg, observacoes, sistema_manejo, base_alimentar,
    piquete_origem_id, pastagem_origem_id
  )
  VALUES (
    p_user_id, p_engorda_id, p_animal_id, p_data_entrada,
    p_peso_entrada_kg, p_observacoes, v_sistema, v_base,
    CASE WHEN v_tem_localizacao THEN v_localizacao.piquete_id ELSE NULL END,
    CASE WHEN v_tem_localizacao THEN v_localizacao.pastagem_id ELSE NULL END
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.registrar_engorda_animal_com_origem(
  uuid, uuid, uuid, date, numeric, text, text, text, uuid, date, boolean, boolean
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_engorda_animal_com_origem(
  uuid, uuid, uuid, date, numeric, text, text, text, uuid, date, boolean, boolean
) TO service_role;

CREATE OR REPLACE FUNCTION public.encerrar_engorda_animal(
  p_user_id uuid,
  p_association_id uuid,
  p_data_saida date,
  p_peso_saida_kg numeric DEFAULT NULL,
  p_piquete_id uuid DEFAULT NULL,
  p_data_movimentacao date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_association public.engorda_animais%ROWTYPE;
  v_lot_end date;
  v_today date := (pg_catalog.now() AT TIME ZONE 'America/Cuiaba')::date;
BEGIN
  IF p_data_saida IS NULL OR p_data_saida > v_today THEN
    RAISE EXCEPTION 'invalid_engorda_exit_date' USING ERRCODE = '22007';
  END IF;
  IF (p_piquete_id IS NULL) <> (p_data_movimentacao IS NULL)
     OR p_data_movimentacao < p_data_saida OR p_data_movimentacao > v_today THEN
    RAISE EXCEPTION 'invalid_pasture_return_date' USING ERRCODE = '22007';
  END IF;

  -- Acquire the animal lock before updating its association or location.
  PERFORM 1
    FROM public.animais AS animal
    JOIN public.engorda_animais AS association
      ON association.animal_id = animal.id AND association.user_id = animal.user_id
   WHERE association.id = p_association_id AND animal.user_id = p_user_id
   FOR UPDATE OF animal;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'engorda_association_not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_association
    FROM public.engorda_animais
   WHERE id = p_association_id AND user_id = p_user_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'engorda_association_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_association.data_saida IS NOT NULL THEN
    RAISE EXCEPTION 'engorda_association_closed' USING ERRCODE = 'P0001';
  END IF;

  SELECT data_fim INTO v_lot_end
    FROM public.engorda
   WHERE id = v_association.engorda_id AND user_id = p_user_id
   FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'engorda_lot_owner_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF p_data_saida <= v_association.data_entrada
     OR p_data_saida > v_lot_end THEN
    RAISE EXCEPTION 'invalid_engorda_exit_date' USING ERRCODE = '22007';
  END IF;

  IF p_piquete_id IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.engorda_animais
       WHERE user_id = p_user_id
         AND animal_id = v_association.animal_id
         AND id <> p_association_id
         AND data_entrada <= p_data_movimentacao
         AND (data_saida IS NULL OR data_saida > p_data_movimentacao)
    ) THEN
      RAISE EXCEPTION 'pasture_return_conflicts_with_engorda' USING ERRCODE = '23P01';
    END IF;

    -- The API supplies a paddock only after explicit confirmation.
    PERFORM public.registrar_movimentacao_animal_piquete(
      p_user_id, v_association.animal_id, p_piquete_id, p_data_movimentacao, NULL, true
    );
  END IF;

  UPDATE public.engorda_animais
     SET data_saida = p_data_saida,
         peso_saida_kg = p_peso_saida_kg,
         updated_at = pg_catalog.now()
   WHERE id = p_association_id AND user_id = p_user_id
   RETURNING * INTO v_association;

  RETURN pg_catalog.to_jsonb(v_association);
END;
$function$;

REVOKE ALL ON FUNCTION public.encerrar_engorda_animal(uuid, uuid, date, numeric, uuid, date)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.encerrar_engorda_animal(uuid, uuid, date, numeric, uuid, date)
  TO service_role;

COMMIT;
