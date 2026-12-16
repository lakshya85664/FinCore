import logging

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
)

from psycopg import Error as DatabaseError

from app.core.security import (
    require_internal_token,
)

from app.models.assistant import (
    AssistantRequest,
    AssistantResponse,
)

from app.services.assistant import (
    answer_question,
)


logger = logging.getLogger(__name__)


router = APIRouter(
    prefix="/v1/assistant",
    tags=["Financial AI Assistant"],
    dependencies=[
        Depends(require_internal_token)
    ],
)


@router.post(
    "/chat",
    response_model=AssistantResponse,
)
async def chat(request: AssistantRequest):
    try:
        return await answer_question(request)

    except PermissionError:
        raise HTTPException(
            status_code=403,
            detail="Invalid assistant identity",
        ) from None

    except DatabaseError as error:

        logger.error(
            "Assistant database failure: "
            "type=%s, sqlstate=%s, "
            "table=%s, column=%s, constraint=%s",
            type(error).__name__,
            error.sqlstate,
            error.diag.table_name,
            error.diag.column_name,
            error.diag.constraint_name,
        )

        raise HTTPException(
            status_code=503,
            detail="Assistant storage unavailable",
        ) from None