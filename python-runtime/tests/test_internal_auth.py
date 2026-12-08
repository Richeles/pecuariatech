import os
import unittest
from unittest.mock import patch

from fastapi import HTTPException

from core.omega.motors.internal_auth import require_motor_pi_internal_token


class MotorPiInternalAuthTests(unittest.TestCase):
    def test_missing_server_secret_fails_closed(self):
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaises(HTTPException) as raised:
                require_motor_pi_internal_token("any-token")

        self.assertEqual(raised.exception.status_code, 503)

    def test_missing_or_invalid_client_token_is_unauthorized(self):
        with patch.dict(os.environ, {"MOTOR_PI_INTERNAL_TOKEN": "expected-secret"}):
            for received in (None, "", "wrong-secret"):
                with self.subTest(received=received):
                    with self.assertRaises(HTTPException) as raised:
                        require_motor_pi_internal_token(received)

                    self.assertEqual(raised.exception.status_code, 401)

    def test_valid_internal_token_is_accepted(self):
        with patch.dict(os.environ, {"MOTOR_PI_INTERNAL_TOKEN": "expected-secret"}):
            self.assertIsNone(
                require_motor_pi_internal_token("expected-secret")
            )

    def test_previous_token_is_accepted_during_rotation(self):
        with patch.dict(os.environ, {"MOTOR_PI_INTERNAL_TOKEN": "current-secret",
                                     "MOTOR_PI_INTERNAL_TOKEN_PREVIOUS": "previous-secret"}):
            self.assertIsNone(
                require_motor_pi_internal_token("previous-secret")
            )

    def test_esr_compatibility_token_is_accepted_during_transition(self):
        with patch.dict(os.environ, {"ESR_INTERNAL_TOKEN": "legacy-esr-secret"}):
            self.assertIsNone(
                require_motor_pi_internal_token("legacy-esr-secret")
            )


if __name__ == "__main__":
    unittest.main()
