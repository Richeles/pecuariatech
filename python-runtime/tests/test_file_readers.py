import io
import sys
import types
import unittest

# Import main.py without initializing the real Supabase singleton.
supabase_stub = types.ModuleType("supabase_client")
supabase_stub.supabase = None
sys.modules["supabase_client"] = supabase_stub

from docx import Document
from openpyxl import Workbook
from reportlab.pdfgen import canvas

from main import UniversalImporter


class MotorPiFileReaderTests(unittest.TestCase):
    def test_xlsx_detection_and_reader(self):
        buffer = io.BytesIO()
        workbook = Workbook()
        sheet = workbook.active
        sheet.append(["Data", "Descrição", "Tipo", "Valor"])
        sheet.append(["31/12/2025", "Venda", "Receita", 1250.75])
        workbook.save(buffer)
        payload = buffer.getvalue()

        detected = UniversalImporter.detectar("financeiro.xlsx", payload)
        self.assertTrue(detected["valido"])
        self.assertEqual(detected["formato"], "excel")
        self.assertEqual(detected["engine"], "openpyxl")

        rows = UniversalImporter.ler(payload, "excel", detected["engine"])
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["Descrição"], "Venda")
        self.assertEqual(rows[0]["Valor"], 1250.75)

    def test_csv_reader_detects_semicolon_and_preserves_quoted_content(self):
        payload = (
            "Data;Descrição;Tipo;Valor\n"
            '31/12/2025;"Venda; lote 2";Receita;"R$ 1.234,56"\n'
        ).encode("utf-8")

        detected = UniversalImporter.detectar("financeiro.csv", payload)
        self.assertTrue(detected["valido"])
        self.assertEqual(detected["formato"], "csv")

        result = UniversalImporter.ler(payload, "csv")
        self.assertEqual(result["separador"], ";")
        rows, warnings = UniversalImporter.normalizar_financeiro(result, "csv")
        self.assertEqual(warnings, [])
        self.assertEqual(rows[0]["descricao"], "Venda; lote 2")

    def test_docx_table_reader(self):
        document = Document()
        table = document.add_table(rows=2, cols=4)
        headers = ["Data", "Descrição", "Tipo", "Valor"]
        values = ["31/12/2025", "Venda de animais", "Receita", "R$ 2.500,00"]
        for index, value in enumerate(headers):
            table.cell(0, index).text = value
        for index, value in enumerate(values):
            table.cell(1, index).text = value

        buffer = io.BytesIO()
        document.save(buffer)
        payload = buffer.getvalue()

        detected = UniversalImporter.detectar("financeiro.docx", payload)
        self.assertTrue(detected["valido"])
        self.assertEqual(detected["formato"], "docx")

        rows = UniversalImporter.ler(payload, "docx")
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["Descrição"], "Venda de animais")

    def test_text_reader_supports_windows_1252(self):
        payload = "Descrição;Valor\nVenda de bezerros;R$ 1.200,00\n".encode("cp1252")
        detected = UniversalImporter.detectar("financeiro.txt", payload)
        self.assertTrue(detected["valido"])
        self.assertEqual(detected["formato"], "text")

        result = UniversalImporter.ler(payload, "text")
        self.assertIn("Venda de bezerros", result["texto"])
        self.assertTrue(result["linhas"])

    def test_digital_pdf_reader_extracts_text(self):
        buffer = io.BytesIO()
        pdf = canvas.Canvas(buffer)
        pdf.drawString(72, 750, "Relatorio financeiro")
        pdf.drawString(72, 730, "31/12/2025 Venda de animais Receita R$ 1.200,00")
        pdf.save()
        payload = buffer.getvalue()

        detected = UniversalImporter.detectar("financeiro.pdf", payload)
        self.assertTrue(detected["valido"])
        self.assertEqual(detected["formato"], "pdf")

        result = UniversalImporter.ler(payload, "pdf")
        self.assertIn("Relatorio financeiro", result["texto"])
        self.assertTrue(result["linhas"])
        self.assertIsInstance(result["tabelas"], list)


if __name__ == "__main__":
    unittest.main()
