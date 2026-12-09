import sys
import types
import unittest
from decimal import Decimal

# main.py imports the configured Supabase singleton at module import time.
# Replace only that import dependency for these pure parser tests: no client,
# credentials, network request, query or write is created.
supabase_stub = types.ModuleType("supabase_client")
supabase_stub.supabase = None
sys.modules["supabase_client"] = supabase_stub

from main import UniversalImporter
from core.omega.motors.type_inference import TypeInferenceMotor


class MotorPiNormalizerTests(unittest.TestCase):
    def test_brazilian_currency_and_dates(self):
        self.assertEqual(
            UniversalImporter._valor_financeiro("R$ 1.234,56"),
            Decimal("1234.56"),
        )
        self.assertEqual(
            UniversalImporter._valor_financeiro("(R$ 500,00)"),
            Decimal("-500.00"),
        )
        self.assertEqual(
            UniversalImporter._data_financeira("31/12/2025"),
            "2025-12-31",
        )

    def test_financial_headers_and_normalization(self):
        row = {
            "Data Lançamento": "31/12/2025",
            "Descrição": "Venda de bezerros",
            "Tipo": "Receita",
            "Valor (R$)": "R$ 1.234,56",
        }
        records, warnings = UniversalImporter.normalizar_financeiro([row], "excel")

        self.assertEqual(warnings, [])
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["valor"], 1234.56)
        self.assertEqual(records[0]["tipo"], "receita")
        self.assertEqual(records[0]["data_lancamento"], "2025-12-31")
        self.assertEqual(TypeInferenceMotor._inferir([row], "excel"), "financeiro")

    def test_csv_semicolon_inside_quoted_description(self):
        source = {
            "separador": ";",
            "linhas": [
                "Data;Descrição;Tipo;Valor",
                '31/12/2025;"Venda; lote 2";Receita;"R$ 1.234,56"',
            ],
        }
        records, warnings = UniversalImporter.normalizar_financeiro(source, "csv")

        self.assertEqual(warnings, [])
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["descricao"], "Venda; lote 2")

    def test_herd_normalization_preserves_missing_metrics(self):
        row = {
            "Brinco": "TESTE-IMPORT-001",
            "Lote": "LOTE-01",
            "Sexo": "M",
            "Raça": "Nelore",
            "Peso Entrada (kg)": "1.234,50",
            "Data Nascimento": "15/03/2023",
        }
        animals, warnings = UniversalImporter.normalizar_rebanho([row], "excel")

        self.assertEqual(warnings, [])
        self.assertEqual(len(animals), 1)
        self.assertEqual(animals[0]["peso_entrada"], 1234.5)
        self.assertEqual(animals[0]["data_nascimento"], "2023-03-15")
        self.assertIsNone(animals[0]["peso_atual"])
        self.assertIsNone(animals[0]["gmd"])
        self.assertEqual(TypeInferenceMotor._inferir([row], "excel"), "rebanho")

    def test_external_animal_id_is_recognized_and_normalized_as_rebanho(self):
        row = {
            "ID": "PT00001",
            "Lote": "L001",
            "Sexo": "M",
            "Raca": "Senepol",
            "Peso_Entrada": 332,
            "Peso_Atual": 415.2,
            "GMD": 1.26,
            "Dias_Cocho": 66,
        }

        self.assertEqual(TypeInferenceMotor._inferir([row], "excel"), "rebanho")

        animals, warnings = UniversalImporter.normalizar_rebanho([row], "excel")
        self.assertEqual(warnings, [])
        self.assertEqual(len(animals), 1)
        self.assertEqual(animals[0]["brinco"], "PT00001")
        self.assertEqual(animals[0]["lote"], "L001")
        self.assertEqual(animals[0]["peso_entrada"], 332)
        self.assertEqual(animals[0]["peso_atual"], 415.2)
        self.assertEqual(animals[0]["gmd"], 1.26)

    def test_aggregated_lot_summary_is_not_misclassified_as_herd_or_engorda(self):
        row = {
            "Lote": "L001",
            "Cabecas": 100,
            "GMD": 1.34,
            "Conversao": 7.6,
            "Mortalidade": 0,
            "ICBC": 1.03,
        }

        self.assertEqual(TypeInferenceMotor._inferir([row], "excel"), "unknown")

    def test_birth_date_header_can_identify_rebanho_without_other_attributes(self):
        row = {
            "Brinco": "TESTE-IMPORT-002",
            "Peso Entrada (kg)": "220",
            "Data Nascimento": "2022-09-04",
        }
        self.assertEqual(TypeInferenceMotor._inferir([row], "excel"), "rebanho")

    def test_ambiguous_pdf_is_not_forced_into_finance(self):
        source = {
            "linhas": ["Relatório técnico sem estrutura financeira"],
            "tabelas": [],
        }
        self.assertEqual(TypeInferenceMotor._inferir(source, "pdf"), "unknown")


    def test_explicit_pasture_name_and_area_identify_pastagem_without_forage(self):
        row = {
            "Nome da Pastagem": "Pasto Norte",
            "Área (ha)": "18,5",
        }

        self.assertEqual(TypeInferenceMotor._inferir([row], "excel"), "pastagem")

        records, warnings = UniversalImporter.normalizar_pastagem([row], "excel")
        self.assertEqual(warnings, [])
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["tipo_registro"], "pastagem")
        self.assertEqual(records[0]["nome"], "Pasto Norte")
        self.assertEqual(records[0]["area"], 18.5)



if __name__ == "__main__":
    unittest.main()
