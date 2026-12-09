-- Dashboard / Equação Y: resumo operacional alinhado às tabelas atuais.
-- A view é aditiva; não altera tabelas, registros nem views existentes.
-- Capacidade de suporte é exposta separadamente e não é tratada como lotação efetiva.

CREATE OR REPLACE VIEW public.vw_pastagem_operacional_resumo
WITH (security_invoker = true)
AS
WITH pastagens_por_usuario AS (
    SELECT
        user_id,
        COUNT(*)::integer AS total_pastagens,
        COALESCE(SUM(area), 0)::numeric AS area_total_ha,
        COALESCE(AVG(area), 0)::numeric AS area_media_ha,
        MAX(data_plantio) AS ultimo_plantio,
        MAX(data_ultima_adubacao) AS ultima_adubacao
    FROM public.pastagem
    WHERE user_id IS NOT NULL
    GROUP BY user_id
),
piquetes_por_usuario AS (
    SELECT
        user_id,
        COUNT(*)::integer AS total_piquetes,
        COALESCE(SUM(area_ha), 0)::numeric AS area_piquetes_ha,
        COALESCE(SUM(capacidade_ua), 0)::numeric AS capacidade_suporte_ua
    FROM public.piquetes
    WHERE user_id IS NOT NULL
    GROUP BY user_id
)
SELECT
    COALESCE(p.user_id, q.user_id) AS user_id,
    COALESCE(p.total_pastagens, 0)::integer AS total_pastagens,
    COALESCE(q.total_piquetes, 0)::integer AS total_piquetes,
    COALESCE(p.area_total_ha, 0)::numeric AS area_total_ha,
    COALESCE(p.area_media_ha, 0)::numeric AS area_media_ha,
    COALESCE(q.area_piquetes_ha, 0)::numeric AS area_piquetes_ha,
    COALESCE(q.capacidade_suporte_ua, 0)::numeric AS capacidade_suporte_ua,
    p.ultimo_plantio,
    p.ultima_adubacao
FROM pastagens_por_usuario p
FULL OUTER JOIN piquetes_por_usuario q
    ON q.user_id = p.user_id;

GRANT SELECT ON public.vw_pastagem_operacional_resumo TO service_role;

COMMENT ON VIEW public.vw_pastagem_operacional_resumo IS
'Resumo da Equação Y para pastagens e piquetes atuais. Capacidade de suporte é distinta de lotação efetiva; a view não infere UA/ha.';
