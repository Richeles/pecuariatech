from dataclasses import dataclass
from datetime import datetime
from typing import Optional

from contracts.dashboard_dto_schema import DashboardDTOSchema


@dataclass
class DashboardDTO:
    user_id: str
    roi: Optional[float]
    margem: Optional[float]
    ebitda: Optional[float]
    gmd: Optional[float]
    lotacao: Optional[float]
    score_pi: Optional[float]
    capital_score: Optional[float]
    governanca: Optional[float]
    esg: Optional[float]
    rastreabilidade: Optional[float]
    maturidade_digital: Optional[float]
    compliance: Optional[float]
    capital_intelectual: Optional[float]
    risco_estrutural: str
    quantidade: float = 0
    peso_medio: float = 0
    area_total_ha: float = 0

    def to_schema(self, execution_ms: int, cache_hit: bool = False) -> DashboardDTOSchema:
        return DashboardDTOSchema(
            user_id=self.user_id,
            timestamp=datetime.utcnow().isoformat(),
            modo_operacao="real",
            fonte_dados="supabase",
            sincronizado_em=datetime.utcnow().isoformat(),
            execution_ms=execution_ms,
            schema_version="1.0.0",
            api_version="v1",
            cache_hit=cache_hit,
            roi=self.roi,
            margem=self.margem,
            ebitda=self.ebitda,
            gmd=self.gmd,
            lotacao=self.lotacao,
            score_pi=self.score_pi,
            capital_score=self.capital_score,
            governanca=self.governanca,
            esg=self.esg,
            rastreabilidade=self.rastreabilidade,
            maturidade_digital=self.maturidade_digital,
            compliance=self.compliance,
            capital_intelectual=self.capital_intelectual,
            risco_estrutural=self.risco_estrutural,
            quantidade=self.quantidade,
            peso_medio=self.peso_medio,
            area_total_ha=self.area_total_ha,
        )
