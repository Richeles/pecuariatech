class ValidatorMotor:
    observes = ["canonical_model"]

    def execute(self, center):
        canonical = center.read("canonical_model")
        if not canonical:
            if center.read("validation.score") != 0.0:
                center.publish("validation.score", 0.0, confidence=1.0, source="validator")
            return

        errors = []
        for idx, rec in enumerate(canonical):
            # Campos canônicos dos módulos Financeiro, Rebanho, Pastagem,
            # Piquetes e Engorda. Ausência não é substituída por zero.
            identificador = next(
                (
                    rec.get(field)
                    for field in ("descricao", "piquete", "nome", "brinco", "lote")
                    if rec.get(field) is not None and str(rec.get(field)).strip()
                ),
                None,
            )
            if not identificador:
                errors.append(f"Linha {idx+1}: identificador ausente")
                continue

            valor_principal = next(
                (
                    rec.get(field)
                    for field in (
                        "valor",
                        "area",
                        "area_ha",
                        "peso_entrada",
                        "peso_inicial",
                    )
                    if rec.get(field) is not None
                ),
                None,
            )
            if valor_principal is not None:
                try:
                    if float(valor_principal) <= 0:
                        errors.append(f"Linha {idx+1}: valor inválido ({valor_principal})")
                        continue
                except (TypeError, ValueError):
                    errors.append(f"Linha {idx+1}: valor principal não numérico")
                    continue

        score = 1.0 - len(errors) / max(len(canonical), 1)

        old_score = center.read("validation.score")
        if old_score != score:
            center.publish("validation.score", score, confidence=0.95, source="validator")

        old_errors = center.read("validation.errors")
        if old_errors != errors:
            center.publish("validation.errors", errors, confidence=1.0, source="validator")
