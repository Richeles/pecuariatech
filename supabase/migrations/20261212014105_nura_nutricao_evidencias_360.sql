-- NURA Nutrição Inteligente 360°
-- Estrutura aditiva para ficha zootécnica por lote e histórico de evidências laboratoriais.
-- Não altera registros existentes, views, contratos legados ou dados reais da fazenda.

CREATE TABLE IF NOT EXISTS public.nutricao_analises (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  engorda_id uuid NULL REFERENCES public.engorda(id) ON DELETE SET NULL,
  item_id uuid NULL REFERENCES public.nutricao_itens(id) ON DELETE SET NULL,
  piquete_id uuid NULL REFERENCES public.piquetes(id) ON DELETE SET NULL,
  identificacao_amostra text NULL,
  nome_amostra text NOT NULL,
  tipo_amostra text NOT NULL,
  origem_dado text NOT NULL,
  base_materia text NOT NULL,
  data_coleta date NOT NULL,
  data_analise date NULL,
  laboratorio text NULL,
  metodo_analitico text NULL,
  materia_seca_percent numeric NULL,
  proteina_bruta_percent numeric NULL,
  fdn_percent numeric NULL,
  fda_percent numeric NULL,
  extrato_etereo_percent numeric NULL,
  materia_mineral_percent numeric NULL,
  ndt_percent numeric NULL,
  energia_mcal_kg numeric NULL,
  calcio_percent numeric NULL,
  fosforo_percent numeric NULL,
  sodio_percent numeric NULL,
  enxofre_percent numeric NULL,
  documento_nome text NULL,
  documento_referencia text NULL,
  observacoes text NULL,
  status_validacao text NOT NULL DEFAULT 'pendente',
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT nutricao_analises_tipo_check
    CHECK (tipo_amostra IN ('suplemento','concentrado','volumoso','forragem','silagem','pastagem','outro')),
  CONSTRAINT nutricao_analises_origem_check
    CHECK (origem_dado IN ('laboratorio','garantia_fabricante','tabela_referencia','informado')),
  CONSTRAINT nutricao_analises_base_check
    CHECK (base_materia IN ('materia_seca','materia_natural')),
  CONSTRAINT nutricao_analises_status_check
    CHECK (status_validacao IN ('pendente','validado','rejeitado')),
  CONSTRAINT nutricao_analises_data_check
    CHECK (data_analise IS NULL OR data_analise >= data_coleta),
  CONSTRAINT nutricao_analises_percentuais_check
    CHECK (
      (materia_seca_percent IS NULL OR materia_seca_percent BETWEEN 0 AND 100) AND
      (proteina_bruta_percent IS NULL OR proteina_bruta_percent BETWEEN 0 AND 100) AND
      (fdn_percent IS NULL OR fdn_percent BETWEEN 0 AND 100) AND
      (fda_percent IS NULL OR fda_percent BETWEEN 0 AND 100) AND
      (extrato_etereo_percent IS NULL OR extrato_etereo_percent BETWEEN 0 AND 100) AND
      (materia_mineral_percent IS NULL OR materia_mineral_percent BETWEEN 0 AND 100) AND
      (ndt_percent IS NULL OR ndt_percent BETWEEN 0 AND 100) AND
      (calcio_percent IS NULL OR calcio_percent BETWEEN 0 AND 100) AND
      (fosforo_percent IS NULL OR fosforo_percent BETWEEN 0 AND 100) AND
      (sodio_percent IS NULL OR sodio_percent BETWEEN 0 AND 100) AND
      (enxofre_percent IS NULL OR enxofre_percent BETWEEN 0 AND 100)
    ),
  CONSTRAINT nutricao_analises_energia_check
    CHECK (energia_mcal_kg IS NULL OR energia_mcal_kg BETWEEN 0 AND 10),
  CONSTRAINT nutricao_analises_amostra_nome_check
    CHECK (char_length(btrim(nome_amostra)) BETWEEN 2 AND 160)
);

