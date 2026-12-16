import hmac
from typing import Annotated

from fastapi import Header, HTTPException

from app.core.config import get_settings


async def require_internal_token(
    x_internal_token: Annotated[str | None, Header()] = None,
):
    expected = get_settings().internal_service_token

    if not x_internal_token or not hmac.compare_digest(
        x_internal_token,
        expected,
    ):
        raise HTTPException(
            status_code=401,
            detail="Internal service authentication required",
        )