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
        if len(raw) > MAX_BYTES or b"<!DOCTYPE" in raw.upper() or b"<!ENTITY" in raw.upper():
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
