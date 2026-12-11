-- Localização da pastagem para consulta climática e recomendações regionais.
-- Migração aditiva: não reescreve dados existentes nem altera RLS/views.

ALTER TABLE public.pastagem
  ADD COLUMN IF NOT EXISTS estado text,
  ADD COLUMN IF NOT EXISTS municipio text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.pastagem'::regclass
      AND conname = 'pastagem_estado_uf_check'
  ) THEN
    ALTER TABLE public.pastagem
      ADD CONSTRAINT pastagem_estado_uf_check
      CHECK (
        estado IS NULL OR estado IN (
          'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS',
          'MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC',
          'SP','SE','TO'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.pastagem'::regclass
      AND conname = 'pastagem_municipio_length_check'
  ) THEN
    ALTER TABLE public.pastagem
      ADD CONSTRAINT pastagem_municipio_length_check
      CHECK (municipio IS NULL OR char_length(btrim(municipio)) BETWEEN 2 AND 120);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.pastagem'::regclass
      AND conname = 'pastagem_coordinates_pair_check'
  ) THEN
    ALTER TABLE public.pastagem
      ADD CONSTRAINT pastagem_coordinates_pair_check
      CHECK ((latitude IS NULL AND longitude IS NULL) OR
             (latitude IS NOT NULL AND longitude IS NOT NULL));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.pastagem'::regclass
      AND conname = 'pastagem_coordinates_bounds_check'
  ) THEN
    ALTER TABLE public.pastagem
      ADD CONSTRAINT pastagem_coordinates_bounds_check
      CHECK (
        (latitude IS NULL OR latitude BETWEEN -90 AND 90) AND
        (longitude IS NULL OR longitude BETWEEN -180 AND 180)
      );
  END IF;
END $$;

COMMENT ON COLUMN public.pastagem.estado IS
  'UF da localização da pastagem; usada para referência regional de forrageiras.';
COMMENT ON COLUMN public.pastagem.municipio IS
  'Município informado pelo titular; não é inferido automaticamente.';
