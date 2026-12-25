"""ESR X: descoberta de fontes ambientais públicas, sem dados de titulares."""
import urllib.request
import urllib.parse
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

ENDPOINT = "https://terrabrasilis.dpi.inpe.br/geoserver/ows"
MAX_BYTES = 4 * 1024 * 1024
NS = {"wfs": "http://www.opengis.net/wfs/2.0"}
DOCUMENTED_LAYER = "deter-amz:deter_public"


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def discover_public_layers():
    """Consulta somente metadados públicos; não certifica disponibilidade de feições."""
    result = {
        "source": "INPE TerraBrasilis",
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "official_validation": False,
        "status": "source_unavailable",
        "documented_deter_layer_advertised": None,
        "prodes_candidates": [],
    }
    query = urllib.parse.urlencode({
        "service": "WFS", "version": "2.0.0", "request": "GetCapabilities"
    })
    try:
        opener = urllib.request.build_opener(NoRedirect())
        with opener.open(ENDPOINT + "?" + query, timeout=5) as response:
            raw = response.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES or b"\x00" in raw or b"<!DOCTYPE" in raw.upper() or b"<!ENTITY" in raw.upper():
            return result
        root = ET.fromstring(raw)
        if root.tag != "{http://www.opengis.net/wfs/2.0}WFS_Capabilities":
            return result
        names = {
            node.text.strip()
            for node in root.findall("./wfs:FeatureTypeList/wfs:FeatureType/wfs:Name", NS)
            if node.text
        }
        if not names:
            return result
        result.update(
            status="metadata_available",
            documented_deter_layer_advertised=DOCUMENTED_LAYER in names,
            prodes_candidates=sorted(n for n in names if n.startswith("prodes-"))[:100],
        )
    except (OSError, ValueError, ET.ParseError):
        pass
    return result


def query_deter_bbox(bounds, *, authorized_external_query=False):
    """Triagem por envelope WGS84; não equivale a interseção de imóvel."""
    import math
    result = {
        "source": "INPE TerraBrasilis / DETER Amazônia",
        "layer": DOCUMENTED_LAYER,
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "scope": "bbox_screening_only",
        "coverage_verified": False,
        "property_intersection_verified": False,
        "temporal_coverage_verified": False,
        "official_validation": False,
        "legal_compliance": None,
        "matches": None,
        "status": "not_authorized",
    }
    if authorized_external_query is not True:
        return result
    result["status"] = "invalid_bounds"
    if not isinstance(bounds, (tuple, list)) or len(bounds) != 4:
        return result
    if any(type(v) not in (int, float) or not -180 <= v <= 180 or not math.isfinite(v) for v in bounds):
        return result
    west, south, east, north = bounds
    if not (-180 <= west < east <= 180 and -90 <= south < north <= 90):
        return result
    if east - west > 0.25 or north - south > 0.25:
        return result
    result["status"] = "source_unavailable"
    metadata = discover_public_layers()
    if metadata["documented_deter_layer_advertised"] is not True:
        return result
    query = urllib.parse.urlencode({
        "service": "WFS", "version": "2.0.0", "request": "GetFeature",
        "typeNames": DOCUMENTED_LAYER, "resultType": "hits",
        "bbox": ",".join(str(v) for v in bounds) + ",urn:ogc:def:crs:OGC:1.3:CRS84",
        "srsName": "urn:ogc:def:crs:OGC:1.3:CRS84",
    })
    try:
        opener = urllib.request.build_opener(NoRedirect())
        with opener.open(ENDPOINT + "?" + query, timeout=5) as response:
            raw = response.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES or b"\x00" in raw or b"<!DOCTYPE" in raw.upper() or b"<!ENTITY" in raw.upper():
            return result
        root = ET.fromstring(raw)
        if root.tag != "{http://www.opengis.net/wfs/2.0}FeatureCollection":
            return result
        count = root.get("numberMatched", "")
        if not count.isascii() or not count.isdecimal() or len(count) > 12:
            return result
        result["matches"] = int(count)
        result["status"] = "matches_returned" if int(count) else "no_matches_returned"
    except (OSError, ValueError, ET.ParseError):
        pass
    return result
