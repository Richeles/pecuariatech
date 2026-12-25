import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from eficiencia_nutricional import consumo_medido_ms, indicadores_periodo, residual_individual


class EficienciaTest(unittest.TestCase):
    def test_balanco(self):
        self.assertAlmostEqual(consumo_medido_ms(100, 40, 10, 30, 2, 50), 36)

    def test_indicadores(self):
        r = indicadores_periodo(consumo_ms_kg=360, animal_dias=40,
            ganho_kg=60, custo_alimentar_rs=120, cobertura_integral=True)
        self.assertEqual(r["consumo_real_ms_kg_dia"], 9)
        self.assertEqual(r["conversao_alimentar_real"], 6)
        self.assertEqual(r["custo_por_kg_ganho"], 2)
        self.assertIsNone(r["car_ou_rfi"])

    def test_sem_ganho(self):
        r = indicadores_periodo(consumo_ms_kg=360, animal_dias=40,
            ganho_kg=-1, custo_alimentar_rs=None, cobertura_integral=True)
        self.assertIsNone(r["conversao_alimentar_real"])
        self.assertIsNone(r["custo_por_kg_ganho"])

    def test_rejeicoes(self):
        with self.assertRaises(ValueError):
            consumo_medido_ms(10, 20, 10, 50, 0, 50)
        with self.assertRaises(ValueError):
            indicadores_periodo(consumo_ms_kg=10, animal_dias=1,
                ganho_kg=1, custo_alimentar_rs=1, cobertura_integral=False)
        with self.assertRaises(ValueError):
            residual_individual(cms_observado_kg_dia=float("nan"), cms_predito_kg_dia=1)

    def test_residual(self):
        self.assertEqual(residual_individual(cms_observado_kg_dia=8, cms_predito_kg_dia=9), -1)


if __name__ == "__main__":
    unittest.main()
