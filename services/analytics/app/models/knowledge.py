from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator


Role = Literal[
    "customer",
    "support_agent",
    "operations_analyst",
    "finance_admin",
    "platform_admin",
]


class KnowledgeDocumentRequest(BaseModel):
    tenant_id: UUID

    title: str = Field(
        min_length=3,
        max_length=200,
    )

    source_reference: str = Field(
        min_length=3,
        max_length=500,
    )

    content: str = Field(
        min_length=10,
        max_length=100000,
    )

    allowed_roles: list[Role] = Field(
        min_length=1,
        max_length=5,
    )

    retention_until: datetime | None = None

    @field_validator(
        "title",
        "source_reference",
        "content",
        mode="before",
    )
    @classmethod
    def normalize_text(cls, value):
        if isinstance(value, str):
            return value.strip()

        return value

    @field_validator("retention_until")
    @classmethod
    def validate_retention(cls, value):
        if value is not None and value.utcoffset() is None:
            raise ValueError(
                "Retention timestamp must include timezone"
            )

        return value


class KnowledgeIngestionResponse(BaseModel):
    document_id: UUID
    status: Literal[
        "created",
        "updated",
        "duplicate",
    ]

    chunk_count: int
    content_hash: str
    embedding_version: str


class KnowledgeSearchRequest(BaseModel):
    tenant_id: UUID
    role: Role

    query: str = Field(
        min_length=2,
        max_length=2000,
    )

    top_k: int = Field(
        default=5,
        ge=1,
        le=20,
    )

    minimum_score: float = Field(
        default=0.05,
        ge=0,
        le=1,
    )

    @field_validator("query", mode="before")
    @classmethod
    def normalize_query(cls, value):
        if isinstance(value, str):
            return value.strip()

        return value


class KnowledgeSearchResult(BaseModel):
    document_id: UUID
    chunk_id: UUID
    title: str
    source_reference: str
    chunk_index: int
    content: str
    similarity_score: float
    embedding_version: str


class KnowledgeSearchResponse(BaseModel):
    query: str
    result_count: int
    results: list[KnowledgeSearchResult]
    embedding_provider: str
    embedding_version: str


class KnowledgeRevokeRequest(BaseModel):
    tenant_id: UUID
    document_id: UUID


class KnowledgeBatchRequest(BaseModel):
    documents: list[KnowledgeDocumentRequest] = Field(
        min_length=1,
        max_length=20,
    )