import unittest
from decimal import Decimal

from core.omega.motors.analytics import analisar_financeiro, analisar_rebanho


class MotorPiAnalyticsTests(unittest.TestCase):
    def test_financial_totals_margin_and_monthly_breakdown(self):
        rows = [
            {
                "tipo": "receita",
                "valor": 1234.56,
                "categoria": "Venda de bovinos",
                "data_lancamento": "2026-01-15",
            },
            {
                "tipo": "despesa",
                "valor": 125.50,
                "categoria": "Alimentação",
                "data_lancamento": "2026-01-20",
            },
            {
                "tipo": "despesa",
                "valor": 74.50,
                "categoria": "Sanidade",
                "data_lancamento": "2026-02-02",
            },
        ]

        result = analisar_financeiro(rows)

        self.assertEqual(result["total_receitas_decimal"], Decimal("1234.56"))
        self.assertEqual(result["total_despesas_decimal"], Decimal("200.00"))
        self.assertEqual(result["resultado_decimal"], Decimal("1034.56"))
        self.assertEqual(result["margem_decimal"], Decimal("83.80"))
        self.assertEqual(
            result["resultado_sobre_despesas_decimal"],
            Decimal("517.28"),
        )

        monthly = result["payload"]["mensal"]
        self.assertEqual([item["mes"] for item in monthly], ["2026-01", "2026-02"])
        self.assertEqual(monthly[0]["receitas"], 1234.56)
        self.assertEqual(monthly[0]["despesas"], 125.50)
        self.assertEqual(monthly[0]["resultado"], 1109.06)
        self.assertEqual(monthly[1]["resultado"], -74.50)
        self.assertEqual(monthly[1]["acumulado"], 1034.56)

    def test_brl_rounding_uses_half_up(self):
        result = analisar_financeiro([
            {
                "tipo": "receita",
                "valor": Decimal("1.005"),
                "categoria": "Teste",
                "data_lancamento": "2026-03-01",
            }
        ])
        self.assertEqual(result["total_receitas_decimal"], Decimal("1.01"))

    def test_herd_metrics_preserve_negative_gmd_and_missing_values(self):
        rows = [
            {
                "brinco": "A-1",
                "lote": "Lote A",
                "raca": "Nelore",
                "sexo": "M",
                "peso_entrada": 400,
                "peso_atual": 500,
                "gmd": 0.875,
            },
            {
                "brinco": "A-2",
                "lote": "Lote A",
                "raca": "Nelore",
                "sexo": "F",
                "peso_entrada": 500,
                "peso_atual": 550,
                "gmd": -0.125,
            },
            {
                "brinco": "B-1",
                "lote": "Lote B",
                "raca": "Angus",
                "sexo": "F",
                "peso_entrada": 450,
                "peso_atual": None,
                "gmd": None,
            },
        ]

        result = analisar_rebanho(rows)
        summary = result["resumo"]

        self.assertEqual(summary["animais"], 3)
        self.assertEqual(summary["com_peso_atual"], 2)
        self.assertEqual(summary["peso_atual_medio_kg"], 525.0)
        self.assertEqual(summary["com_gmd_informado"], 2)
        self.assertEqual(summary["gmd_medio_informado_kg_dia"], 0.375)
        self.assertFalse(summary["gmd_calculado"])
        self.assertEqual(result["distribuicao"]["lote"][0], {
            "categoria": "Lote A",
            "quantidade": 2,
        })


if __name__ == "__main__":
    unittest.main()
