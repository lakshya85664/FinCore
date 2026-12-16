import pytest

from app.models.risk import RiskRequest
from app.services.risk import assess_risk


def test_low_risk_transaction():
    result = assess_risk(
        RiskRequest(amount_minor=10000)
    )

    assert result.score == 0
    assert result.risk_level == "low"


def test_high_value_transaction():
    result = assess_risk(
        RiskRequest(amount_minor=5_000_000)
    )

    assert result.score == 25
    assert "High-value transaction" in result.reasons


def test_velocity_risk():
    result = assess_risk(
        RiskRequest(
            amount_minor=10000,
            transfers_last_hour=5,
            transfers_last_day=20,
        )
    )

    assert result.score == 40
    assert result.risk_level == "medium"


def test_failed_attempts():
    result = assess_risk(
        RiskRequest(
            amount_minor=10000,
            failed_attempts_last_hour=3,
        )
    )

    assert result.score == 20


def test_new_beneficiary():
    result = assess_risk(
        RiskRequest(
            amount_minor=10000,
            new_beneficiary=True,
        )
    )

    assert result.score == 10


def test_unusual_device():
    result = assess_risk(
        RiskRequest(
            amount_minor=10000,
            unusual_device=True,
        )
    )

    assert result.score == 20


def test_unusual_amount():
    result = assess_risk(
        RiskRequest(
            amount_minor=50000,
            average_amount_minor=10000,
        )
    )

    assert result.score == 20


def test_new_account():
    result = assess_risk(
        RiskRequest(
            amount_minor=10000,
            account_age_days=2,
        )
    )

    assert result.score == 10


def test_high_risk_requires_human_review():
    result = assess_risk(
        RiskRequest(
            amount_minor=5_000_000,
            transfers_last_hour=5,
            failed_attempts_last_hour=3,
        )
    )

    assert result.score == 70
    assert result.risk_level == "high"
    assert result.recommendation == "human_review"


def test_score_is_capped():
    result = assess_risk(
        RiskRequest(
            amount_minor=10_000_000,
            transfers_last_hour=10,
            transfers_last_day=30,
            failed_attempts_last_hour=10,
            new_beneficiary=True,
            unusual_device=True,
            average_amount_minor=1000,
            account_age_days=1,
        )
    )

    assert result.score == 100


def test_decision_support_disclaimer():
    result = assess_risk(
        RiskRequest(amount_minor=10000)
    )

    assert result.decision_support_only is True
    assert "not proof of fraud" in result.disclaimer


def test_invalid_transaction_amount():
    with pytest.raises(ValueError):
        RiskRequest(amount_minor=0)