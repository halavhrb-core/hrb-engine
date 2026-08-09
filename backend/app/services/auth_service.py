from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import create_access_token, get_password_hash, verify_password
from app.models.user import User, UserRole
from app.schemas.auth import AuthenticatedSession, AuthenticatedUser, OtpChallenge, UserCreate
from app.utils.email import send_login_otp
from app.utils.otp import create_otp_challenge, revoke_otp_challenge, verify_otp_challenge


class AuthService:
    @staticmethod
    def register(db: Session, user_data: UserCreate) -> User:
        email = str(user_data.email).strip().lower()
        if db.query(User).filter(User.email == email).first():
            raise ValueError("Email already registered")
        user = User(
            email=email,
            username=user_data.username,
            full_name=user_data.full_name,
            hashed_password=get_password_hash(user_data.password),
            role=UserRole.CLIENT,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        return user

    @staticmethod
    def request_login(db: Session, email: str, password: str) -> OtpChallenge:
        email = email.strip().lower()
        user = db.query(User).filter(User.email == email).first()
        if not user or not user.is_active or not verify_password(password, user.hashed_password):
            raise ValueError("Invalid credentials")
        challenge_id, code = create_otp_challenge(email)
        try:
            send_login_otp(email, code)
        except Exception:
            revoke_otp_challenge(challenge_id)
            raise RuntimeError("Unable to send verification code") from None
        local, _, domain = email.partition("@")
        hint = f"{local[:2]}***@{domain}"
        return OtpChallenge(
            challenge_id=challenge_id,
            expires_in=settings.otp_expire_seconds,
            destination_hint=hint,
        )

    @staticmethod
    def verify_login(db: Session, challenge_id: str, email: str, code: str) -> AuthenticatedSession:
        email = email.strip().lower()
        if not verify_otp_challenge(challenge_id, email, code):
            raise ValueError("Invalid or expired verification code")
        user = db.query(User).filter(User.email == email).first()
        if not user or not user.is_active:
            raise ValueError("Invalid account")
        if not user.is_verified:
            user.is_verified = True
            db.commit()
        access_token = create_access_token(data={"sub": user.id, "role": user.role.value})
        return AuthenticatedSession(
            access_token=access_token,
            user=AuthenticatedUser(
                id=user.id,
                email=user.email,
                full_name=user.full_name,
                role=user.role,
            ),
        )
