import asyncio
import json
import re
from dataclasses import dataclass
from urllib.parse import urlparse

import httpx

from app.core.ai_config import AISettings

from app.models.assistant import (
    ModelAnswer,
    TokenUsage,
)

from app.models.knowledge import (
    KnowledgeSearchResult,
)

from app.services.embeddings import tokenize


class ProviderError(RuntimeError):
    pass


@dataclass
class ProviderResult:
    answer: ModelAnswer
    usage: TokenUsage
    provider: str
    model: str


def estimate_tokens(text: str) -> int:
    return max(
        1,
        (len(text) + 3) // 4,
    )


def build_context(
    sources: list[KnowledgeSearchResult],
) -> str:

    return json.dumps(
        [
            {
                "source_id": str(source.chunk_id),
                "title": source.title,
                "content": source.content,
            }
            for source in sources
        ],
        ensure_ascii=False,
    )


def mock_completion(
    question: str,
    sources: list[KnowledgeSearchResult],
    system_prompt: str,
) -> ProviderResult:

    query_words = set(tokenize(question))

    candidates = []

    for source in sources:
        sentences = re.split(
            r"(?<=[.!?])\s+",
            source.content,
        )

        for sentence in sentences:
            overlap = len(
                query_words
                & set(tokenize(sentence))
            )

            if overlap:
                candidates.append(
                    (
                        overlap,
                        source.similarity_score,
                        sentence,
                        source.chunk_id,
                    )
                )

    candidates.sort(
        key=lambda item: (
            -item[0],
            -item[1],
            item[2],
        )
    )

    if not candidates:
        answer = ModelAnswer(
            answer=(
                "I could not find sufficient "
                "authorized information to answer "
                "this question."
            ),
            status="insufficient_context",
        )

    else:
        selected = candidates[:3]

        sentences = list(
            dict.fromkeys(
                item[2]
                for item in selected
            )
        )

        source_ids = list(
            dict.fromkeys(
                item[3]
                for item in selected
            )
        )

        answer = ModelAnswer(
            answer=" ".join(sentences),
            status="answered",
            source_ids=source_ids,
            requires_human_review=False,
        )

    input_tokens = estimate_tokens(
        system_prompt
        + question
        + build_context(sources)
    )

    output_tokens = estimate_tokens(
        answer.model_dump_json()
    )

    return ProviderResult(
        answer=answer,
        usage=TokenUsage(
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            total_tokens=(
                input_tokens + output_tokens
            ),
            estimated=True,
        ),
        provider="mock",
        model="fincore-extractive-v1",
    )


async def openai_compatible_completion(
    question: str,
    sources: list[KnowledgeSearchResult],
    system_prompt: str,
    settings: AISettings,
) -> ProviderResult:

    if not (
        settings.base_url
        and settings.api_key
        and settings.model
    ):
        raise ProviderError(
            "AI provider configuration incomplete"
        )

    parsed = urlparse(settings.base_url)

    if (
        parsed.scheme != "https"
        or not parsed.hostname
        or parsed.username
        or parsed.password
    ):
        raise ProviderError(
            "Provider must use an HTTPS endpoint"
        )

    url = (
        settings.base_url.rstrip("/")
        + "/chat/completions"
    )

    payload = {
        "model": settings.model,
        "temperature": 0,
        "max_tokens": settings.max_tokens,
        "response_format": {
            "type": "json_object"
        },
        "messages": [
            {
                "role": "system",
                "content": system_prompt,
            },
            {
                "role": "user",
                "content": json.dumps({
                    "question": question,
                    "authorized_context": json.loads(
                        build_context(sources)
                    ),
                }),
            },
        ],
    }

    try:
        async with httpx.AsyncClient(
            timeout=settings.timeout_seconds,
            follow_redirects=False,
        ) as client:

            for attempt in range(
                settings.max_retries + 1
            ):
                try:
                    response = await client.post(
                        url,
                        json=payload,
                        headers={
                            "Authorization": (
                                f"Bearer {settings.api_key}"
                            ),
                            "Content-Type": (
                                "application/json"
                            ),
                        },
                    )

                    response.raise_for_status()

                    data = response.json()

                    answer = (
                        ModelAnswer.model_validate_json(
                            data["choices"][0]
                            ["message"]["content"]
                        )
                    )

                    usage = data.get("usage")

                    if usage:
                        token_usage = TokenUsage(
                            input_tokens=usage.get(
                                "prompt_tokens", 0
                            ),
                            output_tokens=usage.get(
                                "completion_tokens", 0
                            ),
                            total_tokens=usage.get(
                                "total_tokens", 0
                            ),
                            estimated=False,
                        )

                    else:
                        input_count = estimate_tokens(
                            json.dumps(payload)
                        )

                        output_count = estimate_tokens(
                            answer.model_dump_json()
                        )

                        token_usage = TokenUsage(
                            input_tokens=input_count,
                            output_tokens=output_count,
                            total_tokens=(
                                input_count + output_count
                            ),
                            estimated=True,
                        )

                    return ProviderResult(
                        answer=answer,
                        usage=token_usage,
                        provider="openai_compatible",
                        model=settings.model,
                    )

                except httpx.HTTPStatusError as error:
                    status = (
                        error.response.status_code
                    )

                    retryable = (
                        status == 429
                        or status >= 500
                    )

                    if (
                        not retryable
                        or attempt >= settings.max_retries
                    ):
                        raise ProviderError(
                            "Provider HTTP failure"
                        ) from None

                except httpx.TransportError:
                    if attempt >= settings.max_retries:
                        raise ProviderError(
                            "Provider connection failure"
                        ) from None

                await asyncio.sleep(
                    min(0.25 * (2 ** attempt), 2)
                )

    except ProviderError:
        raise

    except Exception:
        raise ProviderError(
            "Invalid provider response"
        ) from None

    raise ProviderError(
        "Provider retry budget exhausted"
    )


async def complete(
    question: str,
    sources: list[KnowledgeSearchResult],
    system_prompt: str,
    settings: AISettings,
) -> ProviderResult:

    if settings.provider == "mock":
        return mock_completion(
            question,
            sources,
            system_prompt,
        )

    return await openai_compatible_completion(
        question,
        sources,
        system_prompt,
        settings,
    )