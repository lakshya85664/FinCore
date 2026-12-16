from app.models.agent import (
    AgentPlanRequest,
    AgentPlanResponse,
    RefundEvaluation,
)

from app.tools.financial_tools import evaluate_refund


def plan_refund(
    request: AgentPlanRequest,
) -> AgentPlanResponse:

    if request.max_steps < 2:
        return AgentPlanResponse(
            state="failed",
            steps=[],
            step_count=0,
            evaluation=RefundEvaluation(
                eligible=False,
                reason="Agent step budget exhausted",
            ),
        )

    transaction = request.transaction

    steps = [
        "inspect_transaction",
        "evaluate_refund",
    ]

    evaluation = evaluate_refund(transaction)

    if not evaluation.eligible:
        return AgentPlanResponse(
            state="rejected",
            steps=steps,
            step_count=len(steps),
            evaluation=evaluation,
        )

    # Reserve a step for approved financial execution.
    if request.max_steps < 3:
        return AgentPlanResponse(
            state="failed",
            steps=steps,
            step_count=len(steps),
            evaluation=RefundEvaluation(
                eligible=False,
                reason="Insufficient execution step budget",
            ),
        )

    return AgentPlanResponse(
        state="awaiting_approval",
        steps=steps,
        step_count=len(steps),
        evaluation=evaluation,
        proposed_action={
            "tool": "execute_refund",
            "transaction_id": str(
                transaction.transaction_id
            ),
            "amount_minor": transaction.amount_minor,
            "currency": transaction.currency,
            "requires_human_approval": True,
        },
    )