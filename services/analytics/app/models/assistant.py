from typing import Literal
from uuid import UUID, uuid4

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
)

from app.models.knowledge import Role


AnswerStatus = Literal[
    "answered",
    "insufficient_context",
    "refused",
]


class AssistantRequest(BaseModel):
    model_config = ConfigDict(
        extra="forbid"
    )

    tenant_id: UUID
    user_id: UUID
    role: Role

    question: str = Field(
        min_length=3,
        max_length=2000,
    )

    correlation_id: UUID = Field(
        default_factory=uuid4
    )

    @field_validator("question", mode="before")
    @classmethod
    def normalize_question(cls, value):
        if isinstance(value, str):
            return value.strip()

        return value


class ModelAnswer(BaseModel):
    model_config = ConfigDict(
        extra="forbid"
    )

    answer: str = Field(
        min_length=1,
        max_length=6000,
    )

    status: AnswerStatus

    source_ids: list[UUID] = Field(
        default_factory=list,
        max_length=5,
    )

    requires_human_review: bool = False


class SourceCitation(BaseModel):
    document_id: UUID
    chunk_id: UUID
    title: str
    source_reference: str
    similarity_score: float


class TokenUsage(BaseModel):
    input_tokens: int = Field(
        default=0,
        ge=0,
    )

    output_tokens: int = Field(
        default=0,
        ge=0,
    )

    total_tokens: int = Field(
        default=0,
        ge=0,
    )

    estimated: bool = True


class AssistantResponse(BaseModel):
    correlation_id: UUID

    answer: str

    status: Literal[
        "answered",
        "insufficient_context",
        "refused",
        "fallback",
        "disabled",
    ]

    citations: list[SourceCitation] = Field(
        default_factory=list
    )

    provider: str
    model: str
    prompt_version: str

    latency_ms: int = Field(ge=0)

    token_usage: TokenUsage

    requires_human_review: bool = False

    fallback_used: bool = False

    simulation: bool = True

    disclaimer: str = (
        "FinCore provides simulated financial "
        "information and decision support only. "
        "No financial transaction has been executed."
    )