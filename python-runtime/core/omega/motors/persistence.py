import logging
from datetime import datetime
from supabase_client import supabase

logger = logging.getLogger(__name__)

class PersistenceMotor:
    observes = ["canonical_model", "tipo", "user_id", "beneficios"]

    def execute(self, center):
        canonical = center.read("canonical_model")
        tipo = center.read("tipo", "financeiro")
        user_id = center.read("user_id")

        if not canonical or not user_id:
            return
        if center.read("persistence.status") == "done":
            return

        # O tipo já foi identificado pelo fluxo normal do Motor π.
        # A autorização é aplicada imediatamente antes do primeiro INSERT.
        beneficios = center.read("beneficios")
        if beneficios is not None:
            beneficio_por_tipo = {
                "financeiro": "financeiro",
                "rebanho": "rebanho",
                "pastagem": "pastagem",
                "engorda": "engorda_base",
            }
            beneficio_requerido = beneficio_por_tipo.get(tipo)
            autorizado = (
                isinstance(beneficios, dict)
                and beneficio_requerido is not None
                and beneficios.get(beneficio_requerido) is True
            )

            if not autorizado:
                logger.warning(
                    "Importação bloqueada pelo Plan Gate: tipo=%s user_id=%s",
                    tipo,
                    user_id,
                )
                center.publish(
                    "inseridos",
                    0,
                    confidence=1.0,
                    source="persistence",
                )
                center.publish(
                    "erros",
                    len(canonical),
                    confidence=1.0,
                    source="persistence",
                )
                center.publish(
                    "persistence.status",
                    "blocked",
                    confidence=1.0,
                    source="persistence",
                )
                return

        # Persistir apenas em destinos que já correspondem às APIs operacionais vigentes.
        # Pastagem é uma entidade pai com piquetes relacionados; Engorda possui contrato
        # diferente de lotes_engorda. Esses dois domínios exigem adaptadores próprios.
        table_map = {
            "financeiro": "movimentacoes",
            "rebanho": "animais",
        }
        table = table_map.get(tipo)

        if table is None:
            logger.warning(
                "Importação bloqueada: adaptador oficial ainda não homologado para tipo=%s",
                tipo,
            )
            center.publish("inseridos", 0, confidence=1.0, source="persistence")
            center.publish("erros", len(canonical), confidence=1.0, source="persistence")
            center.publish(
                "persistence.status",
                "adapter_required",
                confidence=1.0,
                source="persistence",
            )
            center.publish(
                "persistence.block_reason",
                "O módulo exige um adaptador que respeite seu contrato e relacionamentos. Nenhum dado foi gravado.",
                confidence=1.0,
                source="persistence",
            )
            return

        inseridos = 0
        erros = 0
        BATCH_SIZE = 100

        # Insere em lotes para evitar timeout
        for i in range(0, len(canonical), BATCH_SIZE):
            batch = canonical[i:i + BATCH_SIZE]
            payload = []
            for registro in batch:
                payload.append({
                    "user_id": user_id,
                    **registro,
                    "criado_em": datetime.now().isoformat()
                })
            try:
                response = supabase.table(table).insert(payload).select("id").execute()
                returned = response.data or []
                if len(returned) != len(batch):
                    raise RuntimeError(
                        f"Persistência sem confirmação integral: esperado={len(batch)}, confirmado={len(returned)}"
                    )
                inseridos += len(returned)
            except Exception as e:
                logger.exception(f"Erro no lote {i}: {e}")
                # Fallback individual: só contabiliza quando o Supabase devolve o ID criado.
                for registro in batch:
                    try:
                        response = supabase.table(table).insert({
                            "user_id": user_id,
                            **registro,
                            "criado_em": datetime.now().isoformat()
                        }).select("id").execute()
                        returned = response.data or []
                        if len(returned) == 1 and returned[0].get("id"):
                            inseridos += 1
                        else:
                            erros += 1
                            logger.error("[Persistence] INSERT sem confirmação de ID retornado.")
                    except Exception as e2:
                        logger.exception(f"Falha individual: {e2}")
                        erros += 1

        center.publish("inseridos", inseridos, confidence=1.0, source="persistence")
        center.publish("erros", erros, confidence=1.0, source="persistence")
        if inseridos == len(canonical) and erros == 0:
            status = "done"
        elif inseridos > 0:
            status = "partial"
        else:
            status = "failed"
        center.publish("persistence.status", status, confidence=1.0, source="persistence")
