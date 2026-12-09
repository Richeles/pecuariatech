import math
import time

from equacao_y.financeiro_repository import obter_financeiro
from equacao_y.rebanho_repository import obter_rebanho
from equacao_y.pastagem_repository import obter_pastagem
from equacao_y.engorda_repository import obter_engorda
from equacao_y.sanidade_repository import obter_sanidade
from equacao_y.esg_repository import obter_esg
from equacao_y.governanca_repository import obter_governanca
from equacao_y.rastreabilidade_repository import obter_rastreabilidade
from equacao_y.maturidade_digital_repository import obter_maturidade_digital
from equacao_y.compliance_repository import obter_compliance
from equacao_y.capital_intelectual_repository import obter_capital_intelectual

from motor_pi.score_pi import calcular_score_pi
from icbc.icbc import calcular_icbc
from dto.dashboard_dto import DashboardDTO


def _number_or_none(value):
    if value is None or value == "":
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


def _record_score(record):
    if not isinstance(record, dict):
        return None
    return _number_or_none(record.get("score"))


async def gerar_dashboard_dto(user_id: str) -> dict:
    start_time = time.time()
    print(f"[DTO] Iniciando para user_id: {user_id}")

    # Equação Y: todas as leituras partem das views canônicas.
    financeiro = await obter_financeiro(user_id) or {}
    rebanho = await obter_rebanho(user_id) or {}
    pastagem = await obter_pastagem(user_id) or {}
    engorda = await obter_engorda(user_id) or {}
    sanidade = await obter_sanidade(user_id) or {}
    esg = await obter_esg(user_id) or {}
    governanca = await obter_governanca(user_id) or {}
    rastreabilidade = await obter_rastreabilidade(user_id) or {}
    maturidade = await obter_maturidade_digital(user_id) or {}
    compliance = await obter_compliance(user_id) or {}
    capital = await obter_capital_intelectual(user_id) or {}

    quantidade = int(_number_or_none(rebanho.get("quantidade")) or 0)
    peso_medio = _number_or_none(rebanho.get("peso_medio")) or 0.0
    area_total = _number_or_none(pastagem.get("area_total_ha")) or 0.0

    print(
        "[DTO] Fontes operacionais: "
        f"animais={quantidade}, peso_medio={peso_medio}, "
        f"area_total_ha={area_total}, piquetes={pastagem.get('total_piquetes')}"
    )

    # Resultado/receita é uma razão financeira; não representa ROI de
    # investimento sem uma base de capital investido validada.
    receita_bruta = _number_or_none(financeiro.get("receita_bruta"))
    custo_operacional = _number_or_none(financeiro.get("custo_operacional"))
    lucro_liquido = _number_or_none(financeiro.get("lucro_liquido"))
    ebitda = _number_or_none(financeiro.get("ebitda"))

    if receita_bruta is not None and receita_bruta > 0:
        roi = (
            round((lucro_liquido / receita_bruta) * 100, 2)
            if lucro_liquido is not None
            else None
        )
        margem = (
            round(((receita_bruta - custo_operacional) / receita_bruta) * 100, 2)
            if custo_operacional is not None
            else None
        )
    else:
        roi = None
        margem = None

    print(
        "[DTO] Financeiro: "
        f"receita={receita_bruta}, custo={custo_operacional}, "
        f"resultado={lucro_liquido}, resultado_sobre_receita={roi}, "
        f"margem={margem}, ebitda={ebitda}"
    )

    # GMD: prioriza a média da própria view de Engorda.
    # O recálculo é fallback somente quando pesos e duração existem.
    gmd = _number_or_none(engorda.get("gmd_medio"))
    if gmd is None:
        peso_final = _number_or_none(engorda.get("peso_final_medio"))
        peso_inicial = _number_or_none(engorda.get("peso_inicial_medio"))
        duracao = _number_or_none(engorda.get("duracao_media"))
        if (
            peso_final is not None
            and peso_inicial is not None
            and duracao is not None
            and duracao > 0
        ):
            gmd = round((peso_final - peso_inicial) / duracao, 3)

    # Não inferir lotação efetiva a partir de cabeças por hectare ou
    # capacidade de suporte. Usar apenas medição validada na view.
    lotacao = _number_or_none(pastagem.get("lotacao_ponderada"))
    if lotacao is None:
        lotacao = _number_or_none(pastagem.get("lotacao_media"))

    # Os pesos canônicos do Score π só são aplicados quando todos os
    # seis componentes têm fonte válida. Ausência não significa nota zero.
    financeiro_score = (
        (roi + margem) / 2
        if roi is not None and margem is not None
        else None
    )
    biologico_score = (
        max(0.0, min((gmd / 1.5) * 100, 100.0))
        if gmd is not None
        else None
    )
    operacional_score = (
        max(0.0, min((lotacao / 2.0) * 100, 100.0))
        if lotacao is not None
        else None
    )
    sanidade_score = _record_score(sanidade)
    esg_score = _record_score(esg)
    governanca_score = _record_score(governanca)

    score_components = [
        financeiro_score,
        biologico_score,
        operacional_score,
        sanidade_score,
        esg_score,
        governanca_score,
    ]
    score_pi = (
        calcular_score_pi(*score_components)
        if all(value is not None for value in score_components)
        else None
    )

    # ICBC 360 exige os seis pilares com registros válidos.
    icbc_components = {
        "governanca": governanca_score,
        "esg": esg_score,
        "rastreabilidade": _record_score(rastreabilidade),
        "maturidade_digital": _record_score(maturidade),
        "compliance": _record_score(compliance),
        "capital_intelectual": _record_score(capital),
    }

    if all(value is not None for value in icbc_components.values()):
        icbc_result = await calcular_icbc(
            icbc_components["governanca"],
            icbc_components["esg"],
            icbc_components["rastreabilidade"],
            icbc_components["maturidade_digital"],
            icbc_components["compliance"],
            icbc_components["capital_intelectual"],
        )
        capital_score = _number_or_none(icbc_result.get("capital_score"))
        risco_estrutural = icbc_result.get("risco_estrutural", "indisponivel")
    else:
        capital_score = None
        risco_estrutural = "indisponivel"

    dto = DashboardDTO(
        user_id=user_id,
        roi=roi,
        margem=margem,
        ebitda=ebitda,
        gmd=gmd,
        lotacao=lotacao,
        score_pi=score_pi,
        capital_score=capital_score,
        governanca=icbc_components["governanca"],
        esg=icbc_components["esg"],
        rastreabilidade=icbc_components["rastreabilidade"],
        maturidade_digital=icbc_components["maturidade_digital"],
        compliance=icbc_components["compliance"],
        capital_intelectual=icbc_components["capital_intelectual"],
        risco_estrutural=risco_estrutural,
        quantidade=quantidade,
        peso_medio=peso_medio,
        area_total_ha=area_total,
    )

    print(
        "[DTO] Resultado: "
        f"resultado_sobre_receita={dto.roi}, margem={dto.margem}, "
        f"gmd={dto.gmd}, lotacao={dto.lotacao}, "
        f"score_pi={dto.score_pi}, capital_score={dto.capital_score}"
    )

    execution_time = int((time.time() - start_time) * 1000)
    schema = dto.to_schema(execution_time, cache_hit=False)
    return schema.to_dict()
