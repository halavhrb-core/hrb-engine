import hashlib
import hmac
import json
import secrets

from redis import Redis

from app.core.config import settings

redis_client = Redis.from_url(settings.redis_url, decode_responses=True)


def _normalized_email(email: str) -> str:
    return email.strip().lower()


def _digest(challenge_id: str, email: str, code: str) -> str:
    message = f"{challenge_id}:{_normalized_email(email)}:{code}".encode()
    return hmac.new(settings.secret_key.encode(), message, hashlib.sha256).hexdigest()


def create_otp_challenge(email: str) -> tuple[str, str]:
    normalized_email = _normalized_email(email)
    rate_key = f"otp:rate:{normalized_email}"
    requests = redis_client.incr(rate_key)
    if requests == 1:
        redis_client.expire(rate_key, settings.otp_expire_seconds)
    if requests > settings.otp_request_limit:
        raise ValueError("Too many OTP requests. Try again later.")

    challenge_id = secrets.token_urlsafe(32)
    code = f"{secrets.randbelow(1_000_000):06d}"
    payload = {"email": normalized_email, "digest": _digest(challenge_id, normalized_email, code), "attempts": 0}
    redis_client.setex(f"otp:challenge:{challenge_id}", settings.otp_expire_seconds, json.dumps(payload))
    return challenge_id, code


def revoke_otp_challenge(challenge_id: str) -> None:
    redis_client.delete(f"otp:challenge:{challenge_id}")


def verify_otp_challenge(challenge_id: str, email: str, code: str) -> bool:
    key = f"otp:challenge:{challenge_id}"
    stored = redis_client.get(key)
    if not stored:
        return False

    payload = json.loads(stored)
    normalized_email = _normalized_email(email)
    attempts = int(payload.get("attempts", 0)) + 1
    if attempts > settings.otp_max_attempts or payload.get("email") != normalized_email:
        redis_client.delete(key)
        return False

    valid = hmac.compare_digest(payload.get("digest", ""), _digest(challenge_id, normalized_email, code))
    if valid:
        redis_client.delete(key)
        return True

    ttl = redis_client.ttl(key)
    if ttl > 0:
        payload["attempts"] = attempts
        redis_client.setex(key, ttl, json.dumps(payload))
    return False
