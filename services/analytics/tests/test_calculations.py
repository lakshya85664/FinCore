from decimal import Decimal

import pytest

from app.models.finance import (
    FeeRequest,
    InterestRequest,
    StatementRequest,
    ReconciliationRequest,
)

from app.services.calculations import (
    round_minor,
    calculate_fee,
    calculate_interest,
    calculate_statement,
    reconcile,
)


def test_round_half_up():
    assert round_minor(Decimal("10.5")) == 11


def test_round_below_half():
    assert round_minor(Decimal("10.49")) == 10


def test_percentage_fee():
    result = calculate_fee(
        FeeRequest(
            amount_minor=100000,
            rate_percent=Decimal("2.5"),
        )
    )

    assert result.fee_minor == 2500
    assert result.total_minor == 102500


def test_fixed_fee():
    result = calculate_fee(
        FeeRequest(
            amount_minor=10000,
            rate_percent=Decimal("1"),
            fixed_fee_minor=50,
        )
    )

    assert result.fee_minor == 150


def test_minimum_fee():
    result = calculate_fee(
        FeeRequest(
            amount_minor=100,
            rate_percent=Decimal("1"),
            minimum_fee_minor=10,
        )
    )

    assert result.fee_minor == 10


def test_maximum_fee():
    result = calculate_fee(
        FeeRequest(
            amount_minor=100000,
            rate_percent=Decimal("10"),
            maximum_fee_minor=500,
        )
    )

    assert result.fee_minor == 500


def test_invalid_fee_limits():
    with pytest.raises(ValueError):
        calculate_fee(
            FeeRequest(
                amount_minor=10000,
                rate_percent=Decimal("1"),
                minimum_fee_minor=100,
                maximum_fee_minor=50,
            )
        )


def test_annual_interest():
    result = calculate_interest(
        InterestRequest(
            principal_minor=100000,
            annual_rate_percent=Decimal("10"),
            days=365,
        )
    )

    assert result.interest_minor == 10000
    assert result.total_minor == 110000


def test_zero_day_interest():
    result = calculate_interest(
        InterestRequest(
            principal_minor=100000,
            annual_rate_percent=Decimal("10"),
            days=0,
        )
    )

    assert result.interest_minor == 0


def test_statement_calculation():
    result = calculate_statement(
        StatementRequest(
            opening_balance_minor=10000,
            entries=[
                {"direction": "credit", "amount_minor": 5000},
                {"direction": "debit", "amount_minor": 2000},
            ],
        )
    )

    assert result.closing_balance_minor == 13000
    assert result.total_credit_minor == 5000
    assert result.total_debit_minor == 2000


def test_empty_statement():
    result = calculate_statement(
        StatementRequest(
            opening_balance_minor=10000,
            entries=[],
        )
    )

    assert result.closing_balance_minor == 10000
    assert result.entry_count == 0


def test_reconciliation_matched():
    result = reconcile(
        ReconciliationRequest(
            items=[
                {
                    "reference": "PAY-001",
                    "expected_minor": 1000,
                    "received_minor": 1000,
                }
            ]
        )
    )

    assert result["status"] == "reconciled"
    assert result["matched"] == 1


def test_reconciliation_mismatch():
    result = reconcile(
        ReconciliationRequest(
            items=[
                {
                    "reference": "PAY-002",
                    "expected_minor": 1000,
                    "received_minor": 900,
                }
            ]
        )
    )

    assert result["status"] == "review_required"
    assert result["net_difference_minor"] == -100


def test_offsetting_mismatches_are_not_reconciled():
    result = reconcile(
        ReconciliationRequest(
            items=[
                {
                    "reference": "PAY-003",
                    "expected_minor": 1000,
                    "received_minor": 900,
                },
                {
                    "reference": "PAY-004",
                    "expected_minor": 1000,
                    "received_minor": 1100,
                },
            ]
        )
    )

    assert result["net_difference_minor"] == 0
    assert result["absolute_difference_minor"] == 200
    assert result["mismatched"] == 2
    assert result["status"] == "review_required"


def test_duplicate_reconciliation_reference():
    with pytest.raises(ValueError):
        reconcile(
            ReconciliationRequest(
                items=[
                    {
                        "reference": "PAY-005",
                        "expected_minor": 100,
                        "received_minor": 100,
                    },
                    {
                        "reference": "PAY-005",
                        "expected_minor": 100,
                        "received_minor": 100,
                    },
                ]
            )
        )


def test_negative_amount_rejected():
    with pytest.raises(ValueError):
        FeeRequest(
            amount_minor=-100,
            rate_percent=Decimal("1"),
        )