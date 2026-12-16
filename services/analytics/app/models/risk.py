from pydantic import BaseModel, Field


class RiskRequest(BaseModel):
    amount_minor: int = Field(gt=0, le=10**12)

    transfers_last_hour: int = Field(default=0, ge=0)
    transfers_last_day: int = Field(default=0, ge=0)

    failed_attempts_last_hour: int = Field(default=0, ge=0)

    new_beneficiary: bool = False
    unusual_device: bool = False

    average_amount_minor: int = Field(default=0, ge=0)

    account_age_days: int = Field(default=365, ge=0)


class RiskResponse(BaseModel):
    score: int
    risk_level: str
    recommendation: str
    reasons: list[str]

    model_version: str = "rule-based-v1"
    decision_support_only: bool = True

    disclaimer: str = (
        "Synthetic risk indicators are not proof of fraud."
    )