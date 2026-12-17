import os
from functools import lru_cache
from pathlib import Path
from typing import Literal

from dotenv import dotenv_values
from pydantic import BaseModel, Field


SERVICE_DIR = Path(__file__).resolve().parents[2]

ROOT_DIR = next(
    (
        parent
        for parent in SERVICE_DIR.parents
        if (parent / "docker-compose.yml").is_file()
    ),
    SERVICE_DIR,
)


class AISettings(BaseModel):
    enabled: bool = True

    provider: Literal[
        "mock",
        "openai_compatible",
    ] = "mock"

    base_url: str = ""
    api_key: str = ""
    model: str = ""

    timeout_seconds: float = Field(
        default=20,
        gt=0,
        le=120,
    )

    max_tokens: int = Field(
        default=800,
        ge=100,
        le=4000,
    )

    max_retries: int = Field(
        default=2,
        ge=0,
        le=3,
    )

    max_concurrency: int = Field(
        default=4,
        ge=1,
        le=20,
    )

    prompt_version: Literal["v1"] = "v1"


@lru_cache
def get_ai_settings() -> AISettings:
    values = {
        **dotenv_values(ROOT_DIR / ".env"),
        **os.environ,
    }

    return AISettings(
        enabled=values.get(
            "AI_ENABLED", "true"
        ),
        provider=values.get(
            "AI_PROVIDER", "mock"
        ),
        base_url=values.get(
            "AI_BASE_URL", ""
        ) or "",
        api_key=values.get(
            "AI_API_KEY", ""
        ) or "",
        model=values.get(
            "AI_MODEL", ""
        ) or "",
        timeout_seconds=values.get(
            "AI_TIMEOUT_SECONDS", "20"
        ),
        max_tokens=values.get(
            "AI_MAX_TOKENS", "800"
        ),
        max_retries=values.get(
            "AI_MAX_RETRIES", "2"
        ),
        max_concurrency=values.get(
            "AI_MAX_CONCURRENCY", "4"
        ),
        prompt_version=values.get(
            "PROMPT_VERSION", "v1"
        ),
    )


def load_system_prompt(version: str) -> str:
    if version != "v1":
        raise ValueError(
            "Unsupported prompt version"
        )

    path = (
        SERVICE_DIR
        / "prompts"
        / f"financial_assistant_{version}.txt"
    )

    return path.read_text(
        encoding="utf-8"
    )