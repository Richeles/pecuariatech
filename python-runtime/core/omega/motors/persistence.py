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

    def _source_hash(self, center, user_id: str, tipo: str, conteudo) -> str:
        raw = bytes(conteudo or b"")
        scope = str(center.read("persistence.scope", "") or "").strip()
        if scope:
            raw += b"\x00" + scope.encode("utf-8")
        return hashlib.sha256(raw).hexdigest()

    @staticmethod
    def _stable_id(user_id: str, tipo: str, file_hash: str, index: int, entity: str = "") -> str:
        return str(uuid.uuid5(
            uuid.NAMESPACE_URL,
            f"pecuariatech:motor-pi:v1:{user_id}:{tipo}:{file_hash}:{entity}:{index}",
        ))

    @staticmethod
    def _publish_domain_result(
        center,
        confirmed: int,
        total: int,
        errors: list[str],
        unknown: bool = False,
        reused: int = 0,
    ):
        failed = max(0, total - confirmed)
        center.publish("inseridos", confirmed, confidence=1.0, source="persistence")
        center.publish("erros", failed, confidence=1.0, source="persistence")
        center.publish(
            "persistence.novos_confirmados",
            max(0, confirmed - reused),
            confidence=1.0,
            source="persistence",
        )
        center.publish("persistence.reutilizados", reused, confidence=1.0, source="persistence")
        center.publish("persistence.errors", errors, confidence=1.0, source="persistence")
        status = (
            "unknown" if unknown
            else "done" if confirmed == total and not errors
            else "partial" if confirmed > 0
            else "failed"
        )
        center.publish("persistence.status", status, confidence=1.0, source="persistence")

    def _persist_engorda(self, center, canonical: list[dict], user_id: str, conteudo) -> None:
        allowed_fields = {
            "lote", "peso_inicial", "peso_final", "gmd", "duracao_dias",
            "consumo_diario", "eficiencia_conversao", "custo_alimentar_dia",
            "tipo_racao", "suplemento", "silagem", "nutriente_principal",
            "observacoes_nutricao", "data_inicio", "data_fim",
        }
        file_hash = self._source_hash(center, user_id, "engorda", conteudo)
        confirmed_ids: set[str] = set()
        reused_ids: set[str] = set()
        seen_lotes: set[str] = set()
        errors: list[str] = []
        uncertain = False

        for index, row in enumerate(canonical, start=1):
            lote = str(row.get("lote") or "").strip()
            peso_inicial = row.get("peso_inicial")
            if not lote or not isinstance(peso_inicial, (int, float)) or peso_inicial <= 0:
                errors.append(f"Linha {index}: lote e peso inicial positivo são obrigatórios.")
                continue

            normalized_lote = lote.casefold()
            if normalized_lote in seen_lotes:
                errors.append(f"Linha {index}: lote {lote} repetido na própria aba.")
                continue
            seen_lotes.add(normalized_lote)

            try:
                natural_result = (
                    supabase.table("engorda")
                    .select("id,lote")
                    .eq("user_id", user_id)
                    .eq("lote", lote)
                    .execute()
                )
                natural_matches = natural_result.data or []
            except Exception as error:
                logger.exception("[Persistence][Engorda] Falha ao verificar lote existente %s: %s", lote, error)
                uncertain = True
                errors.append(f"Lote {lote}: não foi possível consultar cadastros anteriores.")
                break

            if len(natural_matches) > 1:
                errors.append(f"Lote {lote}: existem cadastros homônimos nesta conta; nenhum foi alterado.")
                continue
            if len(natural_matches) == 1:
                existing_id = str(natural_matches[0].get("id") or "")
                if existing_id:
                    confirmed_ids.add(existing_id)
                    reused_ids.add(existing_id)
                    continue

            payload = {
                "id": self._stable_id(user_id, "engorda", file_hash, index),
                "user_id": user_id,
                **{key: value for key, value in row.items() if key in allowed_fields},
            }

            try:
                prior_ids = self._confirm_ids("engorda", user_id, [payload["id"]])
            except Exception as error:
                logger.exception("[Persistence][Engorda] Falha ao consultar idempotência do lote %s: %s", lote, error)
                uncertain = True
                errors.append(f"Lote {lote}: não foi possível consultar a persistência anterior.")
                break

            if payload["id"] in prior_ids:
                confirmed_ids.add(payload["id"])
                reused_ids.add(payload["id"])
                continue

            try:
                supabase.table("engorda").upsert(
                    payload,
                    on_conflict="id",
                    ignore_duplicates=True,
                ).execute()
            except Exception as error:
                logger.exception("[Persistence][Engorda] Falha no lote %s: %s", lote, error)
                try:
                    confirmed = self._confirm_ids("engorda", user_id, [payload["id"]])
                except Exception:
                    uncertain = True
                    errors.append(f"Lote {lote}: confirmação inconclusiva; não reenvie automaticamente.")
                    break

                if payload["id"] in confirmed:
                    confirmed_ids.add(payload["id"])
                    continue

                error_text = str(error).lower()
                if "23505" in error_text or "duplicate key" in error_text or "unique" in error_text:
                    errors.append(f"Lote {lote}: já existe um cadastro com essa identificação.")
                    continue

                uncertain = True
                errors.append(f"Lote {lote}: persistência não confirmada.")
                break

            try:
                confirmed = self._confirm_ids("engorda", user_id, [payload["id"]])
            except Exception as error:
                logger.exception("[Persistence][Engorda] Falha ao confirmar %s: %s", lote, error)
                uncertain = True
                errors.append(f"Lote {lote}: confirmação inconclusiva.")
                break

            if payload["id"] in confirmed:
                confirmed_ids.add(payload["id"])
            else:
                uncertain = True
                errors.append(f"Lote {lote}: o Supabase não confirmou o cadastro.")
                break

        self._publish_domain_result(
            center,
            len(confirmed_ids),
            len(canonical),
            errors,
            unknown=uncertain,
            reused=len(reused_ids),
        )

    def _persist_pastagem(self, center, canonical: list[dict], user_id: str, conteudo) -> None:
        file_hash = self._source_hash(center, user_id, "pastagem", conteudo)
        confirmed = 0
        reused = 0
        errors: list[str] = []
        uncertain = False
        pasture_ids_by_name: dict[str, str] = {}

        # Primeiro cria/resolve os registros-pai. Só depois grava piquetes-filhos.
        parent_rows = [
            (index, row) for index, row in enumerate(canonical, start=1)
            if row.get("tipo_registro") == "pastagem"
        ]
        paddock_rows = [
            (index, row) for index, row in enumerate(canonical, start=1)
            if row.get("tipo_registro") == "piquete"
        ]

        for index, row in parent_rows:
            name = str(row.get("nome") or "").strip()
            area = row.get("area")
            if not name or not isinstance(area, (int, float)) or area <= 0:
                errors.append(f"Pastagem na linha {index}: nome e área positiva são obrigatórios.")
                continue

            payload = {
                "id": self._stable_id(user_id, "pastagem", file_hash, index, "pastagem"),
                "user_id": user_id,
                "nome": name[:160],
                "area": float(area),
                "tipo_forragem": row.get("tipo_forragem"),
                "data_plantio": row.get("data_plantio"),
                "observacoes": row.get("observacoes"),
                "nutriente_indicado": row.get("nutriente_indicado"),
                "tipo_manejo": row.get("tipo_manejo"),
                "irrigacao": row.get("irrigacao"),
                "qualidade_solo": row.get("qualidade_solo"),
                "observacoes_nutricao": row.get("observacoes_nutricao"),
                "produtividade_estimada": row.get("produtividade_estimada"),
                "especie_animal": row.get("especie_animal"),
                "capacidade_suporte": row.get("capacidade_suporte"),
            }

            # Reutiliza uma pastagem de mesmo nome apenas quando há um único
            # resultado dentro da conta; nunca escolhe entre homônimos.
            try:
                named_result = (
                    supabase.table("pastagem")
                    .select("id,nome")
                    .eq("user_id", user_id)
                    .eq("nome", name)
                    .execute()
                )
                named_rows = named_result.data or []
            except Exception as error:
                logger.exception("[Persistence][Pastagem] Falha ao resolver pastagem %s: %s", name, error)
                uncertain = True
                errors.append(f"Pastagem {name}: não foi possível verificar cadastros existentes.")
                break

            if len(named_rows) > 1:
                errors.append(f"Pastagem {name}: há mais de um cadastro com esse nome; vínculo não foi inferido.")
                continue

            if len(named_rows) == 1:
                parent_id = str(named_rows[0].get("id") or "")
                if parent_id:
                    confirmed += 1
                    reused += 1
                    pasture_ids_by_name[name.casefold()] = parent_id
                    continue

            try:
                supabase.table("pastagem").upsert(
                    payload,
                    on_conflict="id",
                    ignore_duplicates=True,
                ).execute()
                ids = self._confirm_ids("pastagem", user_id, [payload["id"]])
            except Exception as error:
                logger.exception("[Persistence][Pastagem] Falha na pastagem %s: %s", name, error)
                try:
                    ids = self._confirm_ids("pastagem", user_id, [payload["id"]])
                except Exception:
                    uncertain = True
                    errors.append(f"Pastagem {name}: confirmação inconclusiva.")
                    break

            if payload["id"] in ids:
                confirmed += 1
                pasture_ids_by_name[name.casefold()] = payload["id"]
            else:
                uncertain = True
                errors.append(f"Pastagem {name}: o Supabase não confirmou o cadastro.")
                break

        if not uncertain:
            for index, row in paddock_rows:
                paddock_name = str(row.get("nome") or "").strip()
                parent_id = str(row.get("pastagem_id") or "").strip()
                parent_name = str(row.get("pastagem_nome") or "").strip()
                if not parent_id and parent_name:
                    parent_id = pasture_ids_by_name.get(parent_name.casefold(), "")

                # Resolve somente dentro da conta autenticada. Nunca cria piquete órfão.
                if not parent_id and parent_name:
                    try:
                        parent_result = (
                            supabase.table("pastagem")
                            .select("id,nome")
                            .eq("user_id", user_id)
                            .eq("nome", parent_name)
                            .execute()
                        )
                        parent_matches = parent_result.data or []
                    except Exception as error:
                        logger.exception("[Persistence][Piquete] Falha ao resolver pastagem: %s", error)
                        uncertain = True
                        errors.append(f"Piquete {paddock_name}: não foi possível consultar a pastagem vinculada.")
                        break

                    if len(parent_matches) == 1:
                        parent_id = str(parent_matches[0].get("id") or "")

                if not parent_id:
                    errors.append(
                        f"Piquete {paddock_name or index}: informe uma pastagem existente ou inclua a aba de pastagens com o mesmo nome."
                    )
                    continue

                try:
                    parent_result = (
                        supabase.table("pastagem")
                        .select("id")
                        .eq("id", parent_id)
                        .eq("user_id", user_id)
                        .execute()
                    )
                    if len(parent_result.data or []) != 1:
                        errors.append(f"Piquete {paddock_name}: a pastagem vinculada não pertence à conta autenticada.")
                        continue
                except Exception as error:
                    logger.exception("[Persistence][Piquete] Falha ao validar vínculo: %s", error)
                    uncertain = True
                    errors.append(f"Piquete {paddock_name}: validação de vínculo inconclusiva.")
                    break

                numero = row.get("numero")
                area = row.get("area_ha")
                if (
                    not paddock_name
                    or not isinstance(numero, int)
                    or numero <= 0
                    or not isinstance(area, (int, float))
                    or area <= 0
                ):
                    errors.append(f"Piquete na linha {index}: nome, número e área positiva são obrigatórios.")
                    continue

                payload = {
                    "user_id": user_id,
                    "pastagem_id": parent_id,
                    "numero": numero,
                    "nome": paddock_name[:120],
                    "area_ha": float(area),
                    "tipo_pasto": row.get("tipo_pasto"),
                    "capacidade_ua": row.get("capacidade_ua"),
                    "status": row.get("status") or "disponivel",
                }

                try:
                    existing = (
                        supabase.table("piquetes")
                        .select("id,nome")
                        .eq("user_id", user_id)
                        .eq("pastagem_id", parent_id)
                        .eq("numero", numero)
                        .execute()
                    )
                    existing_rows = existing.data or []
                except Exception as error:
                    logger.exception("[Persistence][Piquete] Falha ao verificar número: %s", error)
                    uncertain = True
                    errors.append(f"Piquete {paddock_name}: não foi possível verificar duplicidade.")
                    break

                if existing_rows:
                    if str(existing_rows[0].get("nome") or "").strip().casefold() == paddock_name.casefold():
                        # Registro já existe; não sobrescreve dados operacionais existentes.
                        confirmed += 1
                        reused += 1
                        continue
                    errors.append(f"Piquete {paddock_name}: o número {numero} já está ocupado nesta pastagem.")
                    continue

                insert_error = None
                try:
                    # PostgREST 0.13 (supabase==2.0.3) não oferece
                    # .select() após .insert(). Executar o INSERT e confirmar
                    # em uma consulta separada pelo vínculo natural.
                    supabase.table("piquetes").insert(payload).execute()
                except Exception as error:
                    insert_error = error
                    logger.exception(
                        "[Persistence][Piquete] Falha ao gravar %s: %s",
                        paddock_name,
                        error,
                    )

                # Sempre confirmar o estado final, inclusive em timeout após commit.
                try:
                    verified = (
                        supabase.table("piquetes")
                        .select("id,nome")
                        .eq("user_id", user_id)
                        .eq("pastagem_id", parent_id)
                        .eq("numero", numero)
                        .execute()
                    )
                    verified_rows = verified.data or []
                except Exception:
                    uncertain = True
                    errors.append(f"Piquete {paddock_name}: confirmação inconclusiva.")
                    break

                if len(verified_rows) == 1:
                    verified_name = str(verified_rows[0].get("nome") or "").strip()
                    if verified_name.casefold() == paddock_name.casefold():
                        confirmed += 1
                        if insert_error is not None:
                            reused += 1
                        continue

                    errors.append(
                        f"Piquete {paddock_name}: o número {numero} foi ocupado por outro cadastro."
                    )
                    continue

                if len(verified_rows) > 1:
                    uncertain = True
                    errors.append(
                        f"Piquete {paddock_name}: consulta retornou mais de um cadastro para o mesmo número."
                    )
                    break

                if insert_error is not None:
                    error_text = str(insert_error).lower()
                    if "23505" in error_text or "duplicate key" in error_text:
                        errors.append(
                            f"Piquete {paddock_name}: o número {numero} já foi ocupado por outro cadastro."
                        )
                        continue

                    uncertain = True
                    errors.append(f"Piquete {paddock_name}: não foi possível confirmar o registro.")
                    break

                uncertain = True
                errors.append(
                    f"Piquete {paddock_name}: o Supabase não confirmou o cadastro após o INSERT."
                )
                break

        self._publish_domain_result(
            center,
            confirmed,
            len(canonical),
            errors,
            unknown=uncertain,
            reused=reused,
        )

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

        if tipo == "engorda":
            self._persist_engorda(center, canonical, user_id, conteudo)
            return

        if tipo == "pastagem":
            self._persist_pastagem(center, canonical, user_id, conteudo)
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
            hash_input += b"\x00" + persistence_scope.encode("utf-8")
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
