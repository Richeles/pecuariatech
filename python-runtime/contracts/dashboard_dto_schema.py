from dataclasses import dataclass
from typing import Optional


@dataclass
class DashboardDTOSchema:
    user_id: str
    timestamp: str
    modo_operacao: str
    fonte_dados: str
    sincronizado_em: Optional[str]
    execution_ms: int
    schema_version: str
    api_version: str
    cache_hit: bool

    # Motor π: métricas sem uma fonte válida permanecem null.
    roi: Optional[float]
    margem: Optional[float]
    ebitda: Optional[float]
    gmd: Optional[float]
    lotacao: Optional[float]

    # Score π e ICBC 360
    score_pi: Optional[float]
    capital_score: Optional[float]
    governanca: Optional[float]
    esg: Optional[float]
    rastreabilidade: Optional[float]
    maturidade_digital: Optional[float]
    compliance: Optional[float]
    capital_intelectual: Optional[float]
    risco_estrutural: str

    # Indicadores operacionais
    quantidade: float = 0
    peso_medio: float = 0
    area_total_ha: float = 0

    def to_dict(self) -> dict:
        return {key: value for key, value in self.__dict__.items()}
