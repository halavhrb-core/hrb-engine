from pydantic import BaseModel, EmailStr, Field

from app.models.user import UserRole


class UserCreate(BaseModel):
    email: EmailStr
    username: str = Field(min_length=3, max_length=100, pattern=r"^[A-Za-z0-9_.-]+$")
    password: str = Field(min_length=8, max_length=128)
    full_name: str | None = None


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class OtpChallenge(BaseModel):
    challenge_id: str
    expires_in: int
    destination_hint: str


class OtpVerifyRequest(BaseModel):
    challenge_id: str = Field(min_length=32, max_length=128)
    email: EmailStr
    code: str = Field(pattern=r"^\d{6}$")


class AuthenticatedUser(BaseModel):
    id: str
    email: EmailStr
    full_name: str | None
    role: UserRole


class AuthenticatedSession(Token):
    user: AuthenticatedUser
