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
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle

from main import UniversalImporter, preparar_previa_nura
from core.omega.motors.type_inference import TypeInferenceMotor


class MotorPiFileReaderTests(unittest.TestCase):
    def test_previa_nura_reutiliza_leitores_de_pdf_e_word(self):
        word = io.BytesIO()
        documento = Document()
        tabela = documento.add_table(rows=2, cols=2)
        tabela.cell(0, 0).text = "Brinco"
        tabela.cell(0, 1).text = "Vacina"
        tabela.cell(1, 0).text = "0123"
        tabela.cell(1, 1).text = "Registro"
        documento.save(word)
        previa = preparar_previa_nura("registros.docx", word.getvalue())
        self.assertEqual(previa["modo"], "previa_nura")
        self.assertEqual(previa["tabelas"][0][1], ["0123", "Registro"])

        pdf = io.BytesIO()
        pagina = canvas.Canvas(pdf)
        pagina.drawString(72, 720, "Brinco: 0456")
        pagina.drawString(72, 700, "Vacina: Registro")
        pagina.save()
        previa = preparar_previa_nura("registros.pdf", pdf.getvalue())
        self.assertIn("Brinco: 0456", previa["linhas"])

    def test_previa_nura_rejeita_pdf_sem_texto_e_arquivo_renomeado(self):
        pdf = io.BytesIO()
        pagina = canvas.Canvas(pdf)
        pagina.rect(10, 10, 10, 10)
        pagina.showPage()
        pagina.save()
        with self.assertRaisesRegex(ValueError, "OCR"):
            preparar_previa_nura("registros.pdf", pdf.getvalue())
        with self.assertRaisesRegex(ValueError, "PDF ou DOCX válido"):
            preparar_previa_nura("registros.pdf", b"brinco;data")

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

    def test_xlsx_multiple_tabs_are_independently_classified(self):
        buffer = io.BytesIO()
        workbook = Workbook()

        pasture = workbook.active
        pasture.title = "Pastagens"
        pasture.append(["Nome da Pastagem", "Área (ha)", "Forragem"])
        pasture.append(["Braquiária Norte", 18.5, "Brachiaria brizantha"])

        engorda = workbook.create_sheet("Engorda")
        engorda.append(["Lote", "Peso Inicial (kg)", "Peso Atual (kg)", "GMD"])
        engorda.append(["Lote A", 350, 410, 1.2])

        paddocks = workbook.create_sheet("Piquetes")
        paddocks.append(["Nome", "Área (ha)", "Número", "Pastagem ID"])
        paddocks.append(["Piquete 1", 4.5, 1, "11111111-1111-4111-8111-111111111111"])

        workbook.save(buffer)
        sheets = UniversalImporter.ler_planilhas(
            buffer.getvalue(),
            engine="openpyxl",
        )

        self.assertEqual([sheet["nome"] for sheet in sheets], [
            "Pastagens", "Engorda", "Piquetes"
        ])
        self.assertEqual(
            TypeInferenceMotor._inferir(sheets[0]["linhas"], "excel"),
            "pastagem",
        )
        self.assertEqual(
            TypeInferenceMotor._inferir(sheets[1]["linhas"], "excel"),
            "engorda",
        )
        self.assertEqual(
            TypeInferenceMotor._inferir(sheets[2]["linhas"], "excel"),
            "pastagem",
        )

        pasture_rows, pasture_warnings = UniversalImporter.normalizar_pastagem(
            sheets[0]["linhas"], "excel"
        )
        self.assertEqual(pasture_warnings, [])
        self.assertEqual(pasture_rows[0]["nome"], "Braquiária Norte")
        self.assertEqual(pasture_rows[0]["area"], 18.5)

        paddock_rows, paddock_warnings = UniversalImporter.normalizar_pastagem(
            sheets[2]["linhas"], "excel"
        )
        self.assertEqual(paddock_warnings, [])
        self.assertEqual(paddock_rows[0]["tipo_registro"], "piquete")
        self.assertEqual(paddock_rows[0]["pastagem_id"], "11111111-1111-4111-8111-111111111111")

        engorda_rows, engorda_warnings = UniversalImporter.normalizar_engorda(
            sheets[1]["linhas"], "excel"
        )
        self.assertEqual(engorda_warnings, [])
        self.assertEqual(engorda_rows[0]["lote"], "Lote A")
        self.assertEqual(engorda_rows[0]["peso_inicial"], 350.0)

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


    def _docx_table(self, headers, values):
        document = Document()
        table = document.add_table(rows=1, cols=len(headers))
        for index, value in enumerate(headers):
            table.cell(0, index).text = str(value)
        row = table.add_row()
        for index, value in enumerate(values):
            row.cells[index].text = str(value)
        buffer = io.BytesIO()
        document.save(buffer)
        return buffer.getvalue()

    def _pdf_table(self, headers, values):
        buffer = io.BytesIO()
        document = SimpleDocTemplate(buffer, pagesize=letter)
        table = Table([headers, values], repeatRows=1)
        table.setStyle(TableStyle([
            ("GRID", (0, 0), (-1, -1), 0.5, colors.black),
            ("BACKGROUND", (0, 0), (-1, 0), colors.lightgrey),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
        ]))
        document.build([table])
        return buffer.getvalue()

    def test_docx_tabular_supports_rebanho_pastagem_and_engorda(self):
        fixtures = [
            (
                "rebanho",
                ["Brinco", "Lote", "Sexo", "Raça", "Peso Entrada (kg)", "Data Nascimento"],
                ["DOCX-R-001", "Lote R", "F", "Nelore", "280", "15/03/2024"],
                UniversalImporter.normalizar_rebanho,
            ),
            (
                "pastagem",
                ["Nome da Pastagem", "Área (ha)", "Forragem"],
                ["Pasto DOCX", "18.5", "Brachiaria brizantha"],
                UniversalImporter.normalizar_pastagem,
            ),
            (
                "engorda",
                ["Lote", "Peso Inicial (kg)", "Peso Atual (kg)", "GMD"],
                ["Lote DOCX", "350", "420", "1.1"],
                UniversalImporter.normalizar_engorda,
            ),
        ]

        for module, headers, values, normalizer in fixtures:
            with self.subTest(module=module):
                payload = self._docx_table(headers, values)
                detected = UniversalImporter.detectar(f"{module}.docx", payload)
                self.assertTrue(detected["valido"])
                self.assertEqual(detected["formato"], "docx")

                rows = UniversalImporter.ler(payload, "docx")
                self.assertEqual(TypeInferenceMotor._inferir(rows, "docx"), module)

                records, warnings = normalizer(rows, "docx")
                self.assertEqual(warnings, [])
                self.assertEqual(len(records), 1)

    def test_pdf_tabular_supports_rebanho_pastagem_and_engorda(self):
        fixtures = [
            (
                "rebanho",
                ["Brinco", "Lote", "Sexo", "Peso Entrada", "Data Nascimento"],
                ["PDF-R-001", "Lote PDF", "F", "265", "10/02/2024"],
                UniversalImporter.normalizar_rebanho,
            ),
            (
                "pastagem",
                ["Nome da Pastagem", "Área (ha)", "Forragem"],
                ["Pasto PDF", "22.5", "Panicum maximum"],
                UniversalImporter.normalizar_pastagem,
            ),
            (
                "engorda",
                ["Lote", "Peso Inicial (kg)", "Peso Atual (kg)", "GMD"],
                ["Lote PDF", "360", "430", "1.0"],
                UniversalImporter.normalizar_engorda,
            ),
        ]

        for module, headers, values, normalizer in fixtures:
            with self.subTest(module=module):
                payload = self._pdf_table(headers, values)
                detected = UniversalImporter.detectar(f"{module}.pdf", payload)
                self.assertTrue(detected["valido"])
                self.assertEqual(detected["formato"], "pdf")

                raw = UniversalImporter.ler(payload, "pdf", detected.get("engine"))
                self.assertEqual(TypeInferenceMotor._inferir(raw, "pdf"), module)

                records, warnings = normalizer(raw, "pdf")
                self.assertEqual(warnings, [])
                self.assertEqual(len(records), 1)


if __name__ == "__main__":
    unittest.main()
