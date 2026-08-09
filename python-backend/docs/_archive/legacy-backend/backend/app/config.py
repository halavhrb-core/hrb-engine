from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "HRB Smart Business House Backend"
    environment: str = "development"

    database_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/hrb"
    sync_database_url: str = "postgresql://postgres:postgres@localhost:5432/hrb"

    secret_key: str = "change-this-secret-key-before-production"
    access_token_expire_minutes: int = 30

    owner_tenant_name: str = "HRB Internal Tenant"
    owner_full_name: str = "HRB Owner"
    owner_email: str = "owner@hrb.local"
    owner_password: str = "ChangeMe123!"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
    )


settings = Settings()
