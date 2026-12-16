from app.models.risk import RiskRequest, RiskResponse


def assess_risk(request: RiskRequest) -> RiskResponse:
    score = 0
    reasons = []

    def add_risk(points: int, reason: str):
        nonlocal score

        score += points
        reasons.append(reason)

    if request.amount_minor >= 5_000_000:
        add_risk(25, "High-value transaction")

    if request.transfers_last_hour >= 5:
        add_risk(25, "Elevated hourly transfer velocity")

    if request.transfers_last_day >= 20:
        add_risk(15, "Elevated daily transfer velocity")

    if request.failed_attempts_last_hour >= 3:
        add_risk(20, "Repeated failed attempts")

    if request.new_beneficiary:
        add_risk(10, "New beneficiary")

    if request.unusual_device:
        add_risk(20, "Unusual device indicator")

    if (
        request.average_amount_minor > 0
        and request.amount_minor
        >= request.average_amount_minor * 5
    ):
        add_risk(20, "Amount significantly above historical average")

    if request.account_age_days < 7:
        add_risk(10, "Recently created account")

    score = min(score, 100)

    if score >= 70:
        level = "high"
        recommendation = "human_review"

    elif score >= 40:
        level = "medium"
        recommendation = "additional_verification"

    else:
        level = "low"
        recommendation = "standard_processing"

    if not reasons:
        reasons.append("No configured risk thresholds exceeded")

    return RiskResponse(
        score=score,
        risk_level=level,
        recommendation=recommendation,
        reasons=reasons,
    )