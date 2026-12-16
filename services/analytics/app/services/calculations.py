from decimal import Decimal, ROUND_HALF_UP

from app.models.finance import (
    FeeRequest,
    FeeResponse,
    InterestRequest,
    InterestResponse,
    StatementRequest,
    StatementResponse,
    ReconciliationRequest,
)


def round_minor(value: Decimal) -> int:
    return int(
        value.quantize(
            Decimal("1"),
            rounding=ROUND_HALF_UP,
        )
    )


def calculate_fee(request: FeeRequest) -> FeeResponse:
    if (
        request.maximum_fee_minor is not None
        and request.maximum_fee_minor < request.minimum_fee_minor
    ):
        raise ValueError(
            "Maximum fee cannot be below minimum fee"
        )

    percentage_fee = round_minor(
        Decimal(request.amount_minor)
        * request.rate_percent
        / Decimal("100")
    )

    fee = percentage_fee + request.fixed_fee_minor

    fee = max(fee, request.minimum_fee_minor)

    if request.maximum_fee_minor is not None:
        fee = min(fee, request.maximum_fee_minor)

    return FeeResponse(
        amount_minor=request.amount_minor,
        percentage_fee_minor=percentage_fee,
        fee_minor=fee,
        total_minor=request.amount_minor + fee,
    )


def calculate_interest(
    request: InterestRequest,
) -> InterestResponse:
    interest = round_minor(
        Decimal(request.principal_minor)
        * request.annual_rate_percent
        * Decimal(request.days)
        / Decimal("36500")
    )

    return InterestResponse(
        principal_minor=request.principal_minor,
        interest_minor=interest,
        total_minor=request.principal_minor + interest,
    )


def calculate_statement(
    request: StatementRequest,
) -> StatementResponse:
    credits = sum(
        entry.amount_minor
        for entry in request.entries
        if entry.direction == "credit"
    )

    debits = sum(
        entry.amount_minor
        for entry in request.entries
        if entry.direction == "debit"
    )

    return StatementResponse(
        opening_balance_minor=request.opening_balance_minor,
        total_credit_minor=credits,
        total_debit_minor=debits,
        closing_balance_minor=(
            request.opening_balance_minor + credits - debits
        ),
        entry_count=len(request.entries),
    )


def reconcile(request: ReconciliationRequest) -> dict:
    results = []
    references = set()

    for item in request.items:
        if item.reference in references:
            raise ValueError(
                f"Duplicate reference: {item.reference}"
            )

        references.add(item.reference)

        difference = item.received_minor - item.expected_minor

        if difference == 0:
            status = "matched"
        elif difference < 0:
            status = "shortfall"
        else:
            status = "excess"

        results.append({
            "reference": item.reference,
            "expected_minor": item.expected_minor,
            "received_minor": item.received_minor,
            "difference_minor": difference,
            "status": status,
        })

    matched = sum(
        item["status"] == "matched"
        for item in results
    )

    return {
        "total_items": len(results),
        "matched": matched,
        "mismatched": len(results) - matched,
        "total_expected_minor": sum(
            item["expected_minor"] for item in results
        ),
        "total_received_minor": sum(
            item["received_minor"] for item in results
        ),
        "net_difference_minor": sum(
            item["difference_minor"] for item in results
        ),
        "absolute_difference_minor": sum(
            abs(item["difference_minor"]) for item in results
        ),
        "status": (
            "reconciled"
            if matched == len(results)
            else "review_required"
        ),
        "items": results,
    }