CREATE INDEX IF NOT EXISTS nutricao_analises_owner_data_idx
  ON public.nutricao_analises (owner_id, data_coleta DESC);
CREATE INDEX IF NOT EXISTS nutricao_analises_engorda_idx
  ON public.nutricao_analises (owner_id, engorda_id, data_coleta DESC);
CREATE INDEX IF NOT EXISTS nutricao_analises_item_idx
  ON public.nutricao_analises (owner_id, item_id, data_coleta DESC);
CREATE INDEX IF NOT EXISTS nutricao_analises_piquete_idx
  ON public.nutricao_analises (owner_id, piquete_id, data_coleta DESC);

CREATE TABLE IF NOT EXISTS public.engorda_fichas_zootecnicas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  engorda_id uuid NOT NULL REFERENCES public.engorda(id) ON DELETE CASCADE,
  data_referencia date NOT NULL DEFAULT CURRENT_DATE,
  quantidade_animais integer NULL,
  peso_medio_kg numeric NULL,
  raca_grupo_genetico text NULL,
  categoria_sexual text NULL,
  idade_media_meses numeric NULL,
  sistema_producao text NULL,
  objetivo text NULL,
  gmd_desejado_kg_dia numeric NULL,
  forragem_base text NULL,
  forragem_analise_id uuid NULL REFERENCES public.nutricao_analises(id) ON DELETE SET NULL,
  observacoes text NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT engorda_fichas_quantidade_check
    CHECK (quantidade_animais IS NULL OR quantidade_animais BETWEEN 1 AND 1000000),
  CONSTRAINT engorda_fichas_peso_check
    CHECK (peso_medio_kg IS NULL OR peso_medio_kg BETWEEN 1 AND 2000),
  CONSTRAINT engorda_fichas_idade_check
    CHECK (idade_media_meses IS NULL OR idade_media_meses BETWEEN 0 AND 600),
  CONSTRAINT engorda_fichas_gmd_check
    CHECK (gmd_desejado_kg_dia IS NULL OR gmd_desejado_kg_dia BETWEEN 0 AND 5),
  CONSTRAINT engorda_fichas_sexo_check
    CHECK (categoria_sexual IS NULL OR categoria_sexual IN ('machos_inteiros','machos_castrados','femeas','misto')),
  CONSTRAINT engorda_fichas_texto_check
    CHECK (
      (raca_grupo_genetico IS NULL OR char_length(btrim(raca_grupo_genetico)) <= 160) AND
      (sistema_producao IS NULL OR char_length(btrim(sistema_producao)) <= 100) AND
      (objetivo IS NULL OR char_length(btrim(objetivo)) <= 160) AND
      (forragem_base IS NULL OR char_length(btrim(forragem_base)) <= 160)
    )
);

CREATE INDEX IF NOT EXISTS engorda_fichas_owner_lote_idx
  ON public.engorda_fichas_zootecnicas (user_id, engorda_id, data_referencia DESC);

-- Tabelas utilizadas exclusivamente pelas APIs autenticadas do servidor.
-- O service_role é explicitamente autorizado; clientes públicos não recebem GRANT.
ALTER TABLE public.nutricao_analises ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.engorda_fichas_zootecnicas ENABLE ROW LEVEL SECURITY;
GRANT ALL ON TABLE public.nutricao_analises TO service_role;
GRANT ALL ON TABLE public.engorda_fichas_zootecnicas TO service_role;

COMMENT ON TABLE public.nutricao_analises IS
  'Histórico de análises de alimentos e forragens. Valores são evidências registradas e não são automaticamente considerados validados.';
COMMENT ON COLUMN public.nutricao_analises.base_materia IS
  'Base declarada pelo laudo: matéria_seca ou matéria_natural. Não converter sem fator de matéria seca comprovado.';
COMMENT ON TABLE public.engorda_fichas_zootecnicas IS
  'Snapshots históricos da ficha zootécnica do lote; cada salvamento cria um novo registro.';
