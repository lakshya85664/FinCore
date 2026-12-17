from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


SERVICE_DIR = Path(__file__).resolve().parents[2]

ROOT_DIR = next(
    (
        parent
        for parent in SERVICE_DIR.parents
        if (parent / "docker-compose.yml").is_file()
    ),
    SERVICE_DIR,
)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=ROOT_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "FinCore"
    app_env: str = "development"
    analytics_port: int = 8100

    database_url: str
    redis_url: str
    internal_service_token: str = Field(min_length=16)

    running_in_docker: bool = False
    simulation_mode: bool = True
    default_currency: str = "INR"

    ai_enabled: bool = True
    ai_provider: str = "mock"
    ai_base_url: str = ""
    ai_api_key: str = ""
    ai_model: str = ""

    ai_embedding_provider: str = "mock"
    ai_embedding_model: str = ""

    ai_timeout_seconds: int = Field(default=20, ge=1, le=120)
    ai_max_tokens: int = Field(default=800, ge=1)
    ai_max_retries: int = Field(default=2, ge=0, le=5)
    ai_max_agent_steps: int = Field(default=5, ge=1, le=20)

    prompt_version: str = "v1"

    @property
    def resolved_database_url(self) -> str:
        if self.running_in_docker:
            return self.database_url

        return self.database_url.replace(
            "@postgres:5432",
            "@127.0.0.1:5433",
        )

    @property
    def resolved_redis_url(self) -> str:
        if self.running_in_docker:
            return self.redis_url

        return self.redis_url.replace(
            "redis:6379",
            "127.0.0.1:6380",
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()