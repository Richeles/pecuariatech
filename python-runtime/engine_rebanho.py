# =========================================================
# PECUARIATECH
# ENGINE REBANHO AI
# ULTRA BIOLOGICAL COGNITIVE ENGINE
#
# Evolução NURA Preventiva:
# - Mantém correlacionar_rebanho e os campos do contrato histórico.
# - Ausência (None) nunca vira zero.
# - Regras oficiais são apresentadas com fonte e vigência.
# - Alertas preventivos não equivalem a diagnóstico ou prescrição.
# =========================================================

import math
import re
from datetime import date
from urllib.parse import urlparse


SOURCES = {
    "brucellosis_campaign": {
        "name": "MAPA — Portaria SDA/MAPA nº 1.633, de 12/06/2026",
        "url": "https://www.gov.br/agricultura/pt-br/assuntos/sanidade-animal-e-vegetal/saude-animal/programas-de-saude-animal/pncebt/principais-normas-pncebt/portaria-1-633-de-12-de-junho-de-2026.pdf",
        "date": "2026-06-12",
    },
    "brucellosis_program": {
        "name": "MAPA — PNCEBT (página oficial atualizada em 10/12/2026)",
        "url": "https://www.gov.br/agricultura/pt-br/assuntos/sanidade-animal-e-vegetal/saude-animal/programas-de-saude-animal/pncebt/arquivos/vacinacao-contra-brucelose",
        "date": "2026-12-10",
    },
    "foot_and_mouth": {
        "name": "MAPA — Vigilância à Febre Aftosa",
        "url": "https://www.gov.br/agricultura/pt-br/assuntos/sanidade-animal-e-vegetal/saude-animal/programas-de-saude-animal/febre-aftosa/combate-febre-aftosa",
        "date": "2026-07-22",
    },
    "rabies": {
        "name": "MAPA — Vacina Antirrábica",
        "url": "https://www.gov.br/agricultura/pt-br/assuntos/sanidade-animal-e-vegetal/saude-animal/programas-de-saude-animal/raiva-dos-herbivoros-e-eeb/vacina-antirrabica",
        "date": None,
    },
    "thermal_comfort": {
        "name": "Embrapa Agricultura Digital — Documentos 187 (2022)",
        "url": "https://www.infoteca.cnptia.embrapa.br/infoteca/bitstream/doc/1149714/1/Doc187-2022.pdf",
        "date": "2022-12-01",
    },
    "animal_health_dashboard": {
        "name": "MAPA — Painel Saúde Animal (dados do e-SISBRAVET)",
        "url": "https://mapa-indicadores.agricultura.gov.br/publico/extensions/Saude_animal/Saude_animal.html",
        "date": None,
    },
    "animal_health_information_system": {
        "name": "MAPA — Sistema de Informação em Saúde Animal",
        "url": "https://www.gov.br/agricultura/pt-br/assuntos/defesa-agropecuaria/animal/planejamento-saude-animal/sistema-de-informacao-em-saude-animal/sistema-informacao-saude-animal",
        "date": "2026-05-04",
    },
}


BRUCELLOSIS_CAMPAIGN_RULE = {
    "rule_id": "PNCEBT-BRUC-2026",
    "rule_version": "1.0.0",
    "valid_from": "2026-06-16",
    "valid_until": None,
    "norm": "Portaria SDA/MAPA nº 1.633, de 12 de junho de 2026",
    "source_name": "MAPA — Campanha Nacional de Vacinação contra Brucelose",
    "source_url": "https://www.gov.br/agricultura/pt-br/assuntos/sanidade-animal-e-vegetal/saude-animal/programas-de-saude-animal/pncebt/principais-normas-pncebt/portaria-1-633-de-12-de-junho-de-2026.pdf",
    "source_date": "2026-06-16",
    "minimum_age_months": 3,
    "maximum_age_months": 8,
    "eligible_sexes": ["fêmeas"],
    "species_scope": ["bovinos", "bubalinos"],
    "vaccines": {
        "B19": "Vacina de referência para fêmeas bovinas e bubalinas na janela de 3 a 8 meses.",
        "RB51": "Alternativa de regularização para fêmeas bovinas; não presumir uso em bubalinos.",
    },
    "campaign_windows": [
        {
            "semester": "1º semestre",
            "vaccination_start_month": 1,
            "vaccination_end_month": 6,
            "proof_deadline": "10 de julho do ano da aplicação",
        },
        {
            "semester": "2º semestre",
            "vaccination_start_month": 7,
            "vaccination_end_month": 12,
            "proof_deadline": "10 de janeiro do ano seguinte",
        },
    ],
    "risk_a_exemption": True,
    "responsibility": "Médico-veterinário cadastrado no Serviço Veterinário Estadual.",
    "marking": {
        "B19": "Algarismo final do ano da vacinação, no lado esquerdo da face.",
        "RB51": "Marca V, no lado esquerdo da face.",
    },
}


def _numero_opcional(valor):
    if valor is None or valor == "":
        return None

    try:
        numero = float(valor)
    except (TypeError, ValueError):
        return None

    return numero if math.isfinite(numero) else None


def _contagem(valor):
    try:
        numero = int(valor)
    except (TypeError, ValueError):
        return 0
    return max(0, numero)


