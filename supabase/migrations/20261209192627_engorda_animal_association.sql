-- Associação histórica entre identidade animal e registro canônico de Engorda.
-- data_saida é o limite EXCLUSIVO do período [data_entrada, data_saida).

CREATE UNIQUE INDEX IF NOT EXISTS idx_engorda_id_user_id
  ON public.engorda (id, user_id);

CREATE TABLE public.engorda_animais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  engorda_id uuid NOT NULL,
  animal_id uuid NOT NULL,
  data_entrada date NOT NULL,
  data_saida date,
  peso_entrada_kg numeric(12, 3),
  peso_saida_kg numeric(12, 3),
  observacoes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT engorda_animais_engorda_owner_fk
    FOREIGN KEY (engorda_id, user_id)
    REFERENCES public.engorda (id, user_id)
    ON DELETE RESTRICT,

  CONSTRAINT engorda_animais_animal_owner_fk
    FOREIGN KEY (animal_id, user_id)
    REFERENCES public.animais (id, user_id)
    ON DELETE RESTRICT,

  CONSTRAINT engorda_animais_period_check
    CHECK (data_saida IS NULL OR data_saida > data_entrada),

  CONSTRAINT engorda_animais_entry_weight_positive
    CHECK (peso_entrada_kg IS NULL OR peso_entrada_kg > 0),

  CONSTRAINT engorda_animais_exit_weight_positive
    CHECK (peso_saida_kg IS NULL OR peso_saida_kg > 0),

  CONSTRAINT engorda_animais_note_length
    CHECK (observacoes IS NULL OR char_length(observacoes) <= 1000)
);

CREATE INDEX idx_engorda_animais_owner_lot_period
  ON public.engorda_animais (user_id, engorda_id, data_entrada DESC);

CREATE INDEX idx_engorda_animais_owner_animal_period
  ON public.engorda_animais (user_id, animal_id, data_entrada DESC);

CREATE UNIQUE INDEX uq_engorda_animais_one_active_per_animal
  ON public.engorda_animais (user_id, animal_id)
  WHERE data_saida IS NULL;

ALTER TABLE public.engorda_animais ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.engorda_animais FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.engorda_animais TO service_role;

CREATE OR REPLACE FUNCTION public.validar_periodo_engorda_animal()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $function$
BEGIN
  -- Serializa alterações do mesmo animal para impedir sobreposição concorrente.
  PERFORM 1
    FROM public.animais AS animal
   WHERE animal.id = NEW.animal_id
     AND animal.user_id = NEW.user_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Animal não pertence ao titular informado.'
      USING ERRCODE = '23503';
  END IF;

  IF NEW.data_saida IS NOT NULL AND NEW.data_saida <= NEW.data_entrada THEN
    RAISE EXCEPTION 'A data de saída deve ser posterior à entrada.'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.engorda_animais AS existente
     WHERE existente.user_id = NEW.user_id
       AND existente.animal_id = NEW.animal_id
       AND existente.id <> NEW.id
       AND daterange(existente.data_entrada, existente.data_saida, '[)')
           && daterange(NEW.data_entrada, NEW.data_saida, '[)')
  ) THEN
    RAISE EXCEPTION 'O animal já possui uma associação nesse período.'
      USING ERRCODE = '23P01';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.validar_periodo_engorda_animal()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.validar_periodo_engorda_animal()
  TO service_role;

CREATE TRIGGER trg_validar_periodo_engorda_animal
  BEFORE INSERT OR UPDATE OF
    user_id, engorda_id, animal_id, data_entrada, data_saida
  ON public.engorda_animais
  FOR EACH ROW
  EXECUTE FUNCTION public.validar_periodo_engorda_animal();
