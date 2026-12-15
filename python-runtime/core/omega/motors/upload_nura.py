"""Origin-bound authorizations issued by the existing PecuariaTech gateway."""
import base64
import hashlib
import hmac
import json
import os
import time

from starlette.middleware.cors import CORSMiddleware
from starlette.responses import JSONResponse

MAX_UPLOAD_BYTES = 50 * 1024 * 1024
UPLOAD_PATH = "/api/importar/arquivo"
ORIGENS = ["https://www.pecuariatech.com", "https://pecuariatech.com"]
TIPOS = {"financeiro", "engorda", "rebanho", "pastagem", "previa_nura_nutricao", "previa_nura_rebanho"}


def internal_tokens():
    return [
        raw.strip()
        for key in ("MOTOR_PI_INTERNAL_TOKEN", "MOTOR_PI_INTERNAL_TOKEN_PREVIOUS", "ESR_INTERNAL_TOKEN")
        if (raw := os.getenv(key)) and raw.strip()
    ]


def autorizacao_upload(token, origin, tokens):
    if not token or len(token) > 4096 or origin not in ORIGENS:
        return None
    try:
        payload, signature = token.split(".")
        message = f"nura-upload-v1.{payload}".encode("ascii")
        if not any(
            hmac.compare_digest(
                signature,
                base64.urlsafe_b64encode(hmac.digest(secret.encode(), message, hashlib.sha256)).decode().rstrip("="),
            )
            for secret in tokens
        ):
            return None
        claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        if (
            not isinstance(claims, dict)
            or claims.get("origin") != origin
            or claims.get("tipo") not in TIPOS
            or type(claims.get("exp")) is not int
            or not time.time() < claims["exp"] <= time.time() + 120
            or type(claims.get("tamanho")) is not int
            or not 0 < claims["tamanho"] <= MAX_UPLOAD_BYTES
            or not isinstance(claims.get("beneficios"), dict)
            or type(claims.get("nivel")) is not int
        ):
            return None
        return claims
    except (ValueError, TypeError, UnicodeError):
        return None


class UploadNuraMiddleware:
    def __init__(self, app):
        self.app = app
        self.upload = CORSMiddleware(
            self.authorize, allow_origins=ORIGENS, allow_methods=["POST"],
            allow_headers=["X-Pi-Upload-Grant"],
        )

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope.get("path") == UPLOAD_PATH:
            await self.upload(scope, receive, send)
        else:
            await self.app(scope, receive, send)

    async def authorize(self, scope, receive, send):
        headers = dict(scope["headers"])
        if b"x-pi-upload-grant" in headers:
            claims = autorizacao_upload(
                headers[b"x-pi-upload-grant"].decode("latin1"),
                headers.get(b"origin", b"").decode("latin1"),
                internal_tokens(),
            )
            if claims is None:
                await JSONResponse({"error": "Autorização de importação inválida ou expirada."}, 401)(scope, receive, send)
                return
            declared = headers.get(b"content-length", b"")
            if not declared.isdigit() or int(declared) > claims["tamanho"] + 65536:
                await JSONResponse({"error": "Tamanho do envio inválido."}, 413)(scope, receive, send)
                return
            scope.setdefault("state", {})["upload_nura"] = claims
        await self.app(scope, receive, send)
