-- PecuariaTech — Financeiro: unificação do read model
-- Base verificada: movimentacoes (1.245 registros) + financeiro_lancamentos (3 registros)
-- Objetivo: manter as fontes de escrita existentes e consolidar as leituras por views.
-- Sem INSERT/UPDATE/DELETE, sem tabela nova, sem mudança de RLS ou contratos de API.
-- Todas as views permanecem SECURITY INVOKER para respeitar RLS das tabelas de origem.

BEGIN;

CREATE OR REPLACE VIEW public.financeiro_movimentos_unificados_view
WITH (security_invoker = true)
AS
SELECT
  f.id,
  f.user_id,
  f.data,
  CASE
    WHEN lower(trim(f.tipo)) IN ('receita', 'entrada') THEN 'receita'
    WHEN lower(trim(f.tipo)) IN ('custo', 'despesa', 'saida', 'saída') THEN 'despesa'
    ELSE lower(trim(f.tipo))
  END::text AS tipo,
  f.valor,
  f.categoria,
  f.descricao,
  f.criado_em,
  'financeiro_lancamentos'::text AS origem
FROM public.financeiro_lancamentos f

UNION ALL

SELECT
  m.id,
  m.user_id,
  m.data_lancamento AS data,
  CASE
    WHEN lower(trim(m.tipo)) IN ('receita', 'entrada') THEN 'receita'
    WHEN lower(trim(m.tipo)) IN ('custo', 'despesa', 'saida', 'saída') THEN 'despesa'
    ELSE lower(trim(m.tipo))
  END::text AS tipo,
  m.valor,
  m.categoria,
  m.descricao,
  m.criado_em,
  'movimentacoes'::text AS origem
FROM public.movimentacoes m;

-- Read model usado pelas APIs Financeiro Básico/Profissional/Ultra e pelo DRE gerencial.
-- Saídas da API atual ("despesa") são normalizadas para "custo" no contrato por plano.
CREATE OR REPLACE VIEW public.financeiro_lancamentos_classificados_v2
WITH (security_invoker = true)
AS
SELECT
  base.id,
  base.user_id,
  base.data,
  CASE
    WHEN base.tipo = 'despesa' THEN 'custo'
    ELSE base.tipo
  END::text AS tipo,
  base.valor::numeric(14,2) AS valor,
  base.categoria,
  base.descricao,
  base.criado_em,
  pc.tipo AS conta_tipo,
  pc.biologico AS conta_biologico,
  CASE
    WHEN pc.tipo = 'receita' THEN 'RECEITA'
    WHEN pc.tipo = 'custo' AND pc.biologico = true THEN 'CUSTO_ZOOTECNICO'
    WHEN pc.tipo = 'custo' AND pc.biologico = false THEN 'CUSTO_OPERACIONAL'
    WHEN pc.tipo = 'despesa' THEN 'ADMINISTRATIVO'
    ELSE 'OUTROS'
  END::text AS grupo_gerencial
FROM public.financeiro_movimentos_unificados_view base
LEFT JOIN LATERAL (
  SELECT
    p.tipo,
    p.biologico
  FROM public.plano_contas_biofinanceiro p
  WHERE p.ativo = true
    AND lower(trim(p.nome)) =
      CASE lower(trim(coalesce(base.categoria, '')))
        WHEN 'medicamento' THEN 'medicamentos'
        WHEN 'racao' THEN 'ração'
        WHEN 'venda_boi' THEN 'venda de animais'
        WHEN 'venda gado' THEN 'venda de animais'
        WHEN 'venda bezerro' THEN 'venda de bezerro'
        WHEN 'combustivel' THEN 'energia e combustível'
        WHEN 'combustível' THEN 'energia e combustível'
        WHEN 'energia' THEN 'energia / bombas'
        WHEN 'folha' THEN 'mão de obra operacional'
        WHEN 'sal mineral' THEN 'suplementação mineral'
        ELSE lower(trim(coalesce(base.categoria, '')))
      END
  ORDER BY p.codigo
  LIMIT 1
) pc ON true;

