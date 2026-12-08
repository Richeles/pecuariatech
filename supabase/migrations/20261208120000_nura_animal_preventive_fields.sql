-- NURA Preventiva 360° — campos individuais de nascimento e vacinação.
-- Alteração exclusivamente aditiva: sem backfill, DROP, NOT NULL, índices ou RLS.
-- Mantém os registros atuais e permite consumidores antigos continuarem lendo as mesmas colunas.

BEGIN;

ALTER TABLE public.animais
  ADD COLUMN IF NOT EXISTS data_nascimento date;

ALTER TABLE public.animal_tratamentos
  ADD COLUMN IF NOT EXISTS imunogeno text,
  ADD COLUMN IF NOT EXISTS lote_imunogeno text,
  ADD COLUMN IF NOT EXISTS responsavel_tecnico text,
  ADD COLUMN IF NOT EXISTS proxima_dose date;

COMMENT ON COLUMN public.animais.data_nascimento IS
  'Data de nascimento informada e validada para acompanhamento individual NURA. NULL significa não informado.';

COMMENT ON COLUMN public.animal_tratamentos.imunogeno IS
  'Identificação do imunógeno/vacina efetivamente aplicado. Não inferir a partir de descrição genérica.';

COMMENT ON COLUMN public.animal_tratamentos.lote_imunogeno IS
  'Lote do imunógeno/vacina utilizado na aplicação.';

COMMENT ON COLUMN public.animal_tratamentos.responsavel_tecnico IS
  'Profissional responsável pela aplicação, conforme registro informado.';

COMMENT ON COLUMN public.animal_tratamentos.proxima_dose IS
  'Próxima dose informada pelo responsável técnico, quando aplicável. Não é calculada automaticamente.';

COMMIT;
