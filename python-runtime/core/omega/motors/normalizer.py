import logging

logger = logging.getLogger(__name__)


class NormalizerMotor:
    observes = ["dados_brutos", "tipo", "formato"]

    @staticmethod
    def _linhas_esperadas(dados, formato, tipo):
        if isinstance(dados, list):
            return len(dados)

        if not isinstance(dados, dict):
            return 0

        if formato == "csv":
            return max(0, len(dados.get("linhas", [])) - 1)

        if formato == "pdf":
            tabelas = dados.get("tabelas", [])
            if tipo == "rebanho":
                total = 0
                for table in tabelas:
                    if not table or len(table) < 2:
                        continue
                    headers = {
                        "".join(ch for ch in str(value or "").lower() if ch.isalnum())
                        for value in table[0]
                    }
                    if {"brinco", "pesoentrada"}.issubset(headers):
                        total += len(table) - 1
                return total
            return sum(max(0, len(table) - 1) for table in tabelas if table)

        if formato in ("docx", "text"):
            return len(dados.get("linhas", []))

        return 0

    def execute(self, center):
        dados = center.read("dados_brutos")
        tipo = center.read("tipo", "unknown")
        formato = center.read("formato", "csv")

        if not dados:
            return

        normalizado = self._normalizar(dados, formato, tipo)
        avisos = []

        if isinstance(normalizado, tuple) and len(normalizado) == 2:
            canonical, avisos = normalizado
        else:
            canonical = normalizado

        if tipo == "rebanho":
            esperadas = self._linhas_esperadas(dados, formato, tipo)
            ignoradas = max(0, esperadas - len(canonical or []))
            if ignoradas:
                avisos.append(
                    f"{ignoradas} linha(s) do Rebanho não foram convertidas. "
                    "Confira brinco, peso de entrada, cabeçalhos e formato das datas."
                )

        if avisos:
            center.publish(
                "normalization.errors",
                avisos,
                confidence=1.0,
                source="normalizer",
            )

        if canonical:
            center.publish(
                "canonical_model",
                canonical,
                confidence=0.95,
                source="normalizer",
            )
        else:
            center.publish(
                "normalization.status",
                "empty",
                confidence=1.0,
                source="normalizer",
            )

    def _normalizar(self, dados_brutos, formato, tipo):
        from main import UniversalImporter

        if tipo == "unknown":
            return [], [
                "Não foi possível identificar o módulo com segurança. "
                "Selecione Financeiro, Rebanho, Pastagem ou Engorda manualmente "
                "e confira os cabeçalhos antes de importar."
            ]
        if tipo == "pastagem":
            return UniversalImporter.normalizar_pastagem(dados_brutos, formato)
        if tipo == "rebanho":
            return UniversalImporter.normalizar_rebanho(dados_brutos, formato)
        if tipo == "engorda":
            return UniversalImporter.normalizar_engorda(dados_brutos, formato)
        if tipo == "financeiro":
            return UniversalImporter.normalizar_financeiro(dados_brutos, formato)

        return [], [f"Módulo não suportado pelo normalizador: {tipo}."]
