from app.models.agent import (
    RefundEvaluation,
    ToolDefinition,
    TransactionSnapshot,
)


TOOL_REGISTRY = {
    "inspect_transaction": ToolDefinition(
        name="inspect_transaction",
        description=(
            "Inspect an authorized financial transaction "
            "without modifying financial records."
        ),
        read_only=True,
        requires_approval=False,
        allowed_roles=[
            "customer",
            "support_agent",
            "operations_analyst",
            "finance_admin",
            "platform_admin",
        ],
    ),

    "evaluate_refund": ToolDefinition(
        name="evaluate_refund",
        description=(
            "Evaluate whether a simulated transaction "
            "is eligible for human refund review."
        ),
        read_only=True,
        requires_approval=False,
        allowed_roles=[
            "customer",
            "support_agent",
            "operations_analyst",
            "finance_admin",
            "platform_admin",
        ],
    ),

    "execute_refund": ToolDefinition(
        name="execute_refund",
        description=(
            "Execute an approved refund through the "
            "authorized Express financial ledger."
        ),
        read_only=False,
        requires_approval=True,
        allowed_roles=[
            "finance_admin",
            "platform_admin",
        ],
    ),
}


def authorize_tool(
    tool_name: str,
    role: str,
    approved: bool = False,
) -> ToolDefinition:

    tool = TOOL_REGISTRY.get(tool_name)

    if tool is None:
        raise ValueError("Unknown financial tool")

    if role not in tool.allowed_roles:
        raise PermissionError("Tool access denied")

    if tool.requires_approval and not approved:
        raise PermissionError("Human approval required")

    return tool


def evaluate_refund(
    transaction: TransactionSnapshot,
) -> RefundEvaluation:

    if transaction.already_reversed:
        return RefundEvaluation(
            eligible=False,
            reason="Transaction already reversed",
        )

    if transaction.status != "completed":
        return RefundEvaluation(
            eligible=False,
            reason="Transaction is not completed",
        )

    if transaction.transaction_type not in {
        "transfer",
        "funding",
    }:
        return RefundEvaluation(
            eligible=False,
            reason="Transaction type is not refundable",
        )

    return RefundEvaluation(
        eligible=True,
        reason=(
            "Transaction is eligible for human review. "
            "Execution remains subject to financial controls."
        ),
    )