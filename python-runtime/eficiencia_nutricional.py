"""Indicadores de eficiência nutricional: cálculo puro, sem I/O ou dependências."""
from math import isfinite


def _numero(valor, minimo=0):
    if isinstance(valor, bool) or not isinstance(valor, (int, float)):
        raise ValueError("Medição numérica obrigatória")
    if not isfinite(valor) or valor < minimo:
        raise ValueError("Medição fora do domínio")
    return valor


def materia_seca_kg(massa_kg, ms_percent):
    massa = _numero(massa_kg)
    ms = _numero(ms_percent)
    if not 0 < ms <= 100:
        raise ValueError("Matéria seca deve estar entre 0 e 100%")
    return massa * ms / 100


def consumo_medido_ms(fornecido_kg, fornecido_ms_pct, sobras_kg,
                      sobras_ms_pct, perdas_kg, perdas_ms_pct):
    """Balanço de cocho; não mede ingestão de pasto não monitorado."""
    fornecido = materia_seca_kg(fornecido_kg, fornecido_ms_pct)
    sobras = materia_seca_kg(sobras_kg, sobras_ms_pct)
    perdas = materia_seca_kg(perdas_kg, perdas_ms_pct)
    if sobras + perdas > fornecido:
        raise ValueError("Saídas superiores à oferta")
    return fornecido - sobras - perdas


def indicadores_periodo(*, consumo_ms_kg, animal_dias, ganho_kg,
                        custo_alimentar_rs, cobertura_integral):
    """Totais da mesma população e janela; cobertura integral é pré-requisito."""
    if cobertura_integral is not True:
        raise ValueError("Cobertura integral de consumo não confirmada")
    consumo = _numero(consumo_ms_kg)
    dias = _numero(animal_dias)
    if dias <= 0:
        raise ValueError("Animal-dias deve ser positivo")
    if isinstance(ganho_kg, bool) or not isinstance(ganho_kg, (int, float)) or not isfinite(ganho_kg):
        raise ValueError("Ganho inválido")
    custo = None if custo_alimentar_rs is None else _numero(custo_alimentar_rs)
    return {
        "consumo_real_ms_kg_dia": consumo / dias,
        "conversao_alimentar_real": consumo / ganho_kg if ganho_kg > 0 else None,
        "custo_por_kg_ganho": custo / ganho_kg if custo is not None and ganho_kg > 0 else None,
        "car_ou_rfi": None,
    }


def residual_individual(*, cms_observado_kg_dia, cms_predito_kg_dia):
    """Residual aritmético; só constitui CAR após validação do modelo e da prova."""
    return _numero(cms_observado_kg_dia) - _numero(cms_predito_kg_dia)
