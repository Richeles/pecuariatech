"""BR-CORTE 2023 deterministic requirement engine.

Scope currently homologated:
- Zebu cattle
- Intact males
- Feedlot / confinement
- Growing and finishing animals

The implementation follows the worked example published in BR-CORTE 2023,
Chapter 17, and the associated intake equations in Chapter 2. The model is
deliberately explicit about unsupported categories and does not formulate a
ration or prescribe supplement doses.

Primary references:
- Valadares Filho et al. (eds.), BR-CORTE, 4th ed., 2023, Chapters 2, 8, 9, 17.
  DOI: 10.26626/978-85-8179-192-0.2023.B001
  https://editorascienza.com.br/brcorte_2023/pt/br_corte_2023_pt.pdf
- Official calculation spreadsheet (BR-CORTE 2023), Zenodo DOI: 10.5281/zenodo.8229833
  License declared on Zenodo: CC BY 4.0.
"""

from __future__ import annotations

import math
import unicodedata
from typing import Any


MODEL_ID = "BR-CORTE-2023"
MODEL_EDITION = "4a edição (2023)"
MODEL_SCOPE = {
    "grupo_genetico": "zebuino",
    "classe_sexual": "macho_nao_castrado",
    "sistema_producao": "confinamento",
    "categoria": "crescimento_terminacao",
}
SOURCE = {
    "titulo": "Exigências Nutricionais de Zebuínos Puros e Cruzados — BR-CORTE",
    "edicao": "4a edição",
    "ano": 2023,
    "capitulos": [2, 8, 9, 17],
    "doi": "10.26626/978-85-8179-192-0.2023.B001",
    "url": "https://editorascienza.com.br/brcorte_2023/pt/br_corte_2023_pt.pdf",
    "planilha_url": "https://zenodo.org/records/8229833",
    "planilha_licenca": "CC BY 4.0",
}


class BrCorteInputError(ValueError):
    """Input is invalid or outside the model scope currently implemented."""


def _finite_number(value: Any, field: str) -> float:
    if isinstance(value, bool):
        raise BrCorteInputError(f"{field} deve ser numérico.")
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise BrCorteInputError(f"{field} deve ser numérico.") from None
    if not math.isfinite(number):
        raise BrCorteInputError(f"{field} deve ser um número finito.")
    return number


def _normalize(value: Any) -> str:
    text = str(value or "").strip().casefold()
    decomposed = unicodedata.normalize("NFKD", text)
    return "".join(char for char in decomposed if not unicodedata.combining(char))


def _validate_scope(data: dict[str, Any]) -> None:
    group = _normalize(data.get("grupo_genetico"))
    sex = _normalize(data.get("classe_sexual"))
    system = _normalize(data.get("sistema_producao"))

    accepted_groups = {
        "zebuino", "zebu", "nelore", "nelore mocho", "nelore-mocho",
        "guzera", "tabapua", "gir", "indubrasil", "sindi",
    }
    accepted_sex = {"macho_nao_castrado", "machos_inteiros", "macho inteiro", "macho nao castrado"}
    accepted_system = {"confinamento", "confinado", "feedlot"}

    if group not in accepted_groups:
        raise BrCorteInputError(
            "Esta versão do motor está homologada somente para zebuínos puros. "
            "O grupo informado não pode ser assumido como zebuíno."
        )
    if sex not in accepted_sex:
        raise BrCorteInputError(
            "Esta versão do motor está homologada somente para machos não castrados."
        )
    if system not in accepted_system:
        raise BrCorteInputError(
            "Esta versão do motor está homologada somente para crescimento/terminação em confinamento."
        )