def _alerta(
    identificador,
    nivel,
    titulo,
    mensagem,
    acao,
    fonte,
    confianca="high",
    referencia_override=None,
    rule_metadata=None,
):
    referencia = (
        referencia_override
        if isinstance(referencia_override, dict)
        else SOURCES.get(fonte, {})
    )
    alert = {
        "id": identificador,
        "level": nivel,
        "title": titulo,
        "message": mensagem,
        "action": acao,
        "confidence": confianca,
        "source_name": referencia.get("name"),
        "source_url": referencia.get("url"),
        "source_date": referencia.get("date"),
    }
    if isinstance(rule_metadata, dict):
        for key in (
            "rule_id",
            "rule_version",
            "rule_valid_from",
            "rule_valid_until",
            "rule_applicability_status",
            "property_uf",
        ):
            if key in rule_metadata:
                alert[key] = rule_metadata[key]
    return alert



def _regional_health_radar(value):
    """Normalize public official publications without treating them as confirmed outbreaks."""
    source = value if isinstance(value, dict) else {}
    raw_items = source.get("items")
    items = []

    for item in (raw_items if isinstance(raw_items, list) else []):
        if not isinstance(item, dict):
            continue

        url = str(item.get("url") or "").strip()
        parsed = urlparse(url)
        hostname = (parsed.hostname or "").lower()
        if parsed.scheme != "https" or not (
            hostname == "gov.br" or hostname.endswith(".gov.br")
        ):
            continue

        title = str(item.get("title") or "").strip()
        if not title:
            continue

        items.append({
            "title": title[:240],
            "summary": str(item.get("summary") or "").strip()[:520],
            "url": url[:1000],
            "domain": hostname,
            "published_at": (
                str(item.get("published_at"))[:80]
                if item.get("published_at") is not None
                else None
            ),
            "evidence_status": "official_publication_not_confirmed_outbreak",
            "review_required": True,
        })

    raw_status = str(source.get("status") or "unavailable").lower()
    status = raw_status if raw_status in {"available", "partial", "unavailable"} else "unavailable"
    data_status = (
        "official_publications_found"
        if items
        else (
            "no_publications_found_in_search"
            if status in {"available", "partial"}
            else "unavailable"
        )
    )

    return {
        "status": status,
        "data_status": data_status,
        "source_name": (
            str(source.get("source_name") or SOURCES["animal_health_dashboard"]["name"])[:180]
        ),
        "source_url": SOURCES["animal_health_dashboard"]["url"],
        "information_system_url": SOURCES["animal_health_information_system"]["url"],
        "dashboard_data_type": "confirmed_foci_and_cases",
        "dashboard_update_cadence": "semestral",
        "dashboard_direct_api_available": False,
        "retrieved_at": source.get("retrieved_at"),
        "property_ufs": sorted({
            str(uf).strip().upper()
            for uf in (source.get("property_ufs") if isinstance(source.get("property_ufs"), list) else [])
            if re.fullmatch(r"[A-Z]{2}", str(uf).strip().upper())
        }),
        "property_municipalities": sorted({
            str(city).strip()[:100]
            for city in (
                source.get("property_municipalities")
                if isinstance(source.get("property_municipalities"), list)
                else []
            )
            if str(city).strip()
        }),
        "items": items[:20],
        "reason": str(source.get("reason"))[:120] if source.get("reason") else None,
        "methodology": str(source.get("methodology") or (
            "Pesquisa de publicações oficiais em domínios .gov.br; resultados não substituem a consulta do painel do MAPA."
        ))[:700],
        "confirmation_note": str(source.get("confirmation_note") or (
            "Publicação oficial não equivale a foco confirmado na região ou na propriedade. "
            "Ausência de resultados nesta busca não comprova ausência de doença."
        ))[:700],
    }


def _data_contexto(contexto):
    valor = contexto.get("generated_at")
    if isinstance(valor, str):
        try:
            return date.fromisoformat(valor[:10])
        except ValueError:
            pass
    return date.today()


def _data_iso(valor):
    if isinstance(valor, date):
        return valor
    if not isinstance(valor, str):
        return None
    try:
        return date.fromisoformat(valor[:10])
    except ValueError:
        return None


def _idade_em_meses(data_nascimento, data_referencia):
    nascimento = _data_iso(data_nascimento)
    referencia = _data_iso(data_referencia)
    if nascimento is None or referencia is None or nascimento > referencia:
        return None
    meses = (referencia.year - nascimento.year) * 12 + referencia.month - nascimento.month
    if referencia.day < nascimento.day:
        meses -= 1
    return meses


