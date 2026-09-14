from pydantic import AliasChoices, Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = Field(
        default="HRB Platform Backend",
        validation_alias=AliasChoices("APP_NAME", "HRB_APP_NAME"),
    )
    app_version: str = Field(
        default="0.1.0",
        validation_alias=AliasChoices("APP_VERSION", "HRB_APP_VERSION"),
    )
    environment: str = Field(
        default="development",
        validation_alias=AliasChoices("ENVIRONMENT", "HRB_ENVIRONMENT"),
    )
    database_url: str = Field(
        default="postgresql://user:pass@localhost:5432/hrb_db",
        validation_alias=AliasChoices("DATABASE_URL", "HRB_DATABASE_URL"),
    )
    redis_url: str = Field(
        default="redis://localhost:6379/0",
        validation_alias=AliasChoices("REDIS_URL", "HRB_REDIS_URL"),
    )
    secret_key: str = Field(
        default="your-secret-key-here",
        validation_alias=AliasChoices("SECRET_KEY", "HRB_SECRET_KEY", "JWT_SECRET"),
    )
    algorithm: str = Field(default="HS256", validation_alias=AliasChoices("ALGORITHM", "HRB_ALGORITHM"))
    access_token_expire_minutes: int = Field(
        default=30,
        validation_alias=AliasChoices("ACCESS_TOKEN_EXPIRE_MINUTES", "HRB_ACCESS_TOKEN_EXPIRE_MINUTES"),
    )
    refresh_token_expire_days: int = Field(
        default=7,
        validation_alias=AliasChoices("REFRESH_TOKEN_EXPIRE_DAYS", "HRB_REFRESH_TOKEN_EXPIRE_DAYS"),
    )
    smtp_host: str = Field(default="smtp.gmail.com", validation_alias=AliasChoices("SMTP_HOST", "HRB_SMTP_HOST"))
    smtp_port: int = Field(default=587, validation_alias=AliasChoices("SMTP_PORT", "HRB_SMTP_PORT"))
    smtp_user: str = Field(default="your-email@gmail.com", validation_alias=AliasChoices("SMTP_USER", "HRB_SMTP_USER"))
    smtp_password: str = Field(
        default="your-app-password",
        validation_alias=AliasChoices("SMTP_PASSWORD", "SMTP_PASS", "HRB_SMTP_PASSWORD"),
    )
    smtp_timeout_seconds: int = Field(default=10, validation_alias=AliasChoices("SMTP_TIMEOUT_SECONDS", "HRB_SMTP_TIMEOUT_SECONDS"))
    otp_expire_seconds: int = Field(default=300, validation_alias=AliasChoices("OTP_EXPIRE_SECONDS", "HRB_OTP_EXPIRE_SECONDS"))
    otp_max_attempts: int = Field(default=5, validation_alias=AliasChoices("OTP_MAX_ATTEMPTS", "HRB_OTP_MAX_ATTEMPTS"))
    otp_request_limit: int = Field(default=5, validation_alias=AliasChoices("OTP_REQUEST_LIMIT", "HRB_OTP_REQUEST_LIMIT"))
    frontend_url: str = Field(
        default="http://localhost:3000",
        validation_alias=AliasChoices("FRONTEND_URL", "APP_URL", "HRB_FRONTEND_URL"),
    )
    admin_email: str = Field(default="admin@brqghaith.com", validation_alias=AliasChoices("ADMIN_EMAIL", "HRB_ADMIN_EMAIL"))
    admin_password: str = Field(default="admin123", validation_alias=AliasChoices("ADMIN_PASSWORD", "HRB_ADMIN_PASSWORD"))
    trust_domain: str = Field(default="barq-ghaith.sa", validation_alias=AliasChoices("TRUST_DOMAIN", "HRB_TRUST_DOMAIN"))


    @model_validator(mode="after")
    def validate_production_secrets(self):
        if self.environment.lower() not in {"production", "prod"}:
            return self

        weak_values = {
            "secret_key": "your-secret-key-here",
            "smtp_password": "your-app-password",
            "admin_password": "admin123",
        }
        weak = [name for name, placeholder in weak_values.items() if getattr(self, name) == placeholder]
        if weak:
            raise ValueError(f"Production settings use placeholder/weak values: {', '.join(weak)}")
        if len(self.secret_key) < 32:
            raise ValueError("Production SECRET_KEY must be at least 32 characters")
        return self

    model_config = SettingsConfigDict(
        env_file=("../.env.local", "../.env", ".env.local", ".env"),
        extra="ignore",
    )


settings = Settings()
