from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


AgentState = Literal[
    "created",
    "investigating",
    "awaiting_approval",
    "approved",
    "rejected",
    "completed",
    "failed",
]

ToolName = Literal[
    "inspect_transaction",
    "evaluate_refund",
    "execute_refund",
]


class TransactionSnapshot(BaseModel):
    model_config = ConfigDict(extra="forbid")

    transaction_id: UUID
    amount_minor: int = Field(gt=0)
    currency: str = Field(min_length=3, max_length=3)
    transaction_type: str
    status: str
    already_reversed: bool = False


class RefundEvaluation(BaseModel):
    eligible: bool
    reason: str
    requires_human_approval: bool = True


class AgentPlanRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    transaction: TransactionSnapshot
    max_steps: int = Field(default=5, ge=1, le=10)


class ToolDefinition(BaseModel):
    name: ToolName
    description: str
    read_only: bool
    requires_approval: bool
    allowed_roles: list[str]


class AgentPlanResponse(BaseModel):
    state: AgentState
    steps: list[ToolName]
    step_count: int
    evaluation: RefundEvaluation
    proposed_action: dict | None = None
    simulation: bool = True