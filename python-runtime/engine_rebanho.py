# =========================================================
# PECUARIATECH
# ENGINE REBANHO AI
# ULTRA BIOLOGICAL COGNITIVE ENGINE
#
# Compatibilidade:
# - Mantém a função correlacionar_rebanho e os campos históricos.
# - Zero explícito continua sendo uma medição válida.
# - Campo ausente/None não é convertido em zero.
# - Score global só é calculado quando todas as métricas usadas
#   pelas regras legadas foram fornecidas.
# =========================================================

import math


def _numero_opcional(valor):
    if valor is None or valor == "":
        return None

    try:
        numero = float(valor)
    except (TypeError, ValueError):
        return None

    return numero if math.isfinite(numero) else None


def correlacionar_rebanho(payload):
    # =====================================================
    # INPUTS — AUSÊNCIA NÃO É ZERO
    # =====================================================

    peso = _numero_opcional(payload.get("peso"))
    ganho = _numero_opcional(payload.get("ganho"))
    pressao = _numero_opcional(payload.get("pressao"))
    temperatura = _numero_opcional(payload.get("temperatura"))
    sanidade = _numero_opcional(payload.get("sanidade"))

    metricas = {
        "ganho": ganho,
        "pressao": pressao,
        "temperatura": temperatura,
        "sanidade": sanidade,
    }

    metricas_disponiveis = [
        nome for nome, valor in metricas.items() if valor is not None
    ]
    metricas_pendentes = [
        nome for nome, valor in metricas.items() if valor is None
    ]
    diagnostico_completo = len(metricas_pendentes) == 0

    advisory = []
    decisao = None

    # =====================================================
    # ANÁLISE PARCIAL
    # =====================================================

    if not diagnostico_completo:
        if ganho is not None and ganho < 0.4:
            advisory.append(
                "O GMD informado está abaixo do parâmetro operacional configurado; "
                "confira pesagens, intervalo e unidade antes de agir."
            )

        if pressao is not None and pressao > 0.85:
            advisory.append(
                "A pressão animal informada superou o parâmetro interno configurado; "
                "confira lotação, área e capacidade de suporte."
            )

        if temperatura is not None and temperatura > 34:
            advisory.append(
                "A temperatura informada ultrapassou o limite de triagem legado. "
                "Avalie também umidade, vento, radiação, sombra e acesso à água."
            )

        if sanidade is not None and sanidade < 70:
            advisory.append(
                "O indicador de sanidade informado está abaixo do parâmetro interno; "
                "encaminhe os registros ao responsável técnico."
            )

        nomes = {
            "ganho": "GMD validado em kg/dia",
            "pressao": "pressão animal e capacidade de suporte",
            "temperatura": "temperatura ambiental da propriedade",
            "sanidade": "indicador sanitário atualizado",
        }
        pendentes = ", ".join(nomes[item] for item in metricas_pendentes)

        advisory.append(
            "Diagnóstico parcial: faltam dados verificáveis para calcular "
            "score biológico, risco global e compliance."
        )
        advisory.append("Métricas pendentes: " + pendentes + ".")

        return {
            "executivo": (
                "Dados operacionais recebidos; diagnóstico biológico parcial."
            ),
            "operacional": (
                "A análise utilizou somente métricas numéricas explicitamente fornecidas."
            ),
            "tatico": (
                "Complete as métricas pendentes e valide os registros com o responsável técnico."
            ),
            "decisao_recomendada": None,
            "score_biologico": None,
            "risco": "INDETERMINADO",
            "compliance": None,
            "peso": peso,
            "ganho": ganho,
            "pressao": pressao,
            "temperatura": temperatura,
            "sanidade": sanidade,
            "diagnostico_completo": False,
            "metricas_disponiveis": metricas_disponiveis,
            "metricas_pendentes": metricas_pendentes,
            "advisory": advisory,
        }

    # =====================================================
    # ANÁLISE COMPLETA — REGRAS HISTÓRICAS PRESERVADAS
    # Executada somente quando todas as entradas estão presentes.
    # =====================================================

    score_biologico = 96
    risco = "BAIXO"
    compliance = 94

    decisao = "Estrutura biológica estabilizada."

    executivo = "Governança biológica preservada."
    operacional = "Rastreabilidade contínua ativa."
    tatico = "Motor cognitivo sincronizado."

    # PRESSÃO ANIMAL
    if pressao > 0.85:
        score_biologico -= 18
        risco = "MODERADO"
        advisory.append("Alta pressão animal detectada.")
        decisao = "Revisar lotação e capacidade de suporte."

    # TEMPERATURA
    if temperatura > 34:
        score_biologico -= 10
        advisory.append(
            "Temperatura acima do parâmetro legado; avaliar umidade, vento, "
            "radiação, sombra e disponibilidade de água."
        )

    # SANIDADE
    if sanidade < 70:
        score_biologico -= 22
        compliance -= 15
        risco = "ALTO"
        advisory.append("Baixa conformidade no indicador sanitário informado.")
        decisao = "Encaminhar os registros ao responsável técnico."

    # GANHO DE PESO
    if ganho < 0.4:
        score_biologico -= 8
        advisory.append(
            "Ganho de peso abaixo do parâmetro operacional configurado."
        )

    score_biologico = max(0, score_biologico)

    return {
        "executivo": executivo,
        "operacional": operacional,
        "tatico": tatico,
        "decisao_recomendada": decisao,
        "score_biologico": score_biologico,
        "risco": risco,
        "compliance": compliance,
        "peso": peso,
        "ganho": ganho,
        "pressao": pressao,
        "temperatura": temperatura,
        "sanidade": sanidade,
        "diagnostico_completo": True,
        "metricas_disponiveis": metricas_disponiveis,
        "metricas_pendentes": [],
        "advisory": advisory,
    }
