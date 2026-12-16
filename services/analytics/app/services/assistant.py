import asyncio
import logging
from time import perf_counter

from psycopg.types.json import Jsonb

from app.core.ai_config import (
    get_ai_settings,
    load_system_prompt,
)

from app.core.database import (
    database_connection,
)

from app.models.assistant import (
    AssistantRequest,
    AssistantResponse,
    SourceCitation,
    TokenUsage,
    ModelAnswer,
)

from app.models.knowledge import (
    KnowledgeSearchRequest,
)

from app.services.knowledge import (
    search_knowledge,
)

from app.services.ai_provider import (
    complete,
    mock_completion,
)

from app.services.ai_safety import (
    detect_unsafe_request,
    is_safe_document,
    is_safe_output,
    refusal_message,
)

from app.services.embeddings import tokenize


logger = logging.getLogger(__name__)

_semaphore = None
_semaphore_loop = None


def get_concurrency_limit():
    global _semaphore
    global _semaphore_loop

    loop = asyncio.get_running_loop()

    if (
        _semaphore is None
        or _semaphore_loop is not loop
    ):
        _semaphore = asyncio.Semaphore(
            get_ai_settings().max_concurrency
        )

        _semaphore_loop = loop

    return _semaphore


def validate_model_answer(
    answer: ModelAnswer,
    sources,
) -> list[SourceCitation]:

    if not is_safe_output(answer.answer):
        raise ValueError(
            "Unsafe model output"
        )

    allowed = {
        source.chunk_id: source
        for source in sources
    }

    if (
        answer.status == "answered"
        and not answer.source_ids
    ):
        raise ValueError(
            "Answered response requires citations"
        )

    if (
        answer.status != "answered"
        and answer.source_ids
    ):
        raise ValueError(
            "Non-answer must not cite sources"
        )

    citations = []

    for source_id in dict.fromkeys(
        answer.source_ids
    ):
        if source_id not in allowed:
            raise ValueError(
                "Unauthorized or fabricated citation"
            )

        source = allowed[source_id]

        citations.append(
            SourceCitation(
                document_id=source.document_id,
                chunk_id=source.chunk_id,
                title=source.title,
                source_reference=(
                    source.source_reference
                ),
                similarity_score=(
                    source.similarity_score
                ),
            )
        )

    return citations


async def verify_identity(
    request: AssistantRequest,
) -> bool:

    async with database_connection() as connection:

        cursor = await connection.execute(
            """
            SELECT id
            FROM users
            WHERE id = %s
              AND tenant_id = %s
              AND role = %s
              AND active = TRUE
            """,
            (
                request.user_id,
                request.tenant_id,
                request.role,
            ),
        )

        return await cursor.fetchone() is not None


async def audit_ai_request(
    request: AssistantRequest,
    response: AssistantResponse,
):
    async with database_connection() as connection:

        await connection.execute(
            """
            INSERT INTO ai_requests (
                tenant_id,
                user_id,
                correlation_id,
                provider,
                model,
                prompt_version,
                status,
                latency_ms,
                token_usage
            )
            VALUES (
                %s, %s, %s, %s, %s,
                %s, %s, %s, %s
            )
            """,
            (
                request.tenant_id,
                request.user_id,
                request.correlation_id,
                response.provider,
                response.model,
                response.prompt_version,
                response.status,
                response.latency_ms,
                Jsonb(
                    response.token_usage.model_dump()
                ),
            ),
        )


async def answer_question(
    request: AssistantRequest,
) -> AssistantResponse:

    started = perf_counter()

    settings = get_ai_settings()

    async def finish(
        answer,
        status,
        citations=None,
        usage=None,
        provider="none",
        model="none",
        fallback=False,
        review=False,
    ):
        response = AssistantResponse(
            correlation_id=request.correlation_id,
            answer=answer,
            status=status,
            citations=citations or [],
            provider=provider,
            model=model,
            prompt_version=settings.prompt_version,
            latency_ms=round(
                (perf_counter() - started) * 1000
            ),
            token_usage=usage or TokenUsage(),
            requires_human_review=review,
            fallback_used=fallback,
        )

        await audit_ai_request(
            request,
            response,
        )

        return response

    if not await verify_identity(request):
        raise PermissionError(
            "Invalid assistant identity"
        )

    if not settings.enabled:
        return await finish(
            answer=(
                "The AI assistant is temporarily disabled. "
                "Core financial services remain available."
            ),
            status="disabled",
        )

    unsafe_reason = detect_unsafe_request(
        request.question
    )

    if unsafe_reason:
        return await finish(
            answer=refusal_message(
                unsafe_reason
            ),
            status="refused",
            review=(
                unsafe_reason == "financial_action"
            ),
        )

    if not tokenize(request.question):
        return await finish(
            answer=(
                "Please provide a specific "
                "financial question."
            ),
            status="insufficient_context",
        )

    sources = []

    try:
        async with asyncio.timeout(
            settings.timeout_seconds
        ):
            async with get_concurrency_limit():

                retrieval = await search_knowledge(
                    KnowledgeSearchRequest(
                        tenant_id=request.tenant_id,
                        role=request.role,
                        query=request.question,
                        top_k=5,
                        minimum_score=0.12,
                    )
                )

                sources = [
                    source
                    for source in retrieval.results
                    if is_safe_document(source.content)
                ]

                if not sources:
                    return await finish(
                        answer=(
                            "I could not find sufficient "
                            "authorized financial information."
                        ),
                        status="insufficient_context",
                    )

                prompt = load_system_prompt(
                    settings.prompt_version
                )

                result = await complete(
                    request.question,
                    sources,
                    prompt,
                    settings,
                )

                citations = validate_model_answer(
                    result.answer,
                    sources,
                )

    except Exception as error:
        logger.warning(
            "AI fallback correlation_id=%s error_type=%s",
            request.correlation_id,
            type(error).__name__,
        )

        if sources:
            try:
                fallback = mock_completion(
                    request.question,
                    sources,
                    "",
                )

                citations = validate_model_answer(
                    fallback.answer,
                    sources,
                )

                return await finish(
                    answer=fallback.answer.answer,
                    status="fallback",
                    citations=citations,
                    usage=fallback.usage,
                    provider=fallback.provider,
                    model=fallback.model,
                    fallback=True,
                    review=True,
                )

            except Exception:
                pass

        return await finish(
            answer=(
                "The AI assistant is temporarily "
                "unavailable. Please contact support "
                "or use the normal financial services."
            ),
            status="fallback",
            fallback=True,
            review=True,
        )

    return await finish(
        answer=result.answer.answer,
        status=result.answer.status,
        citations=citations,
        usage=result.usage,
        provider=result.provider,
        model=result.model,
        review=result.answer.requires_human_review,
    )