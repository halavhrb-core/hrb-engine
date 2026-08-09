from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.user import User
from app.schemas.auth import AuthenticatedSession, AuthenticatedUser, LoginRequest, OtpChallenge, OtpVerifyRequest, UserCreate
from app.services.auth_service import AuthService

router = APIRouter()


@router.post("/register", response_model=OtpChallenge, status_code=status.HTTP_201_CREATED)
def register(user_data: UserCreate, db: Session = Depends(get_db)) -> OtpChallenge:
    try:
        user = AuthService.register(db, user_data)
        try:
            return AuthService.request_login(db, str(user_data.email), user_data.password)
        except (RuntimeError, ValueError):
            db.delete(user)
            db.commit()
            raise
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc


@router.post("/login", response_model=OtpChallenge)
def login(login_data: LoginRequest, db: Session = Depends(get_db)) -> OtpChallenge:
    try:
        return AuthService.request_login(db, str(login_data.email), login_data.password)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc


@router.post("/verify-otp", response_model=AuthenticatedSession)
def verify_otp(data: OtpVerifyRequest, db: Session = Depends(get_db)) -> AuthenticatedSession:
    try:
        return AuthService.verify_login(db, data.challenge_id, str(data.email), data.code)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc


@router.get("/me", response_model=AuthenticatedUser)
def me(current_user: User = Depends(get_current_user)) -> AuthenticatedUser:
    return AuthenticatedUser(
        id=current_user.id,
        email=current_user.email,
        full_name=current_user.full_name,
        role=current_user.role,
    )
