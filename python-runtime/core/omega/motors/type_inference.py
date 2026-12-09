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

        pastagem_parent_name = {"nome", "nomepastagem", "nomedapastagem", "nomedopasto", "pastagem", "pasto"}
        pastagem_area = {"area", "areaha", "areahectares", "hectares"}
        pastagem_forage = {
            "tipoforragem", "forragem", "especieforrageira",
            "capacidadeua", "capacidadesuporte", "nutrienteindicado",
            "tipomanejo", "irrigacao", "tipopasto", "tipopastagem",
        }
        pastagem_paddock = {"piquete", "nomepiquete", "identificacaopiquete"}
        pastagem_link = {"pastagemid", "pastagemnome", "nomepastagem", "nomedapastagem", "pastagem", "pasto"}
        pastagem_paddock_meta = {
            "numero", "numeropiquete", "lotacaoua", "lotacao",
            "capacidadeua", "capacidadesuporte", "tipopasto",
            "forragem", "tipoforragem",
        }

        # "ID" is accepted only together with herd-specific fields below;
        # generic row IDs alone must not convert a lot into an animal.
        rebanho_brinco = {"brinco", "tag", "identificacao", "identificador", "id"}
        rebanho_peso_entrada = {"pesoentrada", "pesoentradakg", "pesoinicial", "pesoinicialkg"}
        rebanho_atributos = {"lote", "sexo", "raca", "racabovina", "datanascimento"}

        engorda_lote = {"lote", "identificacaolote"}
        engorda_peso_inicial = {"pesoinicial", "pesoinicialkg", "pesoentrada", "pesoentradakg"}
        engorda_peso_atual = {"pesoatual", "pesoatualkg", "pesofinal", "pesofinalkg"}
        engorda_gmd = {"gmd", "ganhomediario", "ganhomediariodiario"}

        financeiro_data = {
            "data", "datalancamento", "datamovimento", "date", "dt",
            "datacontabil", "datapagamento", "datacompetencia",
        }
        financeiro_valor = {
            "valor", "valortotal", "valorr", "valorrs", "valorbrl",
            "valorreais", "valorbruto", "valorliquido", "total",
            "amount", "montante", "debito", "debitos", "valordebito",
            "credito", "creditos", "valorcredito", "entrada", "entradas",
            "saida", "saidas", "debit", "credit",
        }
        financeiro_historico = {
            "descricao", "historico", "lancamento", "description", "memo",
            "estabelecimento", "fornecedor", "favorecido", "documento",
        }
        financeiro_tipo = {
            "tipo", "natureza", "movimento", "tipomovimento", "operacao",
            "debitocredito",
        }

        for colunas in cabecalhos:
            # Pastagem-pai e piquete-filho usam contratos distintos.
            # Ambos são identificados como Pastagem; o normalizador decide
            # o tipo de registro e a persistência valida o vínculo.
            tem_nome_pastagem = bool(pastagem_parent_name & colunas)
            tem_area = bool(pastagem_area & colunas)
            tem_forragem = bool(pastagem_forage & colunas)
            tem_piquete = bool(pastagem_paddock & colunas)
            tem_link_pastagem = bool(pastagem_link & colunas)
            tem_meta_piquete = bool(pastagem_paddock_meta & colunas)

            nome_pastagem_explicito = bool(
                {"nomepastagem", "nomedapastagem", "nomedopasto"} & colunas
            )
            if (tem_nome_pastagem and tem_area and tem_forragem) or (
                nome_pastagem_explicito and tem_area
            ):
                return "pastagem"
            nome_generico = "nome" in colunas
            numero_piquete = bool({"numero", "numeropiquete", "numpiquete"} & colunas)
            vinculo_explicito = bool({"pastagemid", "pastagemnome", "nomedapastagem", "nomedopasto"} & colunas)
            if tem_piquete and tem_area and (tem_link_pastagem or tem_meta_piquete):
                return "pastagem"
            if nome_generico and numero_piquete and tem_area and vinculo_explicito:
                return "pastagem"

            tem_brinco = bool(rebanho_brinco & colunas)
            tem_peso_entrada = bool(rebanho_peso_entrada & colunas)
            tem_rebanho_atributo = bool(rebanho_atributos & colunas)
            if tem_brinco and tem_peso_entrada and tem_rebanho_atributo:
                return "rebanho"

            if (
                bool(engorda_lote & colunas)
                and bool(engorda_peso_inicial & colunas)
                and bool(engorda_peso_atual & colunas)
                and bool(engorda_gmd & colunas)
            ):
                return "engorda"

            tem_data = bool(financeiro_data & colunas)
            tem_valor = bool(financeiro_valor & colunas)
            tem_historico = bool(financeiro_historico & colunas)
            tem_tipo = bool(financeiro_tipo & colunas)
            if tem_data and tem_valor and (tem_historico or tem_tipo):
                return "financeiro"

        if formato in ("pdf", "text") and cls._inferir_financeiro_por_texto(dados_brutos):
            return "financeiro"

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
