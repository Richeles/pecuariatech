import hashlib
import logging
import uuid
from datetime import datetime, timezone

from supabase_client import supabase

logger = logging.getLogger(__name__)


class PersistenceMotor:
    observes = ["canonical_model", "tipo", "user_id", "beneficios"]

    def _confirm_ids(self, table: str, user_id: str, ids: list[str]) -> set[str]:
        confirmed: set[str] = set()
        if not ids:
            return confirmed

        # Evita o limite padrão de linhas do PostgREST ao confirmar arquivos grandes.
        for offset in range(0, len(ids), 100):
            batch_ids = ids[offset:offset + 100]
            result = (
                supabase.table(table)
                .select("id")
                .eq("user_id", user_id)
                .in_("id", batch_ids)
                .execute()
            )
            confirmed.update(
                str(row["id"])
                for row in (result.data or [])
                if row.get("id")
            )

        return confirmed

    def execute(self, center):
        canonical = center.read("canonical_model")
        tipo = center.read("tipo", "financeiro")
        user_id = center.read("user_id")
        conteudo = center.read("conteudo")

        if not canonical or not user_id:
            return
        if center.read("persistence.status") in {"done", "partial", "unknown"}:
            return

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
                center.publish("inseridos", 0, confidence=1.0, source="persistence")
                center.publish("erros", len(canonical), confidence=1.0, source="persistence")
                center.publish("persistence.status", "blocked", confidence=1.0, source="persistence")
                return

        # Só gravamos em destinos que já correspondem às APIs operacionais.
        # Pastagem e Engorda precisam de adaptadores que respeitem seus vínculos.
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

        if not isinstance(conteudo, (bytes, bytearray)) or not conteudo:
            center.publish("inseridos", 0, confidence=1.0, source="persistence")
            center.publish("erros", len(canonical), confidence=1.0, source="persistence")
            center.publish("persistence.status", "failed", confidence=1.0, source="persistence")
            center.publish(
                "persistence.block_reason",
                "Não foi possível gerar uma chave idempotente para o arquivo recebido.",
                confidence=1.0,
                source="persistence",
            )
            return

        # A chave usa usuário + módulo + hash do arquivo + posição da linha.
        # Assim, repetir o mesmo arquivo não cria novos IDs nem duplica registros.
        hash_input = bytes(conteudo)
        persistence_scope = str(center.read("persistence.scope", "") or "").strip()
        if persistence_scope:
            hash_input += b"\\x00" + persistence_scope.encode("utf-8")
        file_hash = hashlib.sha256(hash_input).hexdigest()
        payloads = []
        for index, registro in enumerate(canonical, start=1):
            stable_id = str(uuid.uuid5(
                uuid.NAMESPACE_URL,
                f"pecuariatech:motor-pi:v1:{user_id}:{tipo}:{file_hash}:{index}",
            ))
            payloads.append({
                "id": stable_id,
                "user_id": user_id,
                **registro,
                "criado_em": datetime.now(timezone.utc).isoformat(),
            })

        expected_ids = [item["id"] for item in payloads]
        try:
            existing_ids = self._confirm_ids(table, user_id, expected_ids)
        except Exception as error:
            logger.exception("[Persistence] Não foi possível consultar chaves idempotentes: %s", error)
            center.publish("inseridos", 0, confidence=1.0, source="persistence")
            center.publish("erros", len(canonical), confidence=1.0, source="persistence")
            center.publish("persistence.status", "unknown", confidence=1.0, source="persistence")
            center.publish("persistence.uncertain_count", len(canonical), confidence=1.0, source="persistence")
            center.publish(
                "persistence.block_reason",
                "Não foi possível consultar o estado anterior do lote. Não reenvie automaticamente.",
                confidence=1.0,
                source="persistence",
            )
            return

        confirmed_ids = set(existing_ids)
        erro_registros = []
        uncertain = False

        if tipo == "financeiro":
            pending = [item for item in payloads if item["id"] not in existing_ids]
            batch_size = 100

            for offset in range(0, len(pending), batch_size):
                batch = pending[offset:offset + batch_size]
                batch_ids = [item["id"] for item in batch]
                try:
                    (
                        supabase.table(table)
                        .upsert(batch, on_conflict="id", ignore_duplicates=True)
                        .execute()
                    )
                except Exception as error:
                    logger.exception("[Persistence] Erro no envio do lote %s: %s", offset, error)
                    # Nunca repetir cegamente: um timeout pode ocorrer após o commit.
                    try:
                        batch_confirmed = self._confirm_ids(table, user_id, batch_ids)
                        confirmed_ids.update(batch_confirmed)
                    except Exception:
                        logger.exception("[Persistence] Falha ao confirmar lote após erro.")
                        uncertain = True
                        break

                    missing = set(batch_ids) - batch_confirmed
                    if missing:
                        uncertain = True
                        center.publish(
                            "persistence.block_reason",
                            "O Supabase não confirmou todas as linhas enviadas. O lote pode ter sido parcialmente gravado; não reenvie automaticamente.",
                            confidence=1.0,
                            source="persistence",
                        )
                        break
                    continue

                try:
                    batch_confirmed = self._confirm_ids(table, user_id, batch_ids)
                    confirmed_ids.update(batch_confirmed)
                except Exception as error:
                    logger.exception("[Persistence] Falha ao confirmar lote: %s", error)
                    uncertain = True
                    break

                if set(batch_ids) - batch_confirmed:
                    uncertain = True
                    center.publish(
                        "persistence.block_reason",
                        "O Supabase não confirmou todas as linhas enviadas. Não reenvie automaticamente.",
                        confidence=1.0,
                        source="persistence",
                    )
                    break

        else:
            # Animais são enviados individualmente para isolar conflito de brinco:
            # um brinco já cadastrado não deve cancelar os demais registros válidos.
            seen_brinco = set()
            unique_payloads = []

            # Deduplicar o arquivo inteiro, inclusive quando a primeira ocorrência
            # já foi persistida numa tentativa anterior do mesmo arquivo.
            for item in payloads:
                brinco = str(item.get("brinco") or "").strip().casefold()
                if not brinco:
                    erro_registros.append("Animal sem brinco foi rejeitado.")
                    continue
                if brinco in seen_brinco:
                    erro_registros.append(f"Brinco repetido no arquivo: {item.get('brinco')}.")
                    continue
                seen_brinco.add(brinco)
                unique_payloads.append(item)

            pending = [item for item in unique_payloads if item["id"] not in existing_ids]

            for item in pending:
                brinco = str(item.get("brinco") or "").strip().casefold()

                try:
                    (
                        supabase.table(table)
                        .upsert(item, on_conflict="id", ignore_duplicates=True)
                        .execute()
                    )
                except Exception as error:
                    logger.exception("[Persistence] Erro ao gravar animal %s: %s", item.get("brinco"), error)
                    try:
                        row_confirmed = self._confirm_ids(table, user_id, [item["id"]])
                    except Exception:
                        logger.exception("[Persistence] Falha ao verificar animal após erro.")
                        uncertain = True
                        break

                    if item["id"] in row_confirmed:
                        confirmed_ids.add(item["id"])
                        continue

                    error_text = str(error).lower()
                    if "23505" in error_text or "duplicate key" in error_text or "animais_brinco_key" in error_text:
                        erro_registros.append(
                            f"Brinco {item.get('brinco')} já cadastrado ou em conflito. Nenhum dado de outro produtor foi exposto."
                        )
                        continue

                    uncertain = True
                    erro_registros.append(
                        f"Confirmação pendente para o brinco {item.get('brinco')}. Não reenvie automaticamente."
                    )
                    break

                try:
                    row_confirmed = self._confirm_ids(table, user_id, [item["id"]])
                    if item["id"] in row_confirmed:
                        confirmed_ids.add(item["id"])
                    else:
                        uncertain = True
                        erro_registros.append(
                            f"O Supabase não confirmou o cadastro do brinco {item.get('brinco')}."
                        )
                        break
                except Exception as error:
                    logger.exception("[Persistence] Falha ao confirmar animal: %s", error)
                    uncertain = True
                    break

        confirmed_count = len(confirmed_ids)
        new_confirmed_count = len(confirmed_ids - existing_ids)
        failed_count = max(0, len(canonical) - confirmed_count)
        all_confirmed = confirmed_count == len(canonical)

        center.publish("inseridos", confirmed_count, confidence=1.0, source="persistence")
        center.publish("erros", failed_count, confidence=1.0, source="persistence")
        center.publish("persistence.reutilizados", len(existing_ids), confidence=1.0, source="persistence")
        center.publish("persistence.novos_confirmados", new_confirmed_count, confidence=1.0, source="persistence")
        center.publish("persistence.errors", erro_registros, confidence=1.0, source="persistence")

        if uncertain:
            status = "unknown"
        elif all_confirmed and not erro_registros:
            status = "done"
        elif confirmed_count > 0:
            status = "partial"
        else:
            status = "failed"

        center.publish("persistence.status", status, confidence=1.0, source="persistence")

        if uncertain:
            center.publish(
                "persistence.uncertain_count",
                failed_count,
                confidence=1.0,
                source="persistence",
            )
