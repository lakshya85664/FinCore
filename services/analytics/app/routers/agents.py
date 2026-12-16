from fastapi import APIRouter, Depends

from app.core.security import require_internal_token
from app.models.agent import (
    AgentPlanRequest,
    AgentPlanResponse,
)
from app.agents.financial_agent import plan_refund
from app.tools.financial_tools import TOOL_REGISTRY


router = APIRouter(
    prefix="/v1/agents",
    tags=["Financial Agents"],
    dependencies=[
        Depends(require_internal_token)
    ],
)


@router.get("/tools")
async def list_tools():
    return {
        "tools": list(TOOL_REGISTRY.values()),
        "simulation": True,
    }


@router.post(
    "/plan",
    response_model=AgentPlanResponse,
)
async def create_plan(
    request: AgentPlanRequest,
):
    return plan_refund(request)