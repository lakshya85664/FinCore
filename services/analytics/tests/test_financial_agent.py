from uuid import uuid4

import pytest

from pydantic import ValidationError

from app.models.agent import (
    AgentPlanRequest,
    TransactionSnapshot,
)

from app.agents.financial_agent import plan_refund

from app.tools.financial_tools import (
    TOOL_REGISTRY,
    authorize_tool,
    evaluate_refund,
)


def snapshot(**changes):
    data = {
        "transaction_id": uuid4(),
        "amount_minor": 50000,
        "currency": "INR",
        "transaction_type": "transfer",
        "status": "completed",
        "already_reversed": False,
    }

    data.update(changes)

    return TransactionSnapshot(**data)


def test_tool_registry():
    assert len(TOOL_REGISTRY) == 3


def test_inspection_is_read_only():
    assert TOOL_REGISTRY[
        "inspect_transaction"
    ].read_only


def test_refund_requires_approval():
    tool = TOOL_REGISTRY["execute_refund"]

    assert tool.requires_approval
    assert not tool.read_only


def test_unknown_tool_rejected():
    with pytest.raises(ValueError):
        authorize_tool("unknown", "customer")


def test_customer_can_inspect():
    tool = authorize_tool(
        "inspect_transaction",
        "customer",
    )

    assert tool.read_only


def test_customer_cannot_execute_refund():
    with pytest.raises(PermissionError):
        authorize_tool(
            "execute_refund",
            "customer",
            approved=True,
        )


def test_finance_requires_approval():
    with pytest.raises(PermissionError):
        authorize_tool(
            "execute_refund",
            "finance_admin",
        )


def test_approved_finance_tool():
    tool = authorize_tool(
        "execute_refund",
        "finance_admin",
        approved=True,
    )

    assert tool.name == "execute_refund"


def test_eligible_transfer():
    result = evaluate_refund(snapshot())

    assert result.eligible
    assert result.requires_human_approval


def test_eligible_funding():
    result = evaluate_refund(
        snapshot(transaction_type="funding")
    )

    assert result.eligible


def test_reversed_transaction():
    result = evaluate_refund(
        snapshot(already_reversed=True)
    )

    assert not result.eligible


@pytest.mark.parametrize(
    "status",
    ["pending", "failed", "reversed"],
)
def test_ineligible_status(status):
    result = evaluate_refund(
        snapshot(status=status)
    )

    assert not result.eligible


@pytest.mark.parametrize(
    "transaction_type",
    ["refund", "reversal"],
)
def test_ineligible_type(transaction_type):
    result = evaluate_refund(
        snapshot(
            transaction_type=transaction_type
        )
    )

    assert not result.eligible


def test_plan_waits_for_approval():
    result = plan_refund(
        AgentPlanRequest(
            transaction=snapshot()
        )
    )

    assert result.state == "awaiting_approval"
    assert result.step_count == 2
    assert result.proposed_action is not None


def test_proposed_action_amount():
    result = plan_refund(
        AgentPlanRequest(
            transaction=snapshot(
                amount_minor=12345
            )
        )
    )

    assert result.proposed_action[
        "amount_minor"
    ] == 12345


def test_ineligible_plan_rejected():
    result = plan_refund(
        AgentPlanRequest(
            transaction=snapshot(
                status="failed"
            )
        )
    )

    assert result.state == "rejected"
    assert result.proposed_action is None


@pytest.mark.parametrize("budget", [1, 2])
def test_step_budget_exhausted(budget):
    result = plan_refund(
        AgentPlanRequest(
            transaction=snapshot(),
            max_steps=budget,
        )
    )

    assert result.state == "failed"
    assert result.proposed_action is None


def test_valid_step_budget():
    result = plan_refund(
        AgentPlanRequest(
            transaction=snapshot(),
            max_steps=3,
        )
    )

    assert result.state == "awaiting_approval"


def test_invalid_amount():
    with pytest.raises(ValidationError):
        snapshot(amount_minor=-100)


def test_invalid_step_budget():
    with pytest.raises(ValidationError):
        AgentPlanRequest(
            transaction=snapshot(),
            max_steps=100,
        )


def test_deterministic_planning():
    request = AgentPlanRequest(
        transaction=snapshot()
    )

    first = plan_refund(request)
    second = plan_refund(request)

    assert first == second


def test_no_automatic_execution():
    result = plan_refund(
        AgentPlanRequest(
            transaction=snapshot()
        )
    )

    assert "execute_refund" not in result.steps
    assert result.state != "completed"