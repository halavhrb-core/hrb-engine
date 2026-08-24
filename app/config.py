from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_DEVELOPMENT_ENVIRONMENTS = {"development", "dev", "test", "testing"}
# Deliberate local-only sentinels; validation rejects both outside development.
_DEFAULT_SECRET_KEY = "change-this-secret-key-before-production"  # nosec B105
_DEFAULT_OWNER_PASSWORD = "ChangeMe123!"  # nosec B105
_DEFAULT_DATABASE_CREDENTIAL = "postgres:postgres@"


class Settings(BaseSettings):
    app_name: str = "HRB Smart Business House Backend"
    environment: str = "development"

    database_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/hrb"
    sync_database_url: str = "postgresql://postgres:postgres@localhost:5432/hrb"

    secret_key: str = _DEFAULT_SECRET_KEY
    access_token_expire_minutes: int = Field(default=30, gt=0)
    jwt_issuer: str = "hrb-backend"
    jwt_audience: str = "hrb-api"

    upload_max_bytes: int = Field(default=25 * 1024 * 1024, gt=0)
    upload_chunk_bytes: int = Field(default=1024 * 1024, gt=0)

    owner_tenant_name: str = "HRB Internal Tenant"
    owner_full_name: str = "HRB Owner"
    owner_email: str = "owner@hrb.local"
    owner_password: str = _DEFAULT_OWNER_PASSWORD

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
    )

    @property
    def development_features_enabled(self) -> bool:
        return self.environment.strip().lower() in _DEVELOPMENT_ENVIRONMENTS

    @model_validator(mode="after")
    def reject_unsafe_non_development_defaults(self):
        if self.environment.strip().lower() in _DEVELOPMENT_ENVIRONMENTS:
            return self

        unsafe_fields: list[str] = []

        if self.secret_key == _DEFAULT_SECRET_KEY or len(self.secret_key) < 32:
            unsafe_fields.append("SECRET_KEY")

        if (
            self.owner_password == _DEFAULT_OWNER_PASSWORD
            or len(self.owner_password) < 12
        ):
            unsafe_fields.append("OWNER_PASSWORD")

        if _DEFAULT_DATABASE_CREDENTIAL in self.database_url:
            unsafe_fields.append("DATABASE_URL")

        if _DEFAULT_DATABASE_CREDENTIAL in self.sync_database_url:
            unsafe_fields.append("SYNC_DATABASE_URL")

        if unsafe_fields:
            fields = ", ".join(unsafe_fields)
            raise ValueError(
                f"unsafe settings for {self.environment!r}: replace {fields}"
            )

        return self


settings = Settings()
