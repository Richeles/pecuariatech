"""Pure, auditable calculations for Motor π.

This module has no Supabase, FastAPI or filesystem dependencies so the
financial and herd calculations can be tested without persistence.
"""
from __future__ import annotations

import re
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Any, Iterable

CENT = Decimal("0.01")
ZERO = Decimal("0.00")


def _decimal_financeiro(value: Any) -> Decimal:
    try:
        amount = Decimal(str(value if value is not None else "0"))
        if not amount.is_finite():
            return ZERO
        return amount.quantize(CENT, rounding=ROUND_HALF_UP)
    except (InvalidOperation, TypeError, ValueError):
        return ZERO


def _decimal_operacional(value: Any, allow_negative: bool = False) -> Decimal | None:
    if value is None or str(value).strip() == "":
        return None
    try:
        amount = Decimal(str(value))
        if not amount.is_finite() or (amount < 0 and not allow_negative):
            return None
        return amount
    except (InvalidOperation, TypeError, ValueError):
        return None


def numero_json(value: Decimal | None, casas: int = 2) -> float | None:
    if value is None:
        return None
    quant = Decimal("1").scaleb(-casas)
    return float(value.quantize(quant, rounding=ROUND_HALF_UP))


def _media_decimal(values: Iterable[Decimal], casas: int = 2) -> Decimal | None:
    values = list(values)
    if not values:
        return None
    quant = Decimal("1").scaleb(-casas)
    return (sum(values, Decimal("0")) / Decimal(len(values))).quantize(
        quant, rounding=ROUND_HALF_UP
    )


def analisar_financeiro(registros: list[dict[str, Any]]) -> dict[str, Any]:
    total_receitas = sum(
        (_decimal_financeiro(row.get("valor")) for row in registros if row.get("tipo") == "receita"),
        ZERO,
    )
    total_despesas = sum(
        (_decimal_financeiro(row.get("valor")) for row in registros if row.get("tipo") == "despesa"),
        ZERO,
    )
    resultado = total_receitas - total_despesas
    margem = (
        (resultado / total_receitas * Decimal("100")).quantize(CENT, rounding=ROUND_HALF_UP)
        if total_receitas > 0 else None
    )
    resultado_sobre_despesas = (
        (resultado / total_despesas * Decimal("100")).quantize(CENT, rounding=ROUND_HALF_UP)
        if total_despesas > 0 else None
    )

    monthly: dict[str, dict[str, Any]] = {}
    category_totals: dict[tuple[str, str], dict[str, Any]] = {}
    despesas_por_categoria: dict[str, Decimal] = {}
    receitas_por_categoria: dict[str, Decimal] = {}
    categorias: dict[str, Decimal] = {}

    for row in registros:
        tipo = str(row.get("tipo") or "").strip().lower()
        if tipo not in {"receita", "despesa"}:
            continue

        valor = _decimal_financeiro(row.get("valor"))
        categoria = str(row.get("categoria") or "").strip()

        if categoria:
            categorias[categoria] = categorias.get(categoria, ZERO) + valor
            destino = despesas_por_categoria if tipo == "despesa" else receitas_por_categoria
            destino[categoria] = destino.get(categoria, ZERO) + valor
            key = (tipo, categoria)
            item = category_totals.setdefault(key, {"valor": ZERO, "quantidade": 0})
            item["valor"] += valor
            item["quantidade"] += 1

        data = str(row.get("data_lancamento") or "")
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", data):
            mes = data[:7]
            item_mes = monthly.setdefault(
                mes, {"receitas": ZERO, "despesas": ZERO, "quantidade": 0}
            )
            item_mes["receitas" if tipo == "receita" else "despesas"] += valor
            item_mes["quantidade"] += 1

    mensal = []
    acumulado = ZERO
    for mes, valores in sorted(monthly.items()):
        resultado_mes = valores["receitas"] - valores["despesas"]
        acumulado += resultado_mes
        mensal.append({
            "mes": mes,
            "receitas": numero_json(valores["receitas"]),
            "despesas": numero_json(valores["despesas"]),
            "resultado": numero_json(resultado_mes),
            "acumulado": numero_json(acumulado),
            "lancamentos": valores["quantidade"],
        })

    categorias_analiticas = []
    for (natureza, nome), item in sorted(
        category_totals.items(), key=lambda entry: (entry[0][0], -entry[1]["valor"])
    ):
        base = total_receitas if natureza == "receita" else total_despesas
        percentual = (
            (item["valor"] / base * Decimal("100")).quantize(CENT, rounding=ROUND_HALF_UP)
            if base > 0 else None
        )
        categorias_analiticas.append({
            "tipo": natureza,
            "categoria": nome,
            "valor": numero_json(item["valor"]),
            "percentual_do_tipo": numero_json(percentual),
            "lancamentos": item["quantidade"],
        })

    cobertura_categoria = (
        round(
            sum(1 for row in registros if str(row.get("categoria") or "").strip())
            / len(registros) * 100,
            2,
        )
        if registros else 0
    )

    payload = {
        "tipo": "financeiro",
        "metodo_precisao": "Decimal com arredondamento HALF_UP a centavos",
        "metricas": {
            "receita_total": numero_json(total_receitas),
            "despesa_total": numero_json(total_despesas),
            "resultado": numero_json(resultado),
            "margem_percentual": numero_json(margem),
            "resultado_sobre_despesas_percentual": numero_json(resultado_sobre_despesas),
            "quantidade_lancamentos": len(registros),
            "quantidade_receitas": sum(1 for row in registros if row.get("tipo") == "receita"),
            "quantidade_despesas": sum(1 for row in registros if row.get("tipo") == "despesa"),
        },
        "mensal": mensal,
        "categorias": categorias_analiticas,
        "cobertura_categoria_percentual": cobertura_categoria,
    }

    return {
        "total_receitas_decimal": total_receitas,
        "total_despesas_decimal": total_despesas,
        "resultado_decimal": resultado,
        "margem_decimal": margem,
        "resultado_sobre_despesas_decimal": resultado_sobre_despesas,
        "roi": numero_json(resultado_sobre_despesas),
        "categorias": categorias,
        "despesas_por_categoria": despesas_por_categoria,
        "receitas_por_categoria": receitas_por_categoria,
        "payload": payload,
    }


