import unittest

from engine_rebanho import correlacionar_rebanho, gerar_nura_preventiva


def preventive_context(**overrides):
    context = {
        "generated_at": "2026-12-07T12:00:00Z",
        "herd": {
            "total_animals": 25,
            "female_animals": 8,
            "female_animals_with_generic_vaccine_date": 3,
            "birth_date_field_available": False,
            "vaccine_type_field_available": False,
        },
        "sanitary_history": {
            "treatment_source_available": True,
            "treatment_records": 0,
            "vaccine_treatment_records": 0,
            "last_treatment_date": None,
            "event_source_available": True,
            "sanitary_event_records": 0,
            "last_sanitary_event_date": None,
            "aggregate_sanidade_score": None,
            "aggregate_sanidade_updated_at": None,
        },
        "telemetry": {
            "source_available": True,
            "temperature_readings": 0,
            "latest_temperature_reading_at": None,
            "temperature_units": [],
        },
        "pasture": {
            "source_available": True,
            "pastures": 0,
            "pastures_with_coordinates": 0,
            "pastures_with_area": 0,
            "pastures_with_capacity": 0,
            "paddock_source_available": True,
            "paddocks": 0,
            "paddocks_with_capacity": 0,
            "animal_to_paddock_link_verified": False,
        },
        "climate": {
            "provider_configured": False,
            "data_available": False,
            "reason": "pasture_coordinates_missing",
            "source_name": None,
            "source_url": None,
        },
    }
    for key, value in overrides.items():
        context[key] = value
    return context


