import ast
import json
import unittest
from pathlib import Path

# Executa a função real sem inicializar clientes externos.
tree = ast.parse((Path(__file__).resolve().parents[1] / "nura.py").read_text(encoding="utf-8"))
node = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == "_contexto_executivo_seguro")
namespace = {}
exec(compile(ast.Module(body=[node], type_ignores=[]), "nura.py", "exec"), namespace)
project = namespace["_contexto_executivo_seguro"]


class ExecutivePrivacyTests(unittest.TestCase):
    def test_unauthorized(self):
        self.assertEqual(project({"authorized": False}, {"authorized": False}),
                         {"snapshot": None, "financial_report": None})

    def test_financial_isolation(self):
        result = project({"authorized": True, "financeiroAdmin": {"receitaBruta": 123},
                          "financeiroTitulares": {"holders": 2, "receitaBruta": 999}},
                         {"authorized": True, "officialLedger": {"status": "available",
                          "records": [{"description": "PRIVATE", "value": 999}]},
                          "summary": {"adminMaster": {"receipts": 123},
                                      "otherTenants": {"receipts": 999, "holders": 2}}})
        self.assertEqual(result["snapshot"]["financeiroAdmin"]["receitaBruta"], 123)
        self.assertEqual(result["financial_report"]["summary"]["adminMaster"]["receipts"], 123)
        self.assertNotIn("PRIVATE", json.dumps(result))
        self.assertNotIn("999", json.dumps(result))

    def test_unknown_fields_and_nonfinite(self):
        result = project({"authorized": True, "assinaturas": {"activeRecords": float("nan"),
                         "plans": {"basico": 2, "PRIVATE": 5}, "note": "PRIVATE"}}, None)
        self.assertEqual(result["snapshot"]["assinaturas"]["plans"], {"basico": 2})
        self.assertNotIn("activeRecords", result["snapshot"]["assinaturas"])
        self.assertNotIn("PRIVATE", json.dumps(result, allow_nan=False))

    def test_commercial_aggregates(self):
        result = project({"authorized": True, "auditoriaDetalhada": {"concessoesGratuitas":
                         {"records": [{"plano": "premium_dominus", "quantidade": 2,
                                       "desconto_percentual": 100, "data_fim": "PRIVATE"}]}}},
                         {"authorized": True, "receitaComercial": {"assinaturas":
                          {"quantidade": 1, "centavos": 4749}}})
        group = result["snapshot"]["auditoriaDetalhada"]["concessoesGratuitas"]["grupos_agregados"][0]
        self.assertEqual(group["quantidade"], 2)
        self.assertEqual(result["financial_report"]["receitaComercial"]["assinaturas"]["centavos"], 4749)
        self.assertNotIn("PRIVATE", json.dumps(result))


if __name__ == "__main__":
    unittest.main()
