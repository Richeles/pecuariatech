"""Explicit property-map template, separate from legacy flat pasture imports."""
import math

MAPA_COLUNAS = ("propriedade", "areapropriedadeha", "pastagem", "areapastagemha", "tipopastagem")


def normalizar_mapa(rows, normalizar_chave, numero):
    normalized = [{normalizar_chave(key): value for key, value in row.items() if key is not None} for row in rows]
    if not normalized or not all(col in normalized[0] for col in MAPA_COLUNAS):
        return None
    if len(normalized) > 2000:
        raise ValueError("O mapa deve conter no máximo 2.000 linhas.")

    def texto(row, key):
        value = row.get(key)
        if value is None or (isinstance(value, float) and math.isnan(value)):
            return None
        return str(value).strip() or None

    result = []
    for line, row in enumerate(normalized, start=2):
        nome = texto(row, "propriedade")
        pastagem = texto(row, "pastagem")
        tipo = texto(row, "tipopastagem")
        area = numero(row.get("areapropriedadeha"))
        area_pasto = numero(row.get("areapastagemha"))
        if not nome or not pastagem or not tipo or not area or area <= 0 or not area_pasto or area_pasto <= 0:
            raise ValueError(f"Linha {line}: preencha propriedade, pastagem, tipo e áreas em hectares.")
        piquete = texto(row, "piquete")
        numero_piquete = numero(row.get("numeropiquete"))
        area_piquete = numero(row.get("areapiqueteha"))
        if piquete or numero_piquete is not None or area_piquete is not None:
            if not piquete or not numero_piquete or numero_piquete <= 0 or not float(numero_piquete).is_integer() or not area_piquete or area_piquete <= 0:
                raise ValueError(f"Linha {line}: preencha nome, número inteiro e área do piquete.")
        result.append({
            "propriedade": nome, "area_propriedade_ha": float(area), "pastagem": pastagem,
            "area_pastagem_ha": float(area_pasto), "tipo_pastagem": tipo, "piquete": piquete,
            "numero_piquete": int(numero_piquete) if numero_piquete is not None else None,
            "area_piquete_ha": float(area_piquete) if area_piquete is not None else None,
            "lote": texto(row, "lote"),
        })
    return result
