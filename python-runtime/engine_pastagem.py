# =========================================================
# PecuariaTech
# Pastagem Cognitive Engine
# =========================================================

import math


def _optional_number(value):
    """Preserva ausência e rejeita valores não finitos."""
    if value is None or value == "":
        return None

    try:
        number = float(value)
    except (TypeError, ValueError):
        return None

    return number if math.isfinite(number) else None


def to_number(value):
    """Compatibilidade para cálculos após a validação de completude."""
    number = _optional_number(value)
    return number if number is not None else 0.0


# =========================================================
# ENGINE
# =========================================================

def analisar_pastagem(payload):
    payload = payload if isinstance(payload, dict) else {}

    # Nenhum indicador pode transformar ausência de dado em zero.
    ua_por_ha = _optional_number(payload.get("ua_por_ha"))
    capacidade_suporte = _optional_number(payload.get("capacidade_suporte"))
    chuva_mm = _optional_number(payload.get("chuva_mm"))
    dias_sem_chuva = _optional_number(payload.get("dias_sem_chuva"))
    recuperacao = _optional_number(payload.get("recuperacao_pasto"))

    inputs = {
        "ua_por_ha": ua_por_ha,
        "capacidade_suporte": capacidade_suporte,
        "chuva_mm": chuva_mm,
        "dias_sem_chuva": dias_sem_chuva,
        "recuperacao_pasto": recuperacao,
    }
    missing_inputs = [name for name, value in inputs.items() if value is None]

    # Falha fechada: sem as cinco fontes, não existe score nem risco conclusivo.
    if missing_inputs:
        return {
            "data_status": "insufficient_data",
            "missing_inputs": missing_inputs,
            "risco": "indeterminado",
            "pressao_bioestrutural": "dados_insuficientes",
            "estabilidade_operacional": "indeterminada",
            "risco_sanitario_operacional": "indeterminado",
            "score_estrutural": None,
            "chuva_mm": chuva_mm,
            "dias_sem_chuva": dias_sem_chuva,
            "capacidade_suporte": capacidade_suporte,
            "ua_por_ha": ua_por_ha,
            "recuperacao_pasto": recuperacao,
            "alertas": [
                "Análise não pontuada: faltam medições operacionais, climáticas ou de recuperação da forragem."
            ],
            "advisory": [
                "Registre a lotação animal atual vinculada aos piquetes.",
                "Integre chuva acumulada e dias sem chuva da localização da propriedade.",
                "Registre uma medição validada de recuperação da forragem.",
                "O score e o risco permanecem indeterminados até a completude dessas fontes.",
            ],
        }

    # =====================================================
    # SCORE BASE
    # =====================================================

    score = 94
    risco = "baixo"
    pressao = "estavel"
    estabilidade = "alta"
    alertas = []
    advisory = []

    # =====================================================
    # PRESSÃO OPERACIONAL
    # =====================================================

    if ua_por_ha > capacidade_suporte:
        risco = "medio"
        pressao = "alta"
        estabilidade = "moderada"
        score -= 20
        alertas.append("Pressão operacional acima da capacidade.")

    # =====================================================
    # SECA OPERACIONAL
    # =====================================================

    if dias_sem_chuva >= 15:
        risco = "alto"
        pressao = "critica"
        estabilidade = "baixa"
        score -= 25
        alertas.append("Período prolongado sem chuva.")

    # =====================================================
    # BAIXA RECUPERAÇÃO
    # =====================================================

    if recuperacao < 40:
        risco = "alto"
        score -= 25
        alertas.append("Recuperação vegetativa comprometida.")

    # =====================================================
    # RISCO SANITÁRIO OPERACIONAL
    # =====================================================

    risco_sanitario = "baixo"

    if ua_por_ha > capacidade_suporte and chuva_mm > 120:
        risco_sanitario = "moderado"
        alertas.append("Ambiente favorável para pressão sanitária.")

    # =====================================================
    # SCORE FLOOR
    # =====================================================

    score = max(0, score)

    # =====================================================
    # ADVISORY
    # =====================================================

    if risco == "baixo":
        advisory = [
            "Sistema biologicamente estável.",
            "Conversão operacional sustentável.",
            "Pastagem dentro da capacidade estrutural.",
        ]
    elif risco == "medio":
        advisory = [
            "Monitorar pressão operacional.",
            "Ajustar sincronismo de lotação.",
            "Avaliar recuperação da área ativa.",
        ]
    elif risco == "alto":
        advisory = [
            "Estrutura entrando em deterioração.",
            "Necessária redução da pressão operacional.",
            "Monitorar estabilidade bioestrutural.",
        ]

    # =====================================================
    # RESPONSE
    # =====================================================

    return {
        "data_status": "available",
        "missing_inputs": [],
        "risco": risco,
        "pressao_bioestrutural": pressao,
        "estabilidade_operacional": estabilidade,
        "risco_sanitario_operacional": risco_sanitario,
        "score_estrutural": score,
        "chuva_mm": chuva_mm,
        "dias_sem_chuva": dias_sem_chuva,
        "capacidade_suporte": capacidade_suporte,
        "ua_por_ha": ua_por_ha,
        "recuperacao_pasto": recuperacao,
        "alertas": alertas,
        "advisory": advisory,
    }
