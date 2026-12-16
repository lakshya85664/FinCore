from app.core.database import database_connection

from app.models.knowledge import (
    KnowledgeDocumentRequest,
    KnowledgeIngestionResponse,
    KnowledgeSearchRequest,
    KnowledgeSearchResponse,
    KnowledgeSearchResult,
    KnowledgeRevokeRequest,
)

from app.services.chunking import (
    calculate_content_hash,
    chunk_document,
)

from app.services.embeddings import (
    EMBEDDING_VERSION,
    generate_embedding,
    to_pgvector,
)


async def ingest_document(
    request: KnowledgeDocumentRequest,
) -> KnowledgeIngestionResponse:

    content_hash = calculate_content_hash(
        request.content
    )

    chunks = chunk_document(request.content)

    embeddings = [
        to_pgvector(generate_embedding(chunk))
        for chunk in chunks
    ]

    allowed_roles = sorted(
        set(request.allowed_roles)
    )

    lock_key = (
        f"{request.tenant_id}:"
        f"{request.source_reference}"
    )

    async with database_connection() as connection:

        await connection.execute(
            """
            SELECT pg_advisory_xact_lock(
                hashtextextended(%s, 0)
            )
            """,
            (lock_key,),
        )

        cursor = await connection.execute(
            """
            SELECT
                id,
                title,
                content_hash,
                allowed_roles,
                embedding_version,
                retention_until,
                revoked_at
            FROM knowledge_documents
            WHERE tenant_id = %s
              AND source_reference = %s
            FOR UPDATE
            """,
            (
                request.tenant_id,
                request.source_reference,
            ),
        )

        existing = await cursor.fetchone()

        if existing and existing["revoked_at"] is not None:
            raise ValueError(
                "Revoked documents cannot be reactivated "
                "through normal ingestion"
            )

        if (
            existing
            and existing["content_hash"] == content_hash
            and existing["title"] == request.title
            and sorted(existing["allowed_roles"])
            == allowed_roles
            and existing["embedding_version"]
            == EMBEDDING_VERSION
            and existing["retention_until"]
            == request.retention_until
        ):
            cursor = await connection.execute(
                """
                SELECT COUNT(*) AS count
                FROM knowledge_chunks
                WHERE document_id = %s
                """,
                (existing["id"],),
            )

            row = await cursor.fetchone()

            if row["count"] == len(chunks):
                return KnowledgeIngestionResponse(
                    document_id=existing["id"],
                    status="duplicate",
                    chunk_count=row["count"],
                    content_hash=content_hash,
                    embedding_version=EMBEDDING_VERSION,
                )

        if existing:
            document_id = existing["id"]

            await connection.execute(
                """
                UPDATE knowledge_documents
                SET title = %s,
                    content_hash = %s,
                    allowed_roles = %s,
                    embedding_version = %s,
                    retention_until = %s
                WHERE id = %s
                """,
                (
                    request.title,
                    content_hash,
                    allowed_roles,
                    EMBEDDING_VERSION,
                    request.retention_until,
                    document_id,
                ),
            )

            await connection.execute(
                """
                DELETE FROM knowledge_chunks
                WHERE document_id = %s
                """,
                (document_id,),
            )

            status = "updated"

        else:
            cursor = await connection.execute(
                """
                INSERT INTO knowledge_documents (
                    tenant_id,
                    title,
                    source_reference,
                    content_hash,
                    allowed_roles,
                    embedding_version,
                    retention_until
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s)
                RETURNING id
                """,
                (
                    request.tenant_id,
                    request.title,
                    request.source_reference,
                    content_hash,
                    allowed_roles,
                    EMBEDDING_VERSION,
                    request.retention_until,
                ),
            )

            row = await cursor.fetchone()
            document_id = row["id"]

            status = "created"

        for index, (chunk, embedding) in enumerate(
            zip(chunks, embeddings)
        ):
            await connection.execute(
                """
                INSERT INTO knowledge_chunks (
                    document_id,
                    chunk_index,
                    content,
                    embedding
                )
                VALUES (%s, %s, %s, %s::vector)
                """,
                (
                    document_id,
                    index,
                    chunk,
                    embedding,
                ),
            )

        return KnowledgeIngestionResponse(
            document_id=document_id,
            status=status,
            chunk_count=len(chunks),
            content_hash=content_hash,
            embedding_version=EMBEDDING_VERSION,
        )


async def search_knowledge(
    request: KnowledgeSearchRequest,
) -> KnowledgeSearchResponse:

    query_vector = to_pgvector(
        generate_embedding(request.query)
    )

    async with database_connection() as connection:

        cursor = await connection.execute(
            """
            SELECT *
            FROM (
                SELECT
                    d.id AS document_id,
                    c.id AS chunk_id,
                    d.title,
                    d.source_reference,
                    c.chunk_index,
                    c.content,
                    d.embedding_version,
                    1 - (
                        c.embedding <=> %s::vector
                    ) AS similarity_score
                FROM knowledge_chunks c
                JOIN knowledge_documents d
                    ON d.id = c.document_id
                WHERE d.tenant_id = %s
                  AND %s = ANY(d.allowed_roles)
                  AND d.revoked_at IS NULL
                  AND (
                      d.retention_until IS NULL
                      OR d.retention_until > NOW()
                  )
                  AND d.embedding_version = %s
            ) AS ranked
            WHERE similarity_score >= %s
            ORDER BY similarity_score DESC,
                     document_id,
                     chunk_index
            LIMIT %s
            """,
            (
                query_vector,
                request.tenant_id,
                request.role,
                EMBEDDING_VERSION,
                request.minimum_score,
                request.top_k,
            ),
        )

        rows = await cursor.fetchall()

    results = [
        KnowledgeSearchResult(
            document_id=row["document_id"],
            chunk_id=row["chunk_id"],
            title=row["title"],
            source_reference=row["source_reference"],
            chunk_index=row["chunk_index"],
            content=row["content"],
            similarity_score=round(
                float(row["similarity_score"]),
                6,
            ),
            embedding_version=row["embedding_version"],
        )
        for row in rows
    ]

    return KnowledgeSearchResponse(
        query=request.query,
        result_count=len(results),
        results=results,
        embedding_provider="mock",
        embedding_version=EMBEDDING_VERSION,
    )


async def revoke_document(
    request: KnowledgeRevokeRequest,
) -> bool:

    async with database_connection() as connection:

        cursor = await connection.execute(
            """
            UPDATE knowledge_documents
            SET revoked_at = NOW()
            WHERE id = %s
              AND tenant_id = %s
              AND revoked_at IS NULL
            RETURNING id
            """,
            (
                request.document_id,
                request.tenant_id,
            ),
        )

        row = await cursor.fetchone()

        return row is not None