from __future__ import annotations

import unittest
from datetime import timedelta

from jose import jwt

from app import security
from app.config import settings


class AccessTokenSecurityTests(unittest.TestCase):
    def test_token_contains_required_registered_claims(self) -> None:
        token = security.create_access_token(
            subject="user-id",
            extra_claims={"tenant_id": "tenant-id"},
        )
        payload = security.decode_access_token(token)

        self.assertIsNotNone(payload)
        assert payload is not None
        self.assertEqual(payload["sub"], "user-id")
        self.assertEqual(payload["iss"], settings.jwt_issuer)
        self.assertEqual(payload["aud"], settings.jwt_audience)
        self.assertTrue(payload["iat"])
        self.assertTrue(payload["jti"])
        self.assertEqual(payload["token_type"], "access")

    def test_each_token_has_a_unique_identifier(self) -> None:
        first = security.decode_access_token(
            security.create_access_token(subject="user-id")
        )
        second = security.decode_access_token(
            security.create_access_token(subject="user-id")
        )

        assert first is not None and second is not None
        self.assertNotEqual(first["jti"], second["jti"])

    def test_registered_claims_cannot_be_overridden(self) -> None:
        with self.assertRaises(ValueError):
            security.create_access_token(
                subject="user-id",
                extra_claims={"aud": "attacker-service"},
            )

    def test_wrong_audience_is_rejected(self) -> None:
        valid = security.create_access_token(subject="user-id")
        payload = security.decode_access_token(valid)
        assert payload is not None
        payload["aud"] = "another-api"
        token = jwt.encode(payload, settings.secret_key, algorithm=security.ALGORITHM)

        self.assertIsNone(security.decode_access_token(token))

    def test_missing_unique_identifier_is_rejected(self) -> None:
        valid = security.create_access_token(subject="user-id")
        payload = security.decode_access_token(valid)
        assert payload is not None
        payload.pop("jti")
        token = jwt.encode(payload, settings.secret_key, algorithm=security.ALGORITHM)

        self.assertIsNone(security.decode_access_token(token))

    def test_token_type_cannot_be_overridden(self) -> None:
        with self.assertRaises(ValueError):
            security.create_access_token(
                subject="user-id",
                extra_claims={"token_type": "refresh"},
            )

    def test_missing_token_type_is_rejected(self) -> None:
        valid = security.create_access_token(subject="user-id")
        payload = security.decode_access_token(valid)
        assert payload is not None
        payload.pop("token_type")
        token = jwt.encode(payload, settings.secret_key, algorithm=security.ALGORITHM)

        self.assertIsNone(security.decode_access_token(token))

    def test_refresh_token_type_is_rejected_as_access_token(self) -> None:
        valid = security.create_access_token(subject="user-id")
        payload = security.decode_access_token(valid)
        assert payload is not None
        payload["token_type"] = "refresh"
        token = jwt.encode(payload, settings.secret_key, algorithm=security.ALGORITHM)

        self.assertIsNone(security.decode_access_token(token))

    def test_zero_lifetime_is_rejected(self) -> None:
        with self.assertRaises(ValueError):
            security.create_access_token(
                subject="user-id",
                expires_delta=timedelta(0),
            )

    def test_negative_lifetime_is_rejected(self) -> None:
        with self.assertRaises(ValueError):
            security.create_access_token(
                subject="user-id",
                expires_delta=timedelta(seconds=-1),
            )

    def test_explicit_positive_lifetime_is_accepted(self) -> None:
        token = security.create_access_token(
            subject="user-id",
            expires_delta=timedelta(minutes=5),
        )

        self.assertIsNotNone(security.decode_access_token(token))


if __name__ == "__main__":
    unittest.main()
