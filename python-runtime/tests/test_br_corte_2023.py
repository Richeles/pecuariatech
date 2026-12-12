import unittest

from core.nutricao.br_corte_2023 import (
    BrCorteInputError,
    calcular_brcorte_2023,
)


class BrCorte2023EngineTests(unittest.TestCase):
    """Official worked example: BR-CORTE 2023, Chapter 17, pages 432–433."""

    def setUp(self):
        self.reference_input = {
            "grupo_genetico": "zebuino",
            "classe_sexual": "machos_inteiros",
            "sistema_producao": "confinamento",
            "peso_corporal_kg": 520,
            "gmd_kg_dia": 1.4,
        }

    def assertAlmost(self, result, field, expected, places=1):
        self.assertAlmostEqual(result["resultados"][field], expected, places=places)

    def test_official_br_corte_2023_worked_example(self):
        result = calcular_brcorte_2023(self.reference_input)

        self.assertEqual(result["modelo"], "BR-CORTE-2023")
        self.assertEqual(result["status"], "baseline_calculado")
        self.assertAlmost(result, "consumo_ms_kg_dia", 10.62, 1)
        self.assertAlmost(result, "ganho_peso_corpo_vazio_kg_dia", 1.355, 3)
        self.assertAlmost(result, "peso_corporal_jejum_kg", 509.5, 1)
        self.assertAlmost(result, "peso_corpo_vazio_kg", 450.1, 1)
        self.assertAlmost(result, "energia_liquida_ganho_mcal_dia", 8.16, 2)
        self.assertAlmost(result, "eficiencia_energia_ganho_kg", 0.476, 3)
        self.assertAlmost(result, "energia_metabolizavel_ganho_mcal_dia", 17.15, 1)
        self.assertAlmost(result, "energia_liquida_mantença_mcal_dia", 7.33, 1)
        self.assertAlmost(result, "eficiencia_energia_mantença_km", 0.731, 3)
        self.assertAlmost(result, "energia_metabolizavel_mantença_mcal_dia", 10.03, 1)
        self.assertAlmost(result, "energia_metabolizavel_total_mcal_dia", 27.18, 1)
        self.assertAlmost(result, "energia_digestivel_total_mcal_dia", 32.15, 1)
        self.assertAlmost(result, "ndt_kg_dia", 7.31, 1)
        self.assertAlmost(result, "ndt_percent_ms", 68.8, 1)
        self.assertAlmost(result, "proteina_metabolizavel_mantença_g_dia", 386.1, 1)
        self.assertAlmost(result, "proteina_liquida_ganho_g_dia", 187.5, 1)
        self.assertAlmost(result, "proteina_metabolizavel_ganho_g_dia", 395.6, 1)
        self.assertAlmost(result, "proteina_metabolizavel_total_g_dia", 781.7, 1)

    def test_official_protein_example_requires_reported_crude_protein_intake(self):
        payload = {**self.reference_input, "consumo_pb_kg_dia": 1.135}
        result = calcular_brcorte_2023(payload)
        supply = result["aporte_proteico_calculado"]

        self.assertIsNotNone(supply)
        self.assertAlmostEqual(supply["pb_microbiana_g_dia"], 789.3, places=1)
        self.assertAlmostEqual(supply["pdr_g_dia"], 789.3, places=1)
        self.assertAlmostEqual(supply["pndr_g_dia"], 345.6, places=1)
        self.assertAlmostEqual(supply["pb_total_g_dia"], 1135.0, places=0)

    def test_does_not_invent_crude_protein_intake_or_rdp_rup(self):
        result = calcular_brcorte_2023(self.reference_input)
        self.assertIsNone(result["aporte_proteico_calculado"])
        self.assertFalse(result["pronto_para_recomendacao"])
        self.assertTrue(result["bloqueios_recomendacao"])

    def test_rejects_unsupported_genetic_group(self):
        payload = {**self.reference_input, "grupo_genetico": "cruzado_angus"}
        with self.assertRaises(BrCorteInputError):
            calcular_brcorte_2023(payload)

    def test_rejects_unsupported_sexual_category(self):
        payload = {**self.reference_input, "classe_sexual": "machos_castrados"}
        with self.assertRaises(BrCorteInputError):
            calcular_brcorte_2023(payload)

    def test_rejects_unsupported_production_system(self):
        payload = {**self.reference_input, "sistema_producao": "a_pasto"}
        with self.assertRaises(BrCorteInputError):
            calcular_brcorte_2023(payload)

    def test_rejects_non_finite_and_out_of_range_inputs(self):
        for value in (float("nan"), float("inf"), 0, 1000):
            with self.subTest(weight=value):
                payload = {**self.reference_input, "peso_corporal_kg": value}
                with self.assertRaises(BrCorteInputError):
                    calcular_brcorte_2023(payload)

    def test_rejects_values_outside_observed_confinement_envelope(self):
        out_of_range = [
            {**self.reference_input, "peso_corporal_kg": 250},
            {**self.reference_input, "peso_corporal_kg": 594},
            {**self.reference_input, "gmd_kg_dia": 0.62},
            {**self.reference_input, "gmd_kg_dia": 2.33},
        ]
        for payload in out_of_range:
            with self.subTest(payload=payload):
                with self.assertRaises(BrCorteInputError):
                    calcular_brcorte_2023(payload)

    def test_result_contains_provenance_and_no_recommendation(self):
        result = calcular_brcorte_2023(self.reference_input)
        self.assertEqual(result["fontes"]["ano"], 2023)
        self.assertIn(17, result["fontes"]["capitulos"])
        self.assertIn("PCVZ", " ".join(result["premissas"]))
        self.assertFalse(result["pronto_para_recomendacao"])


if __name__ == "__main__":
    unittest.main()
