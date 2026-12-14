from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

from core.omega.motors.analytics import analisar_financeiro


class LancamentoLote(BaseModel):
    tipo: Literal["receita", "despesa"]
    valor: Annotated[str, StringConstraints(pattern=r"^[0-9]{1,12}(\.[0-9]{1,2})?$")]


LancamentosLote = Annotated[list[LancamentoLote], Field(min_length=1, max_length=500)]


def calcular_financeiro_lote(lancamentos: list[LancamentoLote]) -> dict:
    analise = analisar_financeiro([item.model_dump() for item in lancamentos])
    receitas = analise["total_receitas_decimal"]
    despesas = analise["total_despesas_decimal"]
    tem_resultado = receitas > 0 and despesas > 0

    return {
        "receitas_rs": format(receitas, ".2f") if receitas > 0 else None,
        "custos_despesas_rs": format(despesas, ".2f") if despesas > 0 else None,
        "resultado_rs": format(analise["resultado_decimal"], ".2f") if tem_resultado else None,
        "margem_pct": format(analise["margem_decimal"], ".2f") if tem_resultado else None,
    }
