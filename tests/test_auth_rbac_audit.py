"""
Tests for authentication, tenant isolation, RBAC, and audit logging.
Unit tests — no running database required.
"""

import base64
import json
import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest

from app.core.security import ALGORITHM, create_access_token, decode_access_token


# 1. No token → 401
class TestNoToken:
    def test_decode_returns_none_for_empty(self):
        assert decode_access_token("") is None

    def test_decode_returns_none_for_garbage(self):
        assert decode_access_token("not.a.token") is None


# 2. Expired token → 401
class TestExpiredToken:
    def test_non_positive_lifetime_is_rejected(self):
        with pytest.raises(ValueError):
            create_access_token(
                subject="user1",
                expires_delta=timedelta(seconds=-10),
            )


# 3. Non-owner cannot access owner path
class TestOwnerGuard:
    @pytest.mark.asyncio
    async def test_non_owner_rejected(self):
        from fastapi import HTTPException

        from app.guards import require_owner

        payload = {"sub": "user1", "is_owner": False, "tenant_id": str(uuid.uuid4())}
        with pytest.raises(HTTPException) as exc_info:
            await require_owner(payload=payload)
        assert exc_info.value.status_code == 403

    @pytest.mark.asyncio
    async def test_owner_passes(self):
        from app.guards import require_owner

        payload = {"sub": "owner1", "is_owner": True, "tenant_id": str(uuid.uuid4())}
        result = await require_owner(payload=payload)
        assert result["is_owner"] is True


# 4. Tenant cannot access another tenant's data
class TestTenantIsolation:
    @pytest.mark.asyncio
    async def test_different_tenant_rejected(self):
        from fastapi import HTTPException

        from app.guards import require_same_tenant

        tenant_a = uuid.uuid4()
        tenant_b = uuid.uuid4()
        payload = {"sub": "user1", "tenant_id": str(tenant_a), "is_owner": False}

        with pytest.raises(HTTPException) as exc_info:
            await require_same_tenant(tenant_id=tenant_b, payload=payload)
        assert exc_info.value.status_code == 403

    @pytest.mark.asyncio
    async def test_same_tenant_passes(self):
        from app.guards import require_same_tenant

        tenant_a = uuid.uuid4()
        payload = {"sub": "user1", "tenant_id": str(tenant_a), "is_owner": False}
        result = await require_same_tenant(tenant_id=tenant_a, payload=payload)
        assert result == tenant_a


# 5. Changing X-Tenant-ID alone doesn't allow impersonation
class TestTenantHeaderSpoofing:
    @pytest.mark.asyncio
    async def test_spoofed_header_rejected(self):
        from fastapi import HTTPException

        from app.guards import require_same_tenant

        real_tenant = uuid.uuid4()
        spoofed_tenant = uuid.uuid4()
        payload = {"sub": "user1", "tenant_id": str(real_tenant), "is_owner": False}

        with pytest.raises(HTTPException) as exc_info:
            await require_same_tenant(tenant_id=spoofed_tenant, payload=payload)
        assert exc_info.value.status_code == 403
        assert "denied" in exc_info.value.detail.lower()


# 6. Token must match tenant_id
class TestTokenTenantMatch:
    def test_token_contains_tenant_claim(self):
        tenant_id = str(uuid.uuid4())
        token = create_access_token(
            subject="user1",
            extra_claims={"tenant_id": tenant_id},
        )
        payload = decode_access_token(token)
        assert payload is not None
        assert payload["tenant_id"] == tenant_id

    @pytest.mark.asyncio
    async def test_missing_tenant_claim_rejected(self):
        from fastapi import HTTPException

        from app.guards import require_same_tenant

        payload = {"sub": "user1", "is_owner": False}  # no tenant_id
        with pytest.raises(HTTPException) as exc_info:
            await require_same_tenant(tenant_id=uuid.uuid4(), payload=payload)
        assert exc_info.value.status_code == 403


# 7. Approval creates audit_log
class TestAuditLogging:
    @pytest.mark.asyncio
    async def test_write_audit_log_creates_record(self):
        from app.services.audit import write_audit_log

        mock_db = AsyncMock()
        mock_db.add = MagicMock()

        await write_audit_log(
            db=mock_db,
            tenant_id=uuid.uuid4(),
            action="approval.created",
            entity_type="approval",
            entity_id=uuid.uuid4(),
            actor_user_id=uuid.uuid4(),
            metadata_json={"decision": "approved"},
        )
        mock_db.add.assert_called_once()
        mock_db.commit.assert_awaited_once()
        mock_db.refresh.assert_awaited_once()


# 8. JWT security: alg=none rejected, algorithm hardcoded
class TestJWTSecurity:
    def test_algorithm_is_hs256(self):
        assert ALGORITHM == "HS256"

    def test_alg_none_rejected(self):
        """Token with alg=none must not be accepted."""
        header = {"alg": "none", "typ": "JWT"}
        payload = {
            "sub": "attacker",
            "exp": (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat(),
        }
        h = base64.urlsafe_b64encode(json.dumps(header).encode()).rstrip(b"=").decode()
        p = base64.urlsafe_b64encode(json.dumps(payload).encode()).rstrip(b"=").decode()
        none_token = f"{h}.{p}."

        result = decode_access_token(none_token)
        assert result is None, "alg=none token must be rejected"

    def test_wrong_secret_rejected(self):
        """Token signed with different secret must be rejected."""
        import jwt as pyjwt

        token = pyjwt.encode(
            {"sub": "user1", "exp": datetime.now(timezone.utc) + timedelta(hours=1)},
            "wrong-secret-key",
            algorithm="HS256",
        )
        result = decode_access_token(token)
        assert result is None
