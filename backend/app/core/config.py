from functools import lru_cache
from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=("../.env", ".env"), extra="ignore", hide_input_in_errors=True
    )
    database_url: str = "sqlite:///./pillaros.db"
    migration_database_url: str | None = None
    jwt_secret: str = Field(min_length=32)
    jwt_access_token_expire_minutes: int = Field(default=30, ge=1, le=120)
    jwt_refresh_token_expire_days: int = Field(default=7, ge=1, le=30)
    frontend_url: str = "http://localhost:5173"
    app_env: str = "development"
    pillaros_initialize_empty_database: bool = False

    @model_validator(mode="after")
    def production(self):
        if self.app_env == "production" and (
            not self.frontend_url.startswith("https://") or not self.database_url.startswith("postgres")
        ):
            raise ValueError("Production requires HTTPS and PostgreSQL")
        if self.jwt_secret.startswith("REPLACE_"):
            raise ValueError("Set a random JWT_SECRET of at least 32 characters")
        return self


@lru_cache
def settings() -> Settings:
    return Settings()
