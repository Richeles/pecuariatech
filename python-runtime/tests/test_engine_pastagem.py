import unittest

from engine_pastagem import analisar_pastagem


class PastagemEngineTests(unittest.TestCase):
    def test_missing_inputs_do_not_generate_default_score_or_low_risk(self):
        result = analisar_pastagem({"capacidade_suporte": 2.4})

        self.assertEqual(result["data_status"], "insufficient_data")
        self.assertEqual(result["risco"], "indeterminado")
        self.assertIsNone(result["score_estrutural"])
        self.assertIn("ua_por_ha", result["missing_inputs"])
        self.assertIn("chuva_mm", result["missing_inputs"])

    def test_non_finite_values_are_treated_as_missing(self):
        result = analisar_pastagem({
            "ua_por_ha": float("nan"),
            "capacidade_suporte": float("inf"),
            "chuva_mm": 20,
            "dias_sem_chuva": 3,
            "recuperacao_pasto": 80,
        })

        self.assertEqual(result["data_status"], "insufficient_data")
        self.assertIsNone(result["score_estrutural"])
        self.assertIn("ua_por_ha", result["missing_inputs"])
        self.assertIn("capacidade_suporte", result["missing_inputs"])

    def test_complete_stable_inputs_keep_existing_scoring_contract(self):
        result = analisar_pastagem({
            "ua_por_ha": 1.8,
            "capacidade_suporte": 2.4,
            "chuva_mm": 35,
            "dias_sem_chuva": 5,
            "recuperacao_pasto": 75,
        })

        self.assertEqual(result["data_status"], "available")
        self.assertEqual(result["risco"], "baixo")
        self.assertEqual(result["score_estrutural"], 94)
        self.assertEqual(result["risco_sanitario_operacional"], "baixo")

    def test_complete_pressure_and_drought_inputs_preserve_risk_rules(self):
        result = analisar_pastagem({
            "ua_por_ha": 3.2,
            "capacidade_suporte": 2.4,
            "chuva_mm": 30,
            "dias_sem_chuva": 18,
            "recuperacao_pasto": 65,
        })

        self.assertEqual(result["data_status"], "available")
        self.assertEqual(result["risco"], "alto")
        self.assertEqual(result["pressao_bioestrutural"], "critica")
        self.assertEqual(result["score_estrutural"], 49)


if __name__ == "__main__":
    unittest.main()