class RebanhoCognitiveEngineTests(unittest.TestCase):
    def test_missing_metrics_do_not_become_zero_or_low_risk(self):
        result = correlacionar_rebanho({
            "peso": 463.76,
            "ganho": None,
            "pressao": None,
            "temperatura": None,
            "sanidade": None,
        })

        self.assertFalse(result["diagnostico_completo"])
        self.assertIsNone(result["score_biologico"])
        self.assertEqual(result["risco"], "INDETERMINADO")
        self.assertIsNone(result["compliance"])
        self.assertEqual(
            result["metricas_pendentes"],
            ["ganho", "pressao", "temperatura", "sanidade"],
        )

    def test_explicit_zero_is_a_real_measurement(self):
        result = correlacionar_rebanho({
            "peso": None,
            "ganho": 0,
            "pressao": 0,
            "temperatura": 0,
            "sanidade": 0,
        })

        self.assertTrue(result["diagnostico_completo"])
        self.assertEqual(result["score_biologico"], 66)
        self.assertEqual(result["risco"], "ALTO")
        self.assertEqual(result["compliance"], 79)

    def test_complete_metrics_keep_the_legacy_calculation(self):
        result = correlacionar_rebanho({
            "peso": 500,
            "ganho": 1.0,
            "pressao": 0.8,
            "temperatura": 27,
            "sanidade": 85,
        })

        self.assertTrue(result["diagnostico_completo"])
        self.assertEqual(result["score_biologico"], 96)
        self.assertEqual(result["risco"], "BAIXO")
        self.assertEqual(result["compliance"], 94)
        self.assertEqual(result["metricas_pendentes"], [])

    def test_known_signal_does_not_create_global_risk_without_other_metrics(self):
        result = correlacionar_rebanho({
            "peso": 460,
            "ganho": None,
            "pressao": None,
            "temperatura": 36,
            "sanidade": None,
        })

        self.assertFalse(result["diagnostico_completo"])
        self.assertIsNone(result["score_biologico"])
        self.assertEqual(result["risco"], "INDETERMINADO")
        self.assertTrue(
            any("umidade, vento, radiação" in item for item in result["advisory"])
        )

    def test_non_finite_values_are_treated_as_missing(self):
        result = correlacionar_rebanho({
            "peso": 450,
            "ganho": float("nan"),
            "pressao": 0.5,
            "temperatura": 28,
            "sanidade": 90,
        })

        self.assertFalse(result["diagnostico_completo"])
        self.assertIn("ganho", result["metricas_pendentes"])
        self.assertIsNone(result["score_biologico"])

    def test_preventive_brucellosis_alert_does_not_claim_animal_is_overdue(self):
        result = gerar_nura_preventiva(preventive_context())
        alerts = {item["id"]: item for item in result["alerts"]}

        self.assertEqual(result["status"], "PARTIAL")
        self.assertIn("brucelose-dados-insuficientes", alerts)
        message = alerts["brucelose-dados-insuficientes"]["message"].lower()
        self.assertIn("não é possível afirmar", message)
        self.assertNotIn("está atrasada", message)
        self.assertIn("data de nascimento dos animais", result["data_gaps"])

    def test_brucellosis_age_window_is_individual_and_does_not_infer_overdue(self):
        context = preventive_context(
            herd={
                "total_animals": 3,
                "female_animals": 3,
                "female_animals_with_generic_vaccine_date": 0,
                "female_animals_with_birth_date": 3,
                "birth_date_field_available": True,
                "vaccine_type_field_available": True,
                "female_animals_records": [
                    {
                        "animal_id": "animal-no-record",
                        "brinco": "F-001",
                        "lote": "L-01",
                        "data_nascimento": "2026-06-15",
                    },
                    {
                        "animal_id": "animal-recorded",
                        "brinco": "F-002",
                        "lote": "L-01",
                        "data_nascimento": "2026-07-10",
                    },
                    {
                        "animal_id": "animal-outside-window",
                        "brinco": "F-003",
                        "lote": "L-02",
                        "data_nascimento": "2026-01-01",
                    },
                ],
                "brucellosis_vaccine_records": [
                    {
                        "animal_id": "animal-recorded",
                        "imunogeno": "B19",
                        "data_aplicacao": "2026-11-10",
                        "lote_imunogeno": "B19-2026-01",
                        "responsavel_tecnico": "RT",
                    },
                ],
            }
        )

        result = gerar_nura_preventiva(context)
        candidates = {
            item["animal_id"]: item
            for item in result["records"]["brucellosis_candidates"]
        }

        self.assertEqual(set(candidates), {"animal-no-record", "animal-recorded"})
        self.assertEqual(candidates["animal-no-record"]["idade_meses"], 5)
        self.assertEqual(
            candidates["animal-no-record"]["status_registro"],
            "sem_registro_localizado",
        )
        self.assertEqual(candidates["animal-recorded"]["idade_meses"], 4)
        self.assertEqual(
            candidates["animal-recorded"]["status_registro"],
            "registro_localizado_na_janela",
        )
        self.assertEqual(
            candidates["animal-recorded"]["registros_brucelose"][0]["imunogeno"],
            "B19",
        )

        alert = next(
            item for item in result["alerts"]
            if item["id"] == "brucelose-faixa-etaria-individual"
        )
        self.assertIn("não comprova ausência de vacinação", alert["message"].lower())
        self.assertNotIn("está atrasada", alert["message"].lower())
        self.assertEqual(
            result["evidence"]["females_in_brucellosis_age_range"],
            2,
        )

    def test_brucellosis_candidate_skips_missing_and_future_birth_dates(self):
        context = preventive_context(
            herd={
                "female_animals_records": [
                    {"animal_id": "missing", "data_nascimento": None},
                    {"animal_id": "future", "data_nascimento": "2027-01-01"},
                ],
                "brucellosis_vaccine_records": [],
            }
        )
        result = gerar_nura_preventiva(context)
        self.assertEqual(result["records"]["brucellosis_candidates"], [])

    def test_fmd_alert_does_not_recommend_routine_vaccination(self):
        result = gerar_nura_preventiva(preventive_context())
        alert = next(
            item for item in result["alerts"]
            if item["id"] == "febre-aftosa-sem-vacinacao"
        )

        self.assertIn("sem vacinação", alert["message"].lower())
        self.assertNotIn("vacinar duas vezes", alert["message"].lower())
        self.assertTrue(alert["source_url"].startswith("https://www.gov.br/"))

    def test_rabies_alert_depends_on_official_local_focus(self):
        result = gerar_nura_preventiva(preventive_context())
        alert = next(
            item for item in result["alerts"]
            if item["id"] == "raiva-focos-locais"
        )

        self.assertIn("focos", alert["message"].lower())
        self.assertIn("calendário anual universal", alert["message"].lower())

    def test_absence_of_history_is_not_claimed_as_absence_of_treatment(self):
        result = gerar_nura_preventiva(preventive_context())
        alert = next(
            item for item in result["alerts"]
            if item["id"] == "historico-sanitario-sem-registros"
        )

        self.assertIn("não comprova", alert["message"].lower())
        self.assertIn("histórico individual de tratamentos e eventos", result["data_gaps"])

    def test_no_coordinates_means_no_local_weather_or_temperature_value(self):
        result = gerar_nura_preventiva(preventive_context())
        climate_alert = next(
            item for item in result["alerts"]
            if item["id"] == "clima-localizacao-pendente"
        )

        self.assertIsNone(climate_alert["source_url"])
        self.assertIn("coordenadas", climate_alert["message"].lower())
        self.assertFalse(any("°c" in item["message"].lower() for item in result["alerts"]))

    def test_pressure_is_not_calculated_without_verified_animal_paddock_link(self):
        result = gerar_nura_preventiva(preventive_context())
        alert = next(
            item for item in result["alerts"]
            if item["id"] == "pressao-animal-nao-calculada"
        )

        self.assertIn("não estão comprovados", alert["message"].lower())
        self.assertIn("vínculo animal-piquete e capacidade de suporte", result["data_gaps"])

    def test_climate_observation_keeps_source_and_does_not_diagnose_heat_stress(self):
        context = preventive_context(
            climate={
                "provider_configured": True,
                "data_available": True,
                "reason": None,
                "source_name": "INMET",
                "source_url": "https://portal.inmet.gov.br/",
                "readings": [{
                    "pasture_name": "Pasto Norte",
                    "temperature_c": 33.2,
                    "thi": 82.1,
                }],
            }
        )
        result = gerar_nura_preventiva(context)
        alert = next(
            item for item in result["alerts"]
            if item["id"] == "clima-thi-1"
        )

        self.assertIn("THI calculado", alert["message"])
        self.assertIn("não classifica sozinho", alert["message"])
        self.assertEqual(alert["source_name"], "INMET")
        self.assertEqual(alert["source_url"], "https://portal.inmet.gov.br/")

    def test_preventive_alerts_are_included_in_original_rebanho_contract(self):
        result = correlacionar_rebanho({
            "peso": 460,
            "ganho": None,
            "pressao": None,
            "temperatura": None,
            "sanidade": None,
            "contexto_preventivo": preventive_context(),
        })

        self.assertIn("nura_preventiva", result)
        self.assertEqual(result["nura_preventiva"]["status"], "PARTIAL")
        self.assertTrue(result["nura_preventiva"]["alerts"])
        self.assertFalse(result["diagnostico_completo"])
        self.assertEqual(result["risco"], "INDETERMINADO")

    def test_climate_forecast_is_labelled_and_keeps_model_timestamp(self):
        context = preventive_context(
            climate={
                "provider_configured": True,
                "data_available": True,
                "reason": None,
                "source_name": "MET Norway — Locationforecast 2.0",
                "source_url": "https://api.met.no/weatherapi/locationforecast/2.0/documentation",
                "source_date": "2026-12-11T12:00:00Z",
                "readings": [{
                    "pasture_name": "Pasto Sede",
                    "temperature_c": 33.2,
                    "dew_point_c": 21.0,
                    "dew_point_source": "provider",
                    "thi": 82.3,
                    "reading_type": "forecast",
                    "forecast_time": "2026-12-11T15:00:00Z",
                }],
            }
        )

        result = gerar_nura_preventiva(context)
        alert = next(
            item for item in result["alerts"]
            if item["id"] == "clima-thi-1"
        )

        self.assertIn("Previsão do modelo para 2026-12-11T15:00:00Z", alert["message"])
        self.assertIn("Ponto de orvalho informado pelo provedor: 21.0 °C", alert["message"])
        self.assertIn("THI calculado: 82.3", alert["message"])
        self.assertEqual(
            alert["source_name"],
            "MET Norway — Locationforecast 2.0",
        )
        self.assertEqual(alert["source_date"], "2026-12-11T12:00:00Z")

    def test_estimated_dew_point_is_explicitly_identified_as_estimate(self):
        context = preventive_context(
            climate={
                "provider_configured": True,
                "data_available": True,
                "reason": "weather_dew_point_estimated_from_temperature_humidity",
                "source_name": "MET Norway — Locationforecast 2.0",
                "source_url": "https://api.met.no/weatherapi/locationforecast/2.0/documentation",
                "source_date": "2026-12-13T12:00:00Z",
                "readings": [{
                    "pasture_name": "Pasto Sede",
                    "temperature_c": 33.2,
                    "dew_point_c": 21.0,
                    "dew_point_source": "estimated_from_temperature_humidity",
                    "thi": 82.3,
                    "reading_type": "forecast",
                    "forecast_time": "2026-12-13T15:00:00Z",
                }],
            }
        )

        result = gerar_nura_preventiva(context)
        alert = next(
            item for item in result["alerts"]
            if item["id"] == "clima-thi-1"
        )

        self.assertIn(
            "Ponto de orvalho estimado por temperatura e umidade relativa: 21.0 °C",
            alert["message"],
        )
        self.assertIn("THI calculado: 82.3", alert["message"])
        self.assertEqual(
            alert["source_name"],
            "MET Norway — Locationforecast 2.0",
        )

    def test_climate_data_without_valid_thi_is_explicitly_partial(self):
        context = preventive_context(
            climate={
                "provider_configured": True,
                "data_available": True,
                "reason": "weather_dew_point_missing_for_thi",
                "source_name": "MET Norway — Locationforecast 2.0",
                "source_url": "https://api.met.no/weatherapi/locationforecast/2.0/documentation",
                "source_date": "2026-12-11T12:00:00Z",
                "readings": [],
            }
        )

        result = gerar_nura_preventiva(context)
        alerts = {item["id"]: item for item in result["alerts"]}

        self.assertEqual(result["status"], "PARTIAL")
        self.assertIn("clima-thi-indisponivel", alerts)
        self.assertIn(
            "não trouxe todas as variáveis",
            alerts["clima-thi-indisponivel"]["message"],
        )
        self.assertIn(
            "ponto de orvalho válido para cálculo do índice THI",
            result["data_gaps"],
        )


    def test_versioned_sanitary_calendar_keeps_uf_risk_classification_pending(self):
        context = preventive_context(
            property_location={
                "source_available": True,
                "source_table": "public.pastagem",
                "ufs": ["MS"],
                "primary_uf": "MS",
                "municipalities": ["Costa Rica"],
                "status": "single_uf",
                "brucellosis_risk_class": None,
                "brucellosis_risk_class_source": None,
            },
            herd={
                "total_animals": 1,
                "female_animals": 1,
                "female_animals_records": [],
                "brucellosis_vaccine_records": [],
            },
        )

        result = gerar_nura_preventiva(context)
        calendar = result["records"]["sanitary_calendar"]
        alert = next(
            item for item in result["alerts"]
            if item["id"] == "brucelose-campanha-2026"
        )

        self.assertEqual(calendar["rule_id"], "PNCEBT-BRUC-2026")
        self.assertEqual(calendar["rule_version"], "1.0.0")
        self.assertEqual(calendar["valid_from"], "2026-06-16")
        self.assertEqual(calendar["property_ufs"], ["MS"])
        self.assertEqual(calendar["applicability_status"], "uf_risk_classification_pending")
        self.assertIsNone(calendar["brucellosis_risk_class"])
        self.assertEqual(alert["rule_id"], "PNCEBT-BRUC-2026")
        self.assertEqual(alert["rule_version"], "1.0.0")
        self.assertEqual(alert["property_uf"], "MS")
        self.assertIn(
            "classificação oficial de risco para brucelose da UF da propriedade",
            result["data_gaps"],
        )
        self.assertIn("não classifica obrigação nem atraso", alert["message"].lower())

    def test_risk_a_exemption_requires_an_officially_sourced_classification(self):
        context = preventive_context(
            property_location={
                "source_available": True,
                "ufs": ["SC"],
                "primary_uf": "SC",
                "brucellosis_risk_class": "A",
                "brucellosis_risk_class_source": (
                    "https://www.gov.br/agricultura/pt-br/assuntos/saude-animal"
                ),
            },
            herd={"female_animals": 1},
        )

        result = gerar_nura_preventiva(context)
        calendar = result["records"]["sanitary_calendar"]
        alert = next(
            item for item in result["alerts"]
            if item["id"] == "brucelose-campanha-2026"
        )

        self.assertEqual(calendar["applicability_status"], "exempted_risk_a")
        self.assertEqual(calendar["brucellosis_risk_class"], "A")
        self.assertEqual(alert["rule_applicability_status"], "exempted_risk_a")
        self.assertIn("risco A", alert["message"])

    def test_generic_brucellosis_label_does_not_confirm_b19_or_rb51(self):
        context = preventive_context(
            generated_at="2026-12-07T12:00:00Z",
            herd={
                "total_animals": 1,
                "female_animals": 1,
                "female_animals_with_birth_date": 1,
                "birth_date_field_available": True,
                "vaccine_type_field_available": True,
                "female_animals_records": [{
                    "animal_id": "female-generic",
                    "brinco": "F-GEN",
                    "data_nascimento": "2026-06-15",
                }],
                "brucellosis_vaccine_records": [{
                    "animal_id": "female-generic",
                    "imunogeno": "Vacina contra brucelose",
                    "data_aplicacao": "2026-10-15",
                    "lote_imunogeno": "LOTE-GEN",
                    "responsavel_tecnico": "RT",
                }],
            },
        )

        result = gerar_nura_preventiva(context)
        candidate = result["records"]["brucellosis_candidates"][0]

        self.assertEqual(
            candidate["status_registro"],
            "registro_localizado_imunogeno_nao_confirmado",
        )
        self.assertIsNone(
            candidate["registros_brucelose"][0]["imunogeno_confirmado"]
        )

    def test_older_female_without_confirmed_window_record_is_sent_for_history_review(self):
        context = preventive_context(
            generated_at="2026-12-07T12:00:00Z",
            herd={
                "total_animals": 1,
                "female_animals": 1,
                "female_animals_with_birth_date": 1,
                "birth_date_field_available": True,
                "vaccine_type_field_available": True,
                "female_animals_records": [{
                    "animal_id": "female-older",
                    "brinco": "F-OLD",
                    "lote": "L-OLD",
                    "data_nascimento": "2026-01-01",
                }],
                "brucellosis_vaccine_records": [],
            },
        )

        result = gerar_nura_preventiva(context)
        review = result["records"]["brucellosis_regularization_review"]

        self.assertEqual(len(review), 1)
        self.assertEqual(review[0]["animal_id"], "female-older")
        self.assertEqual(review[0]["status_registro"], "sem_registro_localizado")
        self.assertIn("não prova", next(
            item["message"] for item in result["alerts"]
            if item["id"] == "brucelose-regularizacao-historico"
        ).lower())
        self.assertNotIn("está atrasada", " ".join(
            item["message"] for item in result["alerts"]
        ).lower())

    def test_b19_or_rb51_must_be_explicitly_identified(self):
        from engine_rebanho import _imunogeno_brucelose_confirmado

        self.assertEqual(_imunogeno_brucelose_confirmado("B19"), "B19")
        self.assertEqual(_imunogeno_brucelose_confirmado("RB-51"), "RB51")
        self.assertIsNone(_imunogeno_brucelose_confirmado("Brucelose"))
        self.assertIsNone(_imunogeno_brucelose_confirmado("Vacina Bovina"))



