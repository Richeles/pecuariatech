import sys
import types
import unittest
from unittest.mock import AsyncMock, patch

# O teste é isolado: não acessa credenciais nem o banco real.
supabase_stub = types.ModuleType("supabase_client")
supabase_stub.supabase = None
sys.modules["supabase_client"] = supabase_stub

from application import dashboard_application
from equacao_y import pastagem_repository, rebanho_repository


class FakeQuery:
    def __init__(self, table_name, rows):
        self.table_name = table_name
        self.rows = rows

    def select(self, _columns):
        return self

    def eq(self, _column, _value):
        return self

    def execute(self):
        return types.SimpleNamespace(data=self.rows)


class FakeSupabase:
    def __init__(self, rows):
        self.rows = rows
        self.last_table = None

    def table(self, table_name):
        self.last_table = table_name
        return FakeQuery(table_name, self.rows)


class DashboardRepositoryTests(unittest.IsolatedAsyncioTestCase):
    async def test_herd_repository_reads_current_animals_summary(self):
        fake = FakeSupabase([{
            "total_animais": 3,
            "peso_medio": 352.833333,
            "gmd_medio": 0.92,
            "total_lotes": 2,
            "total_piquetes": 2,
        }])

        with patch.object(rebanho_repository, "supabase", fake):
            result = await rebanho_repository.obter_rebanho("producer-test")

        self.assertEqual(fake.last_table, "vw_rebanho_resumo")
        self.assertEqual(result["quantidade"], 3)
        self.assertAlmostEqual(result["peso_medio"], 352.833333)
        self.assertAlmostEqual(result["gmd_medio"], 0.92)

    async def test_pasture_repository_reads_current_operational_summary(self):
        fake = FakeSupabase([{
            "total_pastagens": 1,
            "total_piquetes": 2,
            "area_total_ha": 18.5,
            "area_piquetes_ha": 18.5,
            "capacidade_suporte_ua": 22,
        }])

        with patch.object(pastagem_repository, "supabase", fake):
            result = await pastagem_repository.obter_pastagem("producer-test")

        self.assertEqual(fake.last_table, "vw_pastagem_operacional_resumo")
        self.assertEqual(result["total_piquetes"], 2)
        self.assertEqual(result["area_total_ha"], 18.5)
        self.assertEqual(result["capacidade_suporte_ua"], 22)


class DashboardApplicationTests(unittest.IsolatedAsyncioTestCase):
    async def test_imported_financial_and_gmd_metrics_are_reused(self):
        with (
            patch.object(dashboard_application, "obter_financeiro", new=AsyncMock(return_value={
                "receita_bruta": 1250,
                "custo_operacional": 320,
                "lucro_liquido": 930,
            })),
            patch.object(dashboard_application, "obter_rebanho", new=AsyncMock(return_value={
                "quantidade": 3,
                "peso_medio": 352.833333,
            })),
            patch.object(dashboard_application, "obter_pastagem", new=AsyncMock(return_value={
                "area_total_ha": 18.5,
                "total_piquetes": 2,
                "capacidade_suporte_ua": 22,
            })),
            patch.object(dashboard_application, "obter_engorda", new=AsyncMock(return_value={
                "gmd_medio": 1.105,
                "peso_inicial_medio": 332.5,
                "peso_final_medio": 410,
                "duracao_media": 70,
            })),
            patch.object(dashboard_application, "obter_sanidade", new=AsyncMock(return_value={})),
            patch.object(dashboard_application, "obter_esg", new=AsyncMock(return_value={})),
            patch.object(dashboard_application, "obter_governanca", new=AsyncMock(return_value={})),
            patch.object(dashboard_application, "obter_rastreabilidade", new=AsyncMock(return_value={})),
            patch.object(dashboard_application, "obter_maturidade_digital", new=AsyncMock(return_value={})),
            patch.object(dashboard_application, "obter_compliance", new=AsyncMock(return_value={})),
            patch.object(dashboard_application, "obter_capital_intelectual", new=AsyncMock(return_value={})),
        ):
            result = await dashboard_application.gerar_dashboard_dto("producer-test")

        self.assertAlmostEqual(result["roi"], 74.4)
        self.assertAlmostEqual(result["margem"], 74.4)
        self.assertAlmostEqual(result["gmd"], 1.105)
        self.assertEqual(result["quantidade"], 3)
        self.assertEqual(result["peso_medio"], 352.833333)
        self.assertEqual(result["area_total_ha"], 18.5)
        self.assertEqual(result["lotacao"], None)
        self.assertIsNone(result["score_pi"])
        self.assertIsNone(result["capital_score"])
        self.assertEqual(result["risco_estrutural"], "indisponivel")

    async def test_scores_are_calculated_only_when_all_components_exist(self):
        with (
            patch.object(dashboard_application, "obter_financeiro", new=AsyncMock(return_value={
                "receita_bruta": 1000,
                "custo_operacional": 600,
                "lucro_liquido": 400,
            })),
            patch.object(dashboard_application, "obter_rebanho", new=AsyncMock(return_value={
                "quantidade": 10,
                "peso_medio": 400,
            })),
            patch.object(dashboard_application, "obter_pastagem", new=AsyncMock(return_value={
                "area_total_ha": 10,
                "lotacao_ponderada": 1.0,
            })),
            patch.object(dashboard_application, "obter_engorda", new=AsyncMock(return_value={
                "gmd_medio": 1.2,
            })),
            patch.object(dashboard_application, "obter_sanidade", new=AsyncMock(return_value={"score": 65})),
            patch.object(dashboard_application, "obter_esg", new=AsyncMock(return_value={"score": 70})),
            patch.object(dashboard_application, "obter_governanca", new=AsyncMock(return_value={"score": 75})),
            patch.object(dashboard_application, "obter_rastreabilidade", new=AsyncMock(return_value={"score": 80})),
            patch.object(dashboard_application, "obter_maturidade_digital", new=AsyncMock(return_value={"score": 60})),
            patch.object(dashboard_application, "obter_compliance", new=AsyncMock(return_value={"score": 90})),
            patch.object(dashboard_application, "obter_capital_intelectual", new=AsyncMock(return_value={"score": 85})),
        ):
            result = await dashboard_application.gerar_dashboard_dto("producer-test")

        self.assertAlmostEqual(result["score_pi"], 60.5)
        self.assertAlmostEqual(result["capital_score"], 75.25)
        self.assertEqual(result["risco_estrutural"], "baixo")

    async def test_empty_sources_are_null_not_false_zero_scores(self):
        empty_patchers = [
            patch.object(dashboard_application, name, new=AsyncMock(return_value={}))
            for name in (
                "obter_financeiro",
                "obter_rebanho",
                "obter_pastagem",
                "obter_engorda",
                "obter_sanidade",
                "obter_esg",
                "obter_governanca",
                "obter_rastreabilidade",
                "obter_maturidade_digital",
                "obter_compliance",
                "obter_capital_intelectual",
            )
        ]
        for patcher in empty_patchers:
            patcher.start()
        try:
            result = await dashboard_application.gerar_dashboard_dto("producer-test")
        finally:
            for patcher in reversed(empty_patchers):
                patcher.stop()

        self.assertIsNone(result["roi"])
        self.assertIsNone(result["margem"])
        self.assertIsNone(result["gmd"])
        self.assertIsNone(result["lotacao"])
        self.assertIsNone(result["score_pi"])
        self.assertIsNone(result["capital_score"])


if __name__ == "__main__":
    unittest.main()
