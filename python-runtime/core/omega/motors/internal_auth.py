import os
import secrets

from fastapi import HTTPException


def require_motor_pi_internal_token(received_token: str | None) -> None:
    """Fail closed unless the caller presents a configured transition token."""
    expected_tokens = [
        value.strip()
        for key in (
            "MOTOR_PI_INTERNAL_TOKEN",
            "MOTOR_PI_INTERNAL_TOKEN_PREVIOUS",
            "ESR_INTERNAL_TOKEN",
        )
        if (value := os.getenv(key)) and value.strip()
    ]

    if not expected_tokens:
        raise HTTPException(
            status_code=503,
            detail="Motor π internal authentication is not configured.",
        )

    supplied = received_token.strip() if isinstance(received_token, str) else ""
    if not supplied or not any(
        secrets.compare_digest(supplied, expected)
        for expected in expected_tokens
    ):
        raise HTTPException(
            status_code=401,
            detail="Internal authentication required.",
        )