class RegionalHealthRadarTests(unittest.TestCase):
    def test_radar_keeps_only_https_official_publications_and_does_not_confirm_outbreaks(self):
        context = preventive_context(
            regional_health_radar={
                "status": "available",
                "source_name": "MAPA — Painel Saúde Animal",
                "retrieved_at": "2026-12-11T20:00:00Z",
                "property_ufs": ["MS"],
                "property_municipalities": ["Costa Rica"],
                "items": [
                    {
                        "title": "Comunicado oficial de vigilância animal",
                        "summary": "Informação publicada por órgão oficial.",
                        "url": "https://www.gov.br/agricultura/noticia-sanidade",
                        "domain": "www.gov.br",
                        "published_at": "2026-12-10",
                    },
                    {
                        "title": "Resultado de domínio externo",
                        "summary": "Não deve ser exibido como fonte oficial.",
                        "url": "https://example.com/foco",
                    },
                ],
            },
        )

        result = gerar_nura_preventiva(context)
        radar = result["records"]["regional_health_radar"]

        self.assertEqual(radar["status"], "available")
        self.assertEqual(radar["data_status"], "official_publications_found")
        self.assertEqual(len(radar["items"]), 1)
        self.assertEqual(
            radar["items"][0]["evidence_status"],
            "official_publication_not_confirmed_outbreak",
        )
        self.assertTrue(radar["items"][0]["review_required"])
        self.assertIn("não comprova ausência", radar["confirmation_note"].lower())

    def test_empty_official_search_does_not_mean_no_disease_or_no_outbreak(self):
        context = preventive_context(
            regional_health_radar={
                "status": "available",
                "property_ufs": ["MS"],
                "items": [],
            },
        )

        result = gerar_nura_preventiva(context)
        radar = result["records"]["regional_health_radar"]

        self.assertEqual(radar["status"], "available")
        self.assertEqual(radar["data_status"], "no_publications_found_in_search")
        self.assertEqual(radar["items"], [])
        self.assertIn("não comprova ausência", radar["confirmation_note"].lower())


if __name__ == "__main__":
    unittest.main()