def _brucellosis_calendar(hoje, property_location):
    """Build a traceable calendar snapshot from the currently versioned MAPA rule."""
    location = property_location if isinstance(property_location, dict) else {}
    raw_ufs = location.get("ufs")
    ufs = sorted({
        str(uf).strip().upper()
        for uf in (raw_ufs if isinstance(raw_ufs, list) else [])
        if re.fullmatch(r"[A-Z]{2}", str(uf).strip().upper())
    })
    primary_uf = location.get("primary_uf")
    if not primary_uf and len(ufs) == 1:
        primary_uf = ufs[0]
    if primary_uf:
        primary_uf = str(primary_uf).strip().upper()
        if not re.fullmatch(r"[A-Z]{2}", primary_uf):
            primary_uf = None

    supplied_risk = str(location.get("brucellosis_risk_class") or "").strip().upper()
    risk_source = location.get("brucellosis_risk_class_source")
    risk_class = supplied_risk if supplied_risk in {"A", "B", "C", "D", "E"} and risk_source else None

    if risk_class == "A":
        applicability = "exempted_risk_a"
    elif risk_class in {"B", "C", "D", "E"}:
        applicability = "campaign_applies"
    elif len(ufs) > 1:
        applicability = "multiple_ufs_require_site_review"
    elif primary_uf:
        applicability = "uf_risk_classification_pending"
    elif location.get("source_available") is False:
        applicability = "location_source_unavailable"
    else:
        applicability = "property_uf_missing"

    current_year = hoje.year
    rule = BRUCELLOSIS_CAMPAIGN_RULE
    return {
        "rule_id": rule["rule_id"],
        "rule_version": rule["rule_version"],
        "valid_from": rule["valid_from"],
        "valid_until": rule["valid_until"],
        "norm": rule["norm"],
        "source_name": rule["source_name"],
        "source_url": rule["source_url"],
        "source_date": rule["source_date"],
        "minimum_age_months": rule["minimum_age_months"],
        "maximum_age_months": rule["maximum_age_months"],
        "eligible_sexes": rule["eligible_sexes"],
        "species_scope": rule["species_scope"],
        "vaccines": rule["vaccines"],
        "campaign_windows": [
            {
                **rule["campaign_windows"][0],
                "year": current_year,
                "vaccination_start": f"{current_year}-01-01",
                "vaccination_end": f"{current_year}-06-30",
                "proof_deadline_iso": f"{current_year}-07-10",
            },
            {
                **rule["campaign_windows"][1],
                "year": current_year,
                "vaccination_start": f"{current_year}-07-01",
                "vaccination_end": f"{current_year}-12-31",
                "proof_deadline_iso": f"{current_year + 1}-01-10",
            },
        ],
        "risk_a_exemption": rule["risk_a_exemption"],
        "responsibility": rule["responsibility"],
        "marking": rule["marking"],
        "property_ufs": ufs,
        "primary_uf": primary_uf,
        "brucellosis_risk_class": risk_class,
        "risk_class_source": risk_source if risk_class else None,
        "applicability_status": applicability,
        "location_source": location.get("source_table"),
        "location_status": location.get("status"),
    }


def _imunogeno_brucelose_confirmado(valor):
    """Return B19/RB51 only when the stored immunogen is explicitly identified."""
    texto = str(valor or "").upper()
    if re.search(r"(?<![A-Z0-9])B\s*-?\s*19(?![A-Z0-9])", texto):
        return "B19"
    if re.search(r"(?<![A-Z0-9])RB\s*-?\s*51(?![A-Z0-9])", texto):
        return "RB51"
    return None


def _acompanhar_janela_brucelose(femeas, registros, hoje):
    registros_por_animal = {}
    for registro in (registros if isinstance(registros, list) else []):
        if not isinstance(registro, dict):
            continue
        animal_id = registro.get("animal_id")
        if animal_id:
            registros_por_animal.setdefault(str(animal_id), []).append(registro)

    candidatos = []
    for animal in (femeas if isinstance(femeas, list) else []):
        if not isinstance(animal, dict):
            continue

        nascimento = _data_iso(animal.get("data_nascimento"))
        idade_meses = _idade_em_meses(nascimento, hoje) if nascimento else None
        if idade_meses is None or not 3 <= idade_meses <= 8:
            continue

        identificados = registros_por_animal.get(str(animal.get("animal_id") or ""), [])
        aplicados_na_janela = []
        imunogeno_indeterminado = []
        datas_indeterminadas = []
        registros_fora_da_janela = []

        for registro in identificados:
            idade_na_aplicacao = _idade_em_meses(
                nascimento,
                registro.get("data_aplicacao"),
            )
            imunogeno_confirmado = _imunogeno_brucelose_confirmado(
                registro.get("imunogeno")
            )
            detalhe = {
                "imunogeno": registro.get("imunogeno"),
                "imunogeno_confirmado": imunogeno_confirmado,
                "data_aplicacao": registro.get("data_aplicacao"),
                "lote_imunogeno": registro.get("lote_imunogeno"),
                "responsavel_tecnico": registro.get("responsavel_tecnico"),
                "idade_na_aplicacao_meses": idade_na_aplicacao,
            }
            if idade_na_aplicacao is None:
                datas_indeterminadas.append(detalhe)
            elif 3 <= idade_na_aplicacao <= 8 and imunogeno_confirmado:
                aplicados_na_janela.append(detalhe)
            elif 3 <= idade_na_aplicacao <= 8:
                imunogeno_indeterminado.append(detalhe)
            else:
                registros_fora_da_janela.append(detalhe)

        if aplicados_na_janela:
            status = "registro_localizado_na_janela"
        elif imunogeno_indeterminado:
            status = "registro_localizado_imunogeno_nao_confirmado"
        elif datas_indeterminadas:
            status = "registro_localizado_data_indeterminada"
        elif registros_fora_da_janela:
            status = "registro_localizado_fora_da_janela"
        else:
            status = "sem_registro_localizado"

        candidatos.append({
            "animal_id": animal.get("animal_id"),
            "brinco": animal.get("brinco"),
            "lote": animal.get("lote"),
            "data_nascimento": nascimento.isoformat(),
            "idade_meses": idade_meses,
            "status_registro": status,
            "registros_brucelose": (
                aplicados_na_janela
                or imunogeno_indeterminado
                or datas_indeterminadas
                or registros_fora_da_janela
            ),
        })

    return candidatos


