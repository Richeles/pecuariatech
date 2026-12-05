import csv
import logging
import re
import unicodedata

logger = logging.getLogger(__name__)


class TypeInferenceMotor:
    observes = ["dados_brutos", "formato", "tipo_fornecido"]

    @staticmethod
    def _normalizar_coluna(value) -> str:
        text = unicodedata.normalize("NFKD", str(value or ""))
        text = text.encode("ascii", "ignore").decode("ascii").lower()
        return re.sub(r"[^a-z0-9]", "", text)

    @classmethod
    def _cabecalhos(cls, dados_brutos, formato: str) -> list[set[str]]:
        cabecalhos = []

        if formato == "csv" and isinstance(dados_brutos, dict):
            linhas = dados_brutos.get("linhas", [])
            separador = dados_brutos.get("separador", ",")
            if linhas:
                try:
                    cabecalho = next(csv.reader([linhas[0]], delimiter=separador))
                    cabecalhos.append({cls._normalizar_coluna(c) for c in cabecalho})
                except (csv.Error, TypeError, StopIteration):
                    logger.warning("[TypeInference] Cabeçalho CSV inválido.")

        elif formato in ("excel", "docx") and isinstance(dados_brutos, list) and dados_brutos:
            if isinstance(dados_brutos[0], dict):
                cabecalhos.append({
                    cls._normalizar_coluna(c)
                    for c in dados_brutos[0].keys()
                })

        elif formato == "pdf" and isinstance(dados_brutos, dict):
            for tabela in dados_brutos.get("tabelas", []):
                if tabela and len(tabela) >= 2:
                    cabecalhos.append({
                        cls._normalizar_coluna(c)
                        for c in tabela[0]
                    })

        elif formato == "text" and isinstance(dados_brutos, dict):
            for linha in dados_brutos.get("linhas", [])[:20]:
                for separador in (";", "\t", ","):
                    if separador in linha:
                        campos = next(csv.reader([linha], delimiter=separador))
                        candidatos = {cls._normalizar_coluna(c) for c in campos}
                        if len(candidatos) >= 2:
                            cabecalhos.append(candidatos)
                            break

        return cabecalhos

    @staticmethod
    def _inferir_financeiro_por_texto(dados_brutos) -> bool:
        if not isinstance(dados_brutos, dict):
            return False

        linhas = dados_brutos.get("linhas", [])[:30]
        texto = " ".join(str(linha) for linha in linhas).lower()
        tem_data = bool(re.search(r"\b\d{2}[/-]\d{2}[/-]\d{2,4}\b|\b\d{4}-\d{2}-\d{2}\b", texto))
        tem_valor = bool(re.search(r"(?:r\$\s*)?-?\d[\d.,]*", texto))
        termos = (
            "venda", "compra", "receita", "despesa", "debito", "débito",
            "credito", "crédito", "pagamento", "recebimento", "saldo", "boleto",
        )
        tem_natureza = any(term in texto for term in termos)
        return tem_data and tem_valor and tem_natureza

    @classmethod
    def _inferir(cls, dados_brutos, formato: str) -> str:
        cabecalhos = cls._cabecalhos(dados_brutos, formato)

        pastagem_kw = {"piquete", "areaha", "lotacaoua", "forragem"}
        rebanho_kw = {"brinco", "lote", "sexo", "raca", "pesoentrada"}
        engorda_kw = {"lote", "pesoinicial", "pesoatual", "gmd"}

        financeiro_data = {"data", "datalancamento", "datamovimento", "date", "datacontabil"}
        financeiro_valor = {"valor", "valortotal", "total", "amount", "montante"}
        financeiro_historico = {"descricao", "historico", "lancamento", "description", "memo"}
        financeiro_tipo = {"tipo", "natureza", "movimento", "tipomovimento", "operacao"}
        financeiro_debito_credito = {"debito", "credito", "entrada", "saida"}

        for colunas in cabecalhos:
            match_pastagem = len(pastagem_kw & colunas)
            match_rebanho = len(rebanho_kw & colunas)
            match_engorda = len(engorda_kw & colunas)

            if match_pastagem >= 3:
                return "pastagem"
            if {"brinco", "pesoentrada"}.issubset(colunas) and match_rebanho >= 2:
                return "rebanho"
            if {"lote", "pesoinicial", "pesoatual"}.issubset(colunas) and match_engorda >= 3:
                return "engorda"

            tem_data = bool(financeiro_data & colunas)
            tem_valor = bool(financeiro_valor & colunas)
            tem_historico = bool(financeiro_historico & colunas)
            tem_debito_credito = bool(financeiro_debito_credito & colunas)

            if tem_data and tem_valor and (tem_historico or tem_debito_credito or bool(financeiro_tipo & colunas)):
                return "financeiro"

        if formato in ("pdf", "text") and cls._inferir_financeiro_por_texto(dados_brutos):
            return "financeiro"

        # Não transformar formato desconhecido em Financeiro por padrão.
        return "unknown"

    def execute(self, center):
        tipo_fornecido = center.read("tipo_fornecido", "auto")
        if tipo_fornecido != "auto":
            if center.read("tipo") != tipo_fornecido:
                center.publish("tipo", tipo_fornecido, confidence=1.0, source="type_inference")
            return

        dados = center.read("dados_brutos")
        formato = center.read("formato", "csv")
        if not dados:
            return

        tipo = self._inferir(dados, formato)
        logger.info("[TypeInference] Tipo inferido: %s", tipo)
        if center.read("tipo") != tipo:
            confidence = 0.98 if tipo != "unknown" else 1.0
            center.publish("tipo", tipo, confidence=confidence, source="type_inference")
