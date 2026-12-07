import unittest

from engine_rebanho import correlacionar_rebanho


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


if __name__ == "__main__":
    unittest.main()
