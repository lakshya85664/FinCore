from decimal import Decimal

from pydantic import BaseModel, Field


class FeeRequest(BaseModel):
    amount_minor: int = Field(gt=0, le=10**12)
    rate_percent: Decimal = Field(ge=0, le=100)
    fixed_fee_minor: int = Field(default=0, ge=0)
    minimum_fee_minor: int = Field(default=0, ge=0)
    maximum_fee_minor: int | None = Field(default=None, ge=0)


class FeeResponse(BaseModel):
    amount_minor: int
    percentage_fee_minor: int
    fee_minor: int
    total_minor: int
    currency: str = "INR"


class InterestRequest(BaseModel):
    principal_minor: int = Field(gt=0, le=10**12)
    annual_rate_percent: Decimal = Field(ge=0, le=100)
    days: int = Field(ge=0, le=36500)


class InterestResponse(BaseModel):
    principal_minor: int
    interest_minor: int
    total_minor: int
    currency: str = "INR"


class StatementEntry(BaseModel):
    direction: str = Field(pattern="^(credit|debit)$")
    amount_minor: int = Field(gt=0, le=10**12)


class StatementRequest(BaseModel):
    opening_balance_minor: int
    entries: list[StatementEntry] = Field(max_length=10000)


class StatementResponse(BaseModel):
    opening_balance_minor: int
    total_credit_minor: int
    total_debit_minor: int
    closing_balance_minor: int
    entry_count: int
    currency: str = "INR"


class ReconciliationItem(BaseModel):
    reference: str = Field(min_length=1, max_length=200)
    expected_minor: int = Field(ge=0, le=10**12)
    received_minor: int = Field(ge=0, le=10**12)


class ReconciliationRequest(BaseModel):
    items: list[ReconciliationItem] = Field(
        min_length=1,
        max_length=10000,
    )