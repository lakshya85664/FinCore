from fastapi import APIRouter, Depends, HTTPException

from app.core.security import require_internal_token

from app.models.finance import (
    FeeRequest,
    FeeResponse,
    InterestRequest,
    InterestResponse,
    StatementRequest,
    StatementResponse,
    ReconciliationRequest,
)

from app.models.risk import RiskRequest, RiskResponse

from app.services.calculations import (
    calculate_fee,
    calculate_interest,
    calculate_statement,
    reconcile,
)

from app.services.risk import assess_risk


router = APIRouter(
    prefix="/v1/analytics",
    tags=["Financial Analytics"],
    dependencies=[Depends(require_internal_token)],
)


@router.post("/fees", response_model=FeeResponse)
def fees(request: FeeRequest):
    try:
        return calculate_fee(request)

    except ValueError as error:
        raise HTTPException(
            status_code=422,
            detail=str(error),
        ) from error


@router.post("/interest", response_model=InterestResponse)
def interest(request: InterestRequest):
    return calculate_interest(request)


@router.post("/statements", response_model=StatementResponse)
def statements(request: StatementRequest):
    return calculate_statement(request)


@router.post("/reconciliation")
def reconciliation(request: ReconciliationRequest):
    try:
        return reconcile(request)

    except ValueError as error:
        raise HTTPException(
            status_code=422,
            detail=str(error),
        ) from error


@router.post("/risk", response_model=RiskResponse)
def risk(request: RiskRequest):
    return assess_risk(request)