def _acompanhar_regularizacao_brucelose(femeas, registros, hoje):
    """List older females whose 3–8-month vaccination history needs confirmation."""
    registros_por_animal = {}
    for registro in (registros if isinstance(registros, list) else []):
        if not isinstance(registro, dict):
            continue
        animal_id = registro.get("animal_id")
        if animal_id:
            registros_por_animal.setdefault(str(animal_id), []).append(registro)

    revisoes = []
    for animal in (femeas if isinstance(femeas, list) else []):
        if not isinstance(animal, dict):
            continue
        nascimento = _data_iso(animal.get("data_nascimento"))
        idade_meses = _idade_em_meses(nascimento, hoje) if nascimento else None
        if idade_meses is None or idade_meses <= 8:
            continue

        registros_animal = registros_por_animal.get(str(animal.get("animal_id") or ""), [])
        registros_confirmados = []
        for registro in registros_animal:
            idade_na_aplicacao = _idade_em_meses(
                nascimento,
                registro.get("data_aplicacao"),
            )
            imunogeno = _imunogeno_brucelose_confirmado(registro.get("imunogeno"))
            if imunogeno and idade_na_aplicacao is not None and 3 <= idade_na_aplicacao <= 8:
                registros_confirmados.append({
                    "imunogeno": imunogeno,
                    "data_aplicacao": registro.get("data_aplicacao"),
                    "lote_imunogeno": registro.get("lote_imunogeno"),
                    "responsavel_tecnico": registro.get("responsavel_tecnico"),
                    "idade_na_aplicacao_meses": idade_na_aplicacao,
                })

        if registros_confirmados:
            continue

        revisoes.append({
            "animal_id": animal.get("animal_id"),
            "brinco": animal.get("brinco"),
            "lote": animal.get("lote"),
            "data_nascimento": nascimento.isoformat(),
            "idade_meses": idade_meses,
            "status_registro": (
                "registro_sem_imunogeno_confirmado"
                if registros_animal
                else "sem_registro_localizado"
            ),
            "registros_encontrados": len(registros_animal),
            "acao": (
                "Conferir histórico e atestado com o médico-veterinário cadastrado; "
                "se a ausência de vacinação for confirmada, avaliar regularização "
                "conforme PNCEBT e orientação do Serviço Veterinário Estadual."
            ),
        })

    return revisoes

