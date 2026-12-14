from collections import OrderedDict
from hashlib import sha256
from time import monotonic


class CacheRespostas:
    """Cache FIFO por fazenda com validade e tamanho máximos por processo."""

    def __init__(self, limite: int = 256, ttl_segundos: int = 3600):
        self._limite = limite
        self._ttl_segundos = ttl_segundos
        self._entradas: OrderedDict[tuple[bytes, bytes], tuple[float, dict]] = OrderedDict()

    def _remover_expiradas(self, agora: float) -> None:
        # A ordem de gravação também é a ordem de expiração.
        while self._entradas and next(iter(self._entradas.values()))[0] <= agora:
            self._entradas.popitem(last=False)

    def obter(self, fazenda_id: str, pergunta: str) -> dict | None:
        self._remover_expiradas(monotonic())
        chave = (sha256(fazenda_id.encode()).digest(), sha256(pergunta.encode()).digest())
        entrada = self._entradas.get(chave)
        return entrada[1] if entrada is not None else None

    def salvar(self, fazenda_id: str, pergunta: str, resposta: dict) -> None:
        agora = monotonic()
        self._remover_expiradas(agora)
        chave = (sha256(fazenda_id.encode()).digest(), sha256(pergunta.encode()).digest())
        self._entradas.pop(chave, None)
        texto = resposta.get("resposta")
        if not isinstance(texto, str) or len(texto) > 16384 or len(texto.encode()) > 16384:
            return
        self._entradas[chave] = (agora + self._ttl_segundos, resposta)
        if len(self._entradas) > self._limite:
            self._entradas.popitem(last=False)
