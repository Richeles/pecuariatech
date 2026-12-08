import os
import secrets

from fastapi import HTTPException


def require_motor_pi_internal_token(received_token: str | None) -> None:
    """Fail closed unless the caller presents the dedicated Motor π token."""
    expected_token = os.getenv("MOTOR_PI_INTERNAL_TOKEN", "").strip()

    if not expected_token:
        raise HTTPException(
            status_code=503,
            detail="Motor π internal authentication is not configured.",
        )

    supplied = received_token.strip() if isinstance(received_token, str) else ""
    if not supplied or not secrets.compare_digest(supplied, expected_token):
        raise HTTPException(
            status_code=401,
            detail="Internal authentication required.",
        )