def gerar_nura_preventiva(contexto):
    """Gera alertas preventivos rastreáveis sem inventar dados ou diagnósticos."""
    contexto = contexto if isinstance(contexto, dict) else {}
    herd = contexto.get("herd") or {}
    sanitary = contexto.get("sanitary_history") or {}
    telemetry = contexto.get("telemetry") or {}
    pasture = contexto.get("pasture") or {}
    climate = contexto.get("climate") or {}
    property_location = contexto.get("property_location") or {}

    hoje = _data_contexto(contexto)
    sanitary_calendar = _brucellosis_calendar(hoje, property_location)
    regional_health_radar = _regional_health_radar(contexto.get("regional_health_radar"))
    alertas = []
    pendencias = []
    if sanitary_calendar["applicability_status"] == "uf_risk_classification_pending":
        pendencias.append("classificação oficial de risco para brucelose da UF da propriedade")
    elif sanitary_calendar["applicability_status"] == "property_uf_missing":
        pendencias.append("UF da propriedade para aplicar o calendário sanitário")
    elif sanitary_calendar["applicability_status"] == "multiple_ufs_require_site_review":
        pendencias.append("classificação sanitária por estabelecimento em cada UF")
    femeas_evidencia = herd.get("female_animals_records") or []
    registros_brucelose = herd.get("brucellosis_vaccine_records") or []
    candidatos_brucelose = _acompanhar_janela_brucelose(
        femeas_evidencia,
        registros_brucelose,
        hoje,
    )
    revisoes_regularizacao_brucelose = _acompanhar_regularizacao_brucelose(
        femeas_evidencia,
        registros_brucelose,
        hoje,
    )

    total_animais = _contagem(herd.get("total_animals"))
    femeas = _contagem(herd.get("female_animals"))
    femeas_com_data = _contagem(
        herd.get("female_animals_with_generic_vaccine_date")
    )
    femeas_com_nascimento = _contagem(
        herd.get("female_animals_with_birth_date")
    )
    campo_nascimento = bool(herd.get("birth_date_field_available"))
    campo_tipo_vacina = bool(herd.get("vaccine_type_field_available"))

    tratamentos_disponiveis = sanitary.get("treatment_source_available") is True
    eventos_disponiveis = sanitary.get("event_source_available") is True
    tratamentos = sanitary.get("treatment_records")
    vacinas_identificadas = sanitary.get("vaccine_treatment_records")
    vacinas_com_imunogeno = _contagem(sanitary.get("vaccine_records_with_immunogen"))
    eventos = sanitary.get("sanitary_event_records")

    # -----------------------------------------------------
    # BRUCELOSE — campanha nacional 2026
    # -----------------------------------------------------
    if candidatos_brucelose:
        sem_registro = sum(
            item["status_registro"] == "sem_registro_localizado"
            for item in candidatos_brucelose
        )
        com_registro = len(candidatos_brucelose) - sem_registro
        alertas.append(
            _alerta(
                "brucelose-faixa-etaria-individual",
                "info",
                "Acompanhamento individual — fêmeas na faixa etária de 3 a 8 meses",
                (
                    f"Foram identificadas {len(candidatos_brucelose)} fêmea(s) com "
                    f"idade calculada entre 3 e 8 meses. Em {sem_registro} caso(s), "
                    "não foi localizado registro de B19/RB51 no histórico consultado; "
                    f"em {com_registro} caso(s), há registro para conferência. "
                    "Ausência de registro no sistema não comprova ausência de vacinação. "
                    "A campanha nacional exclui UFs classificadas em risco A; como a "
                    "UF/classificação da propriedade não está confirmada, este alerta "
                    "é apenas uma triagem de idade e não declara atraso ou obrigação."
                ),
                (
                    "Confira cada animal com o médico-veterinário cadastrado e com o "
                    "Serviço Veterinário Estadual. Valide a UF, a classificação de risco, "
                    "o atestado e o registro oficial antes de concluir a situação vacinal."
                ),
                "brucellosis_campaign",
                "partial",
            )
        )

    if femeas > 0:
        janela = (
            f"Primeiro semestre: vacinação de janeiro a junho, com comprovação "
            f"até 10 de julho de {hoje.year}; segundo semestre: vacinação de "
            f"julho a dezembro, com comprovação até 10 de janeiro de {hoje.year + 1}. "
            "Atos estaduais anteriores podem manter prazos próprios de comprovação, "
            "mas não alteram os períodos nacionais de vacinação."
        )
        aplicabilidade = sanitary_calendar["applicability_status"]
        uf = sanitary_calendar.get("primary_uf")
        classe = sanitary_calendar.get("brucellosis_risk_class")

        if aplicabilidade == "exempted_risk_a":
            contexto_uf = (
                f"A UF {uf} foi informada com classificação de risco A, "
                "portanto a obrigatoriedade da campanha nacional é excepcionada "
                "pela Portaria. As demais regras estaduais devem ser conferidas."
            )
        elif aplicabilidade == "campaign_applies":
            contexto_uf = (
                f"A UF {uf} foi informada com classificação de risco {classe}; "
                "a exceção de risco A não foi indicada no contexto recebido."
            )
        elif aplicabilidade == "multiple_ufs_require_site_review":
            contexto_uf = (
                "Foram encontradas propriedades/pastagens em mais de uma UF. "
                "A aplicabilidade precisa ser avaliada por estabelecimento, "
                "sem aplicar uma única classificação a toda a conta."
            )
        elif uf:
            contexto_uf = (
                f"A UF {uf} está cadastrada na pastagem, mas sua classificação "
                "de risco vigente para brucelose ainda não foi confirmada por fonte "
                "oficial no contexto desta consulta. Como a Portaria excepciona "
                "UFs de risco A, este aviso não classifica obrigação nem atraso."
            )
        else:
            contexto_uf = (
                "A UF da propriedade não está confirmada no cadastro de pastagem; "
                "a aplicabilidade da campanha, inclusive a exceção de risco A, "
                "permanece indeterminada."
            )

        rule_metadata = {
            "rule_id": sanitary_calendar["rule_id"],
            "rule_version": sanitary_calendar["rule_version"],
            "rule_valid_from": sanitary_calendar["valid_from"],
            "rule_valid_until": sanitary_calendar["valid_until"],
            "rule_applicability_status": aplicabilidade,
            "property_uf": uf,
        }
        alertas.append(
            _alerta(
                "brucelose-campanha-2026",
                "info",
                "Calendário sanitário versionado — PNCEBT / brucelose",
                (
                    "A regra vigente prevê vacinação de fêmeas bovinas e bubalinas "
                    "entre 3 e 8 meses. B19 é a vacina de referência; RB51 é alternativa "
                    "de regularização para bovinos, sob responsabilidade de médico-veterinário "
                    "cadastrado no Serviço Veterinário Estadual. "
                    + janela
                    + " "
                    + contexto_uf
                    + " A ausência de registro no sistema não comprova ausência de vacinação."
                ),
                (
                    "Confira nascimento, imunógeno (B19/RB51), data, lote, marcação "
                    "e responsável técnico. Confirme classificação da UF e comprovação "
                    "com o Serviço Veterinário Estadual antes de concluir a situação."
                ),
                "brucellosis_campaign",
                "high" if aplicabilidade in {"campaign_applies", "exempted_risk_a"} else "partial",
                rule_metadata=rule_metadata,
            )
        )

        nascimento_incompleto = (
            not campo_nascimento or femeas_com_nascimento < femeas
        )
        if not campo_nascimento:
            pendencias.append("data de nascimento dos animais")
        elif femeas_com_nascimento < femeas:
            pendencias.append("data de nascimento individual das fêmeas")

        if not campo_tipo_vacina:
            pendencias.append("identificação do imunógeno/protocolo vacinal")
        elif _contagem(vacinas_identificadas) == 0:
            pendencias.append("histórico individual de vacinação")
        elif vacinas_com_imunogeno < _contagem(vacinas_identificadas):
            pendencias.append("identificação do imunógeno nos registros vacinais")

        historico_vacinal_incompleto = (
            not campo_tipo_vacina
            or _contagem(vacinas_identificadas) == 0
            or vacinas_com_imunogeno < _contagem(vacinas_identificadas)
        )

        if nascimento_incompleto or historico_vacinal_incompleto:
            alertas.append(
                _alerta(
                    "brucelose-dados-insuficientes",
                    "attention",
                    "NURA não consegue classificar a janela individual de vacinação",
                    (
                        f"Há {femeas} fêmea(s) cadastrada(s); {femeas_com_nascimento} "
                        f"possuem nascimento registrado e {femeas_com_data} possuem "
                        "uma data genérica em data_vacina. "
                        f"Foram encontrados {_contagem(vacinas_identificadas)} registro(s) "
                        f"vacinal(is), dos quais {vacinas_com_imunogeno} identificam o imunógeno. "
                        "Sem os dados individuais completos, não é possível afirmar que "
                        "alguma fêmea esteja atrasada ou em janela de vacinação."
                    ),
                    (
                        "Complete nascimento e histórico por animal: vacina, "
                        "data, lote do imunógeno e profissional responsável. "
                        "A aplicação deve seguir o PNCEBT e profissional cadastrado."
                    ),
                    "brucellosis_program",
                    "partial",
                )
            )

    if revisoes_regularizacao_brucelose:
        alertas.append(
            _alerta(
                "brucelose-regularizacao-historico",
                "attention",
                "Conferir histórico de fêmeas acima de 8 meses",
                (
                    f"Foram identificadas {len(revisoes_regularizacao_brucelose)} fêmea(s) "
                    "com mais de 8 meses sem registro confirmado de B19/RB51 aplicado "
                    "entre 3 e 8 meses. Isso representa uma lacuna de evidência, não prova "
                    "que a vacinação deixou de ocorrer. A orientação oficial prevê "
                    "regularização com RB51 para bezerras bovinas não vacinadas na janela; "
                    "a conduta deve ser confirmada pelo médico-veterinário cadastrado."
                ),
                (
                    "Conferir prontuário, atestado e marcação do animal. Se a ausência "
                    "de vacinação for confirmada, solicitar orientação ao médico-veterinário "
                    "e ao Serviço Veterinário Estadual sobre a regularização."
                ),
                "brucellosis_program",
                "partial",
                rule_metadata={
                    "rule_id": sanitary_calendar["rule_id"],
                    "rule_version": sanitary_calendar["rule_version"],
                    "rule_valid_from": sanitary_calendar["valid_from"],
                    "rule_applicability_status": sanitary_calendar["applicability_status"],
                    "property_uf": sanitary_calendar.get("primary_uf"),
                },
            )
        )
    # -----------------------------------------------------
    # FEBRE AFTOSA — não sugerir vacinação de rotina
    # -----------------------------------------------------
    alertas.append(
        _alerta(
            "febre-aftosa-sem-vacinacao",
            "info",
            "Febre aftosa: vigilância, não campanha rotineira de vacinação",
            (
                "O MAPA informa que o Brasil alcançou o reconhecimento de país "
                "livre de febre aftosa sem vacinação em maio de 2025. A NURA não "
                "deve recomendar campanhas rotineiras dessa vacina. A vigilância "
                "e a comunicação de suspeitas continuam sendo importantes."
            ),
            (
                "Em caso de suspeita, não realize manejo que possa disseminar "
                "a doença e procure imediatamente o Serviço Veterinário Oficial."
            ),
            "foot_and_mouth",
            "high",
        )
    )

    # -----------------------------------------------------
    # RAIVA — regra condicionada a foco e orientação oficial
    # -----------------------------------------------------
    alertas.append(
        _alerta(
            "raiva-focos-locais",
            "info",
            "Raiva dos herbívoros: verificar foco e orientação local",
            (
                "O MAPA recomenda vacinação quando são identificados focos de "
                "raiva; não se deve transformar isso em calendário anual universal. "
                "A estratégia depende da situação epidemiológica e da orientação "
                "do Serviço Veterinário Oficial."
            ),
            (
                "Consulte a defesa sanitária estadual sobre focos na região e "
                "valide o protocolo com o médico-veterinário responsável."
            ),
            "rabies",
            "high",
        )
    )

    # -----------------------------------------------------
    # HISTÓRICO SANITÁRIO — ausência de registro não prova ausência de ação
    # -----------------------------------------------------
    if not tratamentos_disponiveis or not eventos_disponiveis:
        pendencias.append("consulta completa do histórico sanitário")
        alertas.append(
            _alerta(
                "historico-sanitario-indisponivel",
                "info",
                "Histórico sanitário parcialmente indisponível",
                (
                    "Uma ou mais fontes de tratamentos/eventos não responderam. "
                    "A NURA não classificou a ausência de dados como ausência de "
                    "vacinação, tratamento ou doença."
                ),
                "Atualize a consulta e confira os registros individuais.",
                "brucellosis_program",
                "partial",
            )
        )
    elif _contagem(tratamentos) == 0 and _contagem(eventos) == 0:
        pendencias.append("histórico individual de tratamentos e eventos")
        alertas.append(
            _alerta(
                "historico-sanitario-sem-registros",
                "attention",
                "Não há histórico sanitário individual vinculado aos animais",
                (
                    "As fontes consultadas não retornaram tratamentos nem eventos "
                    "sanitários ligados aos animais desta conta. Isso representa "
                    "ausência de registro no sistema, não comprova que nenhuma "
                    "intervenção ocorreu."
                ),
                (
                    "Registre cada aplicação/evento por animal ou lote, data, "
                    "tipo, produto e responsável técnico."
                ),
                "brucellosis_program",
                "high",
            )
        )
    else:
        alertas.append(
            _alerta(
                "historico-sanitario-com-registros",
                "info",
                "Histórico sanitário disponível para acompanhamento",
                (
                    f"Foram localizados {_contagem(tratamentos)} tratamento(s) "
                    f"e {_contagem(eventos)} evento(s) sanitário(s) vinculados. "
                    f"Registros identificados como vacina: "
                    f"{_contagem(vacinas_identificadas)}. A classificação depende "
                    "do conteúdo e da atualização do registro."
                ),
                "Confira datas, identificação do imunógeno e responsável técnico.",
                "brucellosis_program",
                "partial",
            )
        )

    # -----------------------------------------------------
    # TELEMETRIA — temperatura de sensor não é clima ambiente
    # -----------------------------------------------------
    sensor_count = _contagem(telemetry.get("temperature_readings"))
    if not telemetry.get("source_available", False):
        pendencias.append("telemetria de temperatura")
        alertas.append(
            _alerta(
                "telemetria-indisponivel",
                "info",
                "Telemetria não consultada",
                (
                    "A fonte de telemetria não respondeu. Nenhum valor ambiental "
                    "ou fisiológico foi presumido."
                ),
                "Verifique sensores e vínculo dos dispositivos aos animais.",
                "thermal_comfort",
                "partial",
            )
        )
    elif sensor_count > 0:
        alertas.append(
            _alerta(
                "telemetria-temperatura-disponivel",
                "info",
                "Leituras de temperatura encontradas",
                (
                    f"Foram encontradas {sensor_count} leitura(s) de temperatura "
                    "em animal_dados. Sem validar tipo de sensor, unidade e "
                    "instalação, essas leituras não são tratadas como temperatura "
                    "ambiente nem como diagnóstico de hipertermia."
                ),
                "Confirme sensor, unidade, posição de medição e qualidade da leitura.",
                "thermal_comfort",
                "partial",
            )
        )
    else:
        pendencias.append("leituras de temperatura por sensor")
        alertas.append(
            _alerta(
                "telemetria-temperatura-ausente",
                "info",
                "Sem leituras de temperatura vinculadas",
                (
                    "A fonte de telemetria foi consultada, mas não retornou "
                    "leituras de temperatura vinculadas aos animais desta conta."
                ),
                "Vincule sensores e valide unidade, posição e frequência de coleta.",
                "thermal_comfort",
                "high",
            )
        )

    # -----------------------------------------------------
    # CLIMA — exige referência geográfica declarada e fonte meteorológica própria
    # -----------------------------------------------------
    if climate.get("data_available") is True:
        weather = climate.get("readings") or []
        valid_readings = 0

        for index, reading in enumerate(weather):
            if not isinstance(reading, dict):
                continue

            thi = _numero_opcional(reading.get("thi"))
            temperatura = _numero_opcional(reading.get("temperature_c"))
            nome = reading.get("pasture_name") or "Pastagem cadastrada"
            if thi is None or temperatura is None:
                continue

            valid_readings += 1
            if reading.get("reading_type") == "forecast":
                forecast_time = reading.get("forecast_time")
                time_label = (
                    f"Previsão do modelo para {forecast_time}"
                    if isinstance(forecast_time, str) and forecast_time
                    else "Previsão do modelo"
                )
            else:
                time_label = "Leitura ambiental registrada"

            dew_point = _numero_opcional(reading.get("dew_point_c"))
            dew_point_source = reading.get("dew_point_source")
            if dew_point is None:
                dew_point_text = ""
            elif dew_point_source == "estimated_from_temperature_humidity":
                dew_point_text = (
                    f" Ponto de orvalho estimado por temperatura e umidade relativa: "
                    f"{dew_point:.1f} °C."
                )
            elif dew_point_source == "provider":
                dew_point_text = (
                    f" Ponto de orvalho informado pelo provedor: {dew_point:.1f} °C."
                )
            else:
                dew_point_text = f" Ponto de orvalho: {dew_point:.1f} °C."

            alertas.append(
                _alerta(
                    f"clima-thi-{index + 1}",
                    "info",
                    f"Monitoramento climático — {nome}",
                    (
                        f"{time_label}: temperatura do ar {temperatura:.1f} °C;"
                        f"{dew_point_text} THI calculado: {thi:.1f}. "
                        "O índice combina temperatura do ar e ponto de orvalho; "
                        "não classifica sozinho estresse térmico. Radiação, vento, "
                        "sombra, água, raça e resposta individual também influenciam "
                        "o conforto."
                    ),
                    "Acompanhe a previsão local, observe os animais e assegure sombra e água.",
                    "thermal_comfort",
                    "partial",
                    referencia_override={
                        "name": climate.get("source_name"),
                        "url": climate.get("source_url"),
                        "date": climate.get("source_date"),
                    },
                )
            )

        if valid_readings == 0:
            pendencias.append("ponto de orvalho válido para cálculo do índice THI")
            alertas.append(
                _alerta(
                    "clima-thi-indisponivel",
                    "info",
                    "Índice térmico não calculado",
                    (
                        "A previsão local foi recebida, mas não trouxe todas as "
                        "variáveis necessárias para calcular o THI. A temperatura "
                        "e a umidade permanecem disponíveis; nenhum índice ou nível "
                        "de estresse térmico foi presumido."
                    ),
                    "Confira a atualização da fonte meteorológica e mantenha o acompanhamento ambiental.",
                    "thermal_comfort",
                    "partial",
                    referencia_override={
                        "name": climate.get("source_name"),
                        "url": climate.get("source_url"),
                        "date": climate.get("source_date"),
                    },
                )
            )
    elif _contagem(pasture.get("pastures_with_coordinates")) == 0:
        pendencias.append("coordenadas geográficas da propriedade")
        alertas.append(
            _alerta(
                "clima-localizacao-pendente",
                "info",
                "Clima local ainda não pode ser consultado",
                (
                    "Nenhuma pastagem da conta possui coordenadas válidas. "
                    "O endpoint climático atual fornece apenas contexto ENSO e "
                    "não substitui temperatura, umidade e previsão da fazenda. "
                    "A NURA não utilizou localização estimada do navegador."
                ),
                "Cadastre latitude e longitude da pastagem e habilite uma fonte meteorológica apropriada ao uso comercial.",
                None,
                "high",
            )
        )
    else:
        pendencias.append("fonte meteorológica licenciada/configurada")
        alertas.append(
            _alerta(
                "clima-fonte-pendente",
                "info",
                "Coordenadas disponíveis; fonte meteorológica pendente",
                (
                    "Existem coordenadas de pastagem, mas ainda não há uma fonte "
                    "meteorológica configurada e validada para fornecer dados locais."
                ),
                "Configurar provedor meteorológico autorizado para uso comercial.",
                None,
                "high",
            )
        )

    # -----------------------------------------------------
    # PASTAGEM / LOTAÇÃO — não calcular UA/ha sem vínculo confirmado
    # -----------------------------------------------------
    pasture_count = _contagem(pasture.get("pastures"))
    paddock_count = _contagem(pasture.get("paddocks"))
    linked = pasture.get("animal_to_paddock_link_verified") is True
    capacity_ready = (
        pasture.get("pastures_with_capacity") is not None
        and _contagem(pasture.get("pastures_with_capacity")) > 0
        and pasture.get("paddocks_with_capacity") is not None
        and _contagem(pasture.get("paddocks_with_capacity")) > 0
    )

    if not linked or not capacity_ready:
        pendencias.append("vínculo animal-piquete e capacidade de suporte")
        alertas.append(
            _alerta(
                "pressao-animal-nao-calculada",
                "info",
                "Pressão animal não calculada",
                (
                    f"Foram encontrados {pasture_count} pastagem(ns) e "
                    f"{paddock_count} piquete(s). O vínculo dos animais aos "
                    "piquetes e a capacidade de suporte não estão comprovados "
                    "em conjunto; portanto, a NURA não estima UA/ha nem lotação."
                ),
                "Vincule cada animal/lote ao piquete e confira área e capacidade de suporte.",
                "thermal_comfort",
                "partial",
            )
        )

    # -----------------------------------------------------
    # RESUMO E PROVENIÊNCIA
    # -----------------------------------------------------
    return {
        "version": "nura-rebanho-preventiva-2026.12",
        "status": "PARTIAL" if pendencias else "READY",
        "generated_at": contexto.get("generated_at"),
        "alerts": alertas,
        "data_gaps": sorted(set(pendencias)),
        "records": {
            "brucellosis_candidates": candidatos_brucelose,
            "brucellosis_regularization_review": revisoes_regularizacao_brucelose,
            "sanitary_calendar": sanitary_calendar,
            "regional_health_radar": regional_health_radar,
        },
        "evidence": {
            "animals": total_animais,
            "females": femeas,
            "females_in_brucellosis_age_range": len(candidatos_brucelose),
            "females_beyond_window_requiring_history_review": len(revisoes_regularizacao_brucelose),
            "property_ufs": sanitary_calendar["property_ufs"],
            "property_uf_applicability": sanitary_calendar["applicability_status"],
            "females_with_generic_vaccine_date": femeas_com_data,
            "birth_date_available": campo_nascimento,
            "vaccine_type_available": campo_tipo_vacina,
            "treatment_records": tratamentos if tratamentos_disponiveis else None,
            "sanitary_event_records": eventos if eventos_disponiveis else None,
            "temperature_sensor_records": sensor_count if telemetry.get("source_available") else None,
            "pastures": pasture_count,
            "paddocks": paddock_count,
            "regional_health_radar_status": regional_health_radar["status"],
            "regional_health_official_publications": len(regional_health_radar["items"]),
        },
        "disclaimer": (
            "A NURA organiza evidências e alertas preventivos. Não substitui "
            "diagnóstico, prescrição, vacinação ou decisão do médico-veterinário "
            "e do Serviço Veterinário Oficial."
        ),
    }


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
    nura_preventiva = gerar_nura_preventiva(
        payload.get("contexto_preventivo") or {}
    )

    for alert in nura_preventiva.get("alerts", []):
        if alert.get("message"):
            advisory.append(alert["message"])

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
        metricas_pendentes_texto = ", ".join(
            nomes[item] for item in metricas_pendentes
        )

        advisory.append(
            "Diagnóstico parcial: faltam dados verificáveis para calcular "
            "score biológico, risco global e compliance."
        )
        advisory.append("Métricas pendentes: " + metricas_pendentes_texto + ".")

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
            "nura_preventiva": nura_preventiva,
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
        "nura_preventiva": nura_preventiva,
        "advisory": advisory,
    }
