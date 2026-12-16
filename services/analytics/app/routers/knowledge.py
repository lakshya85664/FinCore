from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
)

from psycopg import Error as DatabaseError

from app.core.security import require_internal_token

from app.models.knowledge import (
    KnowledgeDocumentRequest,
    KnowledgeIngestionResponse,
    KnowledgeSearchRequest,
    KnowledgeSearchResponse,
    KnowledgeRevokeRequest,
    KnowledgeBatchRequest,
)

from app.services.knowledge import (
    ingest_document,
    search_knowledge,
    revoke_document,
)


router = APIRouter(
    prefix="/v1/knowledge",
    tags=["Knowledge Engineering"],
    dependencies=[
        Depends(require_internal_token)
    ],
)


@router.post(
    "/ingest",
    response_model=KnowledgeIngestionResponse,
)
async def ingest(
    request: KnowledgeDocumentRequest,
):
    try:
        return await ingest_document(request)

    except ValueError as error:
        raise HTTPException(
            status_code=422,
            detail=str(error),
        ) from error

    except DatabaseError as error:
        raise HTTPException(
            status_code=503,
            detail="Knowledge storage unavailable",
        ) from error


@router.post("/ingest/batch")
async def ingest_batch(
    request: KnowledgeBatchRequest,
):
    results = []

    for index, document in enumerate(
        request.documents
    ):
        try:
            result = await ingest_document(document)

            results.append({
                "index": index,
                "source_reference": (
                    document.source_reference
                ),
                "success": True,
                "result": result.model_dump(
                    mode="json"
                ),
            })

        except ValueError:
            results.append({
                "index": index,
                "source_reference": (
                    document.source_reference
                ),
                "success": False,
                "error": "Invalid document content or state",
            })

        except DatabaseError:
            results.append({
                "index": index,
                "source_reference": (
                    document.source_reference
                ),
                "success": False,
                "error": "Knowledge storage unavailable",
            })

    successful = sum(
        result["success"]
        for result in results
    )

    return {
        "total": len(results),
        "successful": successful,
        "failed": len(results) - successful,
        "results": results,
    }


@router.post(
    "/search",
    response_model=KnowledgeSearchResponse,
)
async def search(
    request: KnowledgeSearchRequest,
):
    try:
        return await search_knowledge(request)

    except ValueError as error:
        raise HTTPException(
            status_code=422,
            detail=str(error),
        ) from error

    except DatabaseError as error:
        raise HTTPException(
            status_code=503,
            detail="Knowledge retrieval unavailable",
        ) from error


@router.post("/revoke")
async def revoke(
    request: KnowledgeRevokeRequest,
):
    revoked = await revoke_document(request)

    if not revoked:
        raise HTTPException(
            status_code=404,
            detail="Active document not found",
        )

    return {
        "document_id": request.document_id,
        "status": "revoked",
    }