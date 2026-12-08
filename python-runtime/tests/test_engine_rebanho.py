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

if __name__ == "__main__":
    unittest.main()