def analisar_rebanho(registros: list[dict[str, Any]]) -> dict[str, Any]:
    pesos_entrada = [
        value for value in (_decimal_operacional(row.get("peso_entrada")) for row in registros)
        if value is not None
    ]
    pesos_atuais = [
        value for value in (_decimal_operacional(row.get("peso_atual")) for row in registros)
        if value is not None
    ]
    # Negative GMD is valid and indicates average daily weight loss.
    gmd_informados = [
        value for value in (
            _decimal_operacional(row.get("gmd"), allow_negative=True) for row in registros
        )
        if value is not None
    ]

    def distribuicao(campo: str) -> list[dict[str, Any]]:
        grupos: dict[str, int] = {}
        for row in registros:
            chave = str(row.get(campo) or "(Não informado)").strip()
            grupos[chave] = grupos.get(chave, 0) + 1
        return [
            {"categoria": chave, "quantidade": quantidade}
            for chave, quantidade in sorted(
                grupos.items(), key=lambda item: (-item[1], item[0])
            )
        ]

    resumo = {
        "animais": len(registros),
        "com_peso_entrada": len(pesos_entrada),
        "peso_entrada_medio_kg": numero_json(_media_decimal(pesos_entrada)),
        "com_peso_atual": len(pesos_atuais),
        "peso_atual_medio_kg": numero_json(_media_decimal(pesos_atuais)),
        "peso_atual_total_informado_kg": numero_json(sum(pesos_atuais, Decimal("0"))),
        "com_gmd_informado": len(gmd_informados),
        "gmd_medio_informado_kg_dia": numero_json(_media_decimal(gmd_informados, casas=3), casas=3),
        "gmd_calculado": False,
    }
    return {
        "tipo": "rebanho",
        "resumo": resumo,
        "distribuicao": {
            "lote": distribuicao("lote"),
            "raca": distribuicao("raca"),
            "sexo": distribuicao("sexo"),
        },
        "criterio": (
            "Médias calculadas somente sobre campos existentes; GMD não é inferido "
            "sem datas de pesagem."
        ),
    }