-- Resumo geral consumido por /api/financeiro.
CREATE OR REPLACE VIEW public.vw_financeiro_resumo
WITH (security_invoker = true)
AS
SELECT
  u.user_id,
  COALESCE(sum(u.valor) FILTER (WHERE u.tipo = 'receita'), 0::numeric) AS total_receitas,
  COALESCE(sum(u.valor) FILTER (WHERE u.tipo = 'despesa'), 0::numeric) AS total_despesas,
  COALESCE(sum(u.valor) FILTER (WHERE u.tipo = 'receita'), 0::numeric)
    - COALESCE(sum(u.valor) FILTER (WHERE u.tipo = 'despesa'), 0::numeric) AS lucro,
  count(*) FILTER (WHERE u.tipo = 'receita') AS qtde_receitas,
  count(*) FILTER (WHERE u.tipo = 'despesa') AS qtde_despesas,
  COALESCE(sum(u.valor) FILTER (WHERE u.tipo = 'receita'), 0::numeric) AS receita_bruta,
  COALESCE(sum(u.valor) FILTER (WHERE u.tipo = 'despesa'), 0::numeric) AS custo_operacional,
  COALESCE(sum(u.valor) FILTER (WHERE u.tipo = 'receita'), 0::numeric)
    - COALESCE(sum(u.valor) FILTER (WHERE u.tipo = 'despesa'), 0::numeric) AS lucro_liquido
FROM public.financeiro_movimentos_unificados_view u
GROUP BY u.user_id;

-- Série mensal consumida pelas recomendações financeiras/CFO.
CREATE OR REPLACE VIEW public.financeiro_mensal_view
WITH (security_invoker = true)
AS
SELECT
  u.user_id,
  to_char(date_trunc('month', u.data::timestamp with time zone), 'YYYY-MM') AS periodo,
  COALESCE(sum(u.valor) FILTER (WHERE u.tipo = 'receita'), 0::numeric) AS receita_total,
  COALESCE(sum(u.valor) FILTER (WHERE u.tipo = 'despesa'), 0::numeric) AS custo_total,
  COALESCE(sum(u.valor) FILTER (WHERE u.tipo = 'receita'), 0::numeric)
    - COALESCE(sum(u.valor) FILTER (WHERE u.tipo = 'despesa'), 0::numeric) AS resultado_operacional
FROM public.financeiro_movimentos_unificados_view u
GROUP BY u.user_id, date_trunc('month', u.data::timestamp with time zone);

-- Resumo consolidado consumido pelas recomendações financeiras.
CREATE OR REPLACE VIEW public.financeiro_resumo_view
WITH (security_invoker = true)
AS
SELECT
  u.user_id,
  COALESCE(sum(u.valor) FILTER (WHERE u.tipo = 'receita'), 0::numeric) AS receita_total,
  COALESCE(sum(u.valor) FILTER (WHERE u.tipo = 'despesa'), 0::numeric) AS custo_total,
  COALESCE(sum(u.valor) FILTER (WHERE u.tipo = 'receita'), 0::numeric)
    - COALESCE(sum(u.valor) FILTER (WHERE u.tipo = 'despesa'), 0::numeric) AS resultado_operacional,
  CASE
    WHEN COALESCE(sum(u.valor) FILTER (WHERE u.tipo = 'receita'), 0::numeric) > 0
    THEN (
      COALESCE(sum(u.valor) FILTER (WHERE u.tipo = 'receita'), 0::numeric)
      - COALESCE(sum(u.valor) FILTER (WHERE u.tipo = 'despesa'), 0::numeric)
    ) / sum(u.valor) FILTER (WHERE u.tipo = 'receita') * 100::numeric
    ELSE 0::numeric
  END AS margem_percentual
FROM public.financeiro_movimentos_unificados_view u
GROUP BY u.user_id;

COMMIT;