def calcular_brcorte_2023(data: dict[str, Any]) -> dict[str, Any]:
    """Calculate baseline intake, energy and metabolizable-protein requirements.

    Required inputs:
      peso_corporal_kg: average live body weight in kg
      gmd_kg_dia: target or observed average daily gain in kg live weight/day
      grupo_genetico, classe_sexual, sistema_producao: explicit model scope

    Optional:
      consumo_pb_kg_dia: actual crude-protein intake in kg/head/day.
      This enables the BR-CORTE microbial protein / RDP / RUP calculation,
      but is never inferred from a label or a pending lab analysis.
    """
    if not isinstance(data, dict):
        raise BrCorteInputError("O objeto de entrada do BR-CORTE é inválido.")

    _validate_scope(data)

    pc = _finite_number(data.get("peso_corporal_kg"), "peso_corporal_kg")
    gmd = _finite_number(data.get("gmd_kg_dia"), "gmd_kg_dia")

    # Conservative operational envelope based on the zebu feedlot datasets
    # summarized in BR-CORTE 2023, Chapter 2 (Tables 2.1 and 2.5).
    if not 251 <= pc <= 593:
        raise BrCorteInputError(
            "Peso corporal fora da faixa observada adotada nesta homologação (251 a 593 kg). "
            "O motor não extrapola automaticamente."
        )
    if not 0.63 <= gmd <= 2.32:
        raise BrCorteInputError(
            "GMD fora da faixa observada adotada nesta homologação (0,63 a 2,32 kg/dia). "
            "O motor não extrapola automaticamente."
        )

    # Chapter 2, Eq. 2.1: dry matter intake for zebu animals in feedlot.
    pc_metabolico = pc ** 0.75
    cms = -2.1948 + 0.08338 * pc_metabolico + 3.9328 * gmd - 0.9030 * (gmd ** 2)
    if cms <= 0:
        raise BrCorteInputError("A equação de CMS produziu resultado não positivo.")

    # Chapter 17 worked example, steps 1–2: live-to-empty-body conversions.
    gpcvz = 0.963 * (gmd ** 1.0151)
    pcj = 0.8915 * (pc ** 1.0151)
    pcvz = 0.8126 * (pcj ** 1.0134)
    # Reference PCVZ for intact zebu males in this worked-example model.
    pcvzeq = (pcvz / 517.0) * 517.0

    # Chapter 17, step 3: net energy for gain and gain efficiency.
    elg = 0.061 * (pcvzeq ** 0.75) * (gpcvz ** 1.035)
    er_prot = 1.140 * ((elg / gpcvz) ** -1.137)
    kg = 0.327 / (0.539 + er_prot)
    emg = elg / kg

    # Chapter 17, step 4: maintenance energy and maintenance efficiency.
    elm = 0.075 * (pcvz ** 0.75)
    # The official worked example applies the base environmental factor (1.0).
    # Climate/heat-load adjustment is intentionally not inferred by this engine.
    fator_ambiental = 1.0
    km = (0.513 + 0.173 * kg + 0.100 * gpcvz) * fator_ambiental
    emm = elm / km

    # Chapter 17, steps 5–7.
    em_total = emg + emm
    ed = (((em_total / cms) + 0.3032) / 0.9455) * cms
    ndt_kg_dia = ed / 4.4
    ndt_percent = (ndt_kg_dia / cms) * 100

    # Chapter 17, protein requirement example, steps 1–3.
    pmm = 3.6 * (pcj ** 0.75)
    plg = (176.01 * gpcvz) - (0.381 * (pcvzeq ** 0.75) * (gpcvz ** 1.035))
    eficiencia_proteina_ganho = 0.474
    pmg = plg / eficiencia_proteina_ganho
    pm_total = pmm + pmg

    protein_supply = None
    if data.get("consumo_pb_kg_dia") is not None:
        cpb = _finite_number(data.get("consumo_pb_kg_dia"), "consumo_pb_kg_dia")
        if cpb <= 0 or cpb > 5:
            raise BrCorteInputError(
                "consumo_pb_kg_dia deve estar entre 0 e 5 kg de PB/animal/dia."
            )
        # Chapter 17, worked example, steps 4–6.
        pbmic = -53.07 + 304.9 * cpb + 90.8 * ndt_kg_dia - 3.13 * (ndt_kg_dia ** 2)
        pdr = pbmic
        pndr = (pm_total - (pbmic * 0.64)) / 0.80
        pb_total = pdr + pndr
        protein_supply = {
            "consumo_pb_informado_kg_dia": cpb,
            "pb_microbiana_g_dia": pbmic,
            "pdr_g_dia": pdr,
            "pndr_g_dia": pndr,
            "pb_total_g_dia": pb_total,
            "base": "Consumo de PB informado no pedido; não inferido pelo motor.",
        }

    values = {
        "peso_corporal_kg": pc,
        "gmd_kg_dia": gmd,
        "consumo_ms_kg_dia": cms,
        "ganho_peso_corpo_vazio_kg_dia": gpcvz,
        "peso_corporal_jejum_kg": pcj,
        "peso_corpo_vazio_kg": pcvz,
        "peso_corpo_vazio_equivalente_kg": pcvzeq,
        "energia_liquida_ganho_mcal_dia": elg,
        "eficiencia_energia_ganho_kg": kg,
        "energia_metabolizavel_ganho_mcal_dia": emg,
        "energia_liquida_mantença_mcal_dia": elm,
        "eficiencia_energia_mantença_km": km,
        "energia_metabolizavel_mantença_mcal_dia": emm,
        "energia_metabolizavel_total_mcal_dia": em_total,
        "energia_digestivel_total_mcal_dia": ed,
        "ndt_kg_dia": ndt_kg_dia,
        "ndt_percent_ms": ndt_percent,
        "proteina_metabolizavel_mantença_g_dia": pmm,
        "proteina_liquida_ganho_g_dia": plg,
        "eficiencia_proteina_ganho": eficiencia_proteina_ganho,
        "proteina_metabolizavel_ganho_g_dia": pmg,
        "proteina_metabolizavel_total_g_dia": pm_total,
    }

    rounded = {
        key: round(value, 4)
        for key, value in values.items()
    }

    return {
        "modelo": MODEL_ID,
        "edicao": MODEL_EDITION,
        "escopo": MODEL_SCOPE,
        "status": "baseline_calculado",
        "unidades": {
            "peso": "kg",
            "gmd": "kg/animal/dia",
            "consumo_ms": "kg MS/animal/dia",
            "energia": "Mcal/animal/dia",
            "ndt": "kg NDT/animal/dia",
            "proteina": "g/animal/dia",
        },
        "resultados": rounded,
        "aporte_proteico_calculado": (
            {key: round(value, 4) if isinstance(value, (int, float)) else value
             for key, value in protein_supply.items()}
            if protein_supply else None
        ),
        "pronto_para_recomendacao": False,
        "bloqueios_recomendacao": [
            "O cálculo atual estima exigências; ainda não compara a dieta total efetivamente consumida.",
            "Não foi realizada validação técnica das análises laboratoriais.",
            "O fator ambiental da eficiência de mantença foi fixado em 1,0, conforme o exemplo de referência; não foi aplicada correção por calor, umidade, radiação ou manejo.",
            "A formulação de dose e a recomendação de suplemento ainda não estão habilitadas.",
        ],
        "premissas": [
            "Grupo genético zebuíno puro, macho não castrado, em confinamento.",
            "Fator ambiental de eficiência da mantença fixado em 1,0, como no exemplo publicado.",
            "GMD é entrada explícita do operador: pode representar meta ou medição; o motor não o estima.",
            "PCVZ equivalente usa a referência de 517 kg para o exemplo zebuíno macho não castrado.",
            "Faixa operacional desta homologação: PC 251–593 kg e GMD 0,63–2,32 kg/dia, baseada nos conjuntos de dados zebuínos em confinamento descritos no capítulo 2.",
            "O motor não converte composição em matéria natural para matéria seca sem fator de MS conhecido.",
        ],
        "equacoes": [
            {"id": "BR-CORTE-2023-C2-EQ2.1", "descricao": "CMS zebuínos em confinamento"},
            {"id": "BR-CORTE-2023-C17", "descricao": "GPCVZ, PCJ, PCVZ, PCVZeq, ELg, kg, ELm, km, EM, ED e NDT"},
            {"id": "BR-CORTE-2023-C17", "descricao": "PMm, PLg, PMg e PMtotal"},
            {"id": "BR-CORTE-2023-C17", "descricao": "PBmic, PDR e PNDR somente com consumo real de PB informado"},
        ],
        "fontes": SOURCE,
        "observacao": (
            "Este é o primeiro escopo determinístico homologável do BR-CORTE 2023 dentro da PecuariaTech. "
            "Outros grupos genéticos, classes sexuais, pastejo, vacas e bezerros permanecem bloqueados até "
            "a incorporação e homologação das respectivas equações."
        ),
    }
