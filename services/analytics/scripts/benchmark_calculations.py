import json
from pathlib import Path
from time import perf_counter
from decimal import Decimal

from app.models.finance import FeeRequest
from app.services.calculations import calculate_fee


def main():
    iterations = 10000

    request = FeeRequest(
        amount_minor=100000,
        rate_percent=Decimal("2.5"),
        fixed_fee_minor=50,
    )

    started = perf_counter()

    for _ in range(iterations):
        result = calculate_fee(request)

        assert result.fee_minor == 2550

    elapsed = perf_counter() - started

    report = {
        "benchmark": "decimal_fee_calculation",
        "iterations": iterations,
        "elapsed_seconds": round(elapsed, 6),
        "operations_per_second": round(
            iterations / elapsed,
            2,
        ),
        "average_latency_ms": round(
            elapsed * 1000 / iterations,
            6,
        ),
        "correctness_verified": True,
        "rounding_policy": "ROUND_HALF_UP",
        "simulation": True,
    }

    evidence_dir = (
        Path(__file__).resolve().parents[3]
        / "evidence"
    )

    evidence_dir.mkdir(parents=True, exist_ok=True)

    output = evidence_dir / "batch02_financial_benchmark.json"

    output.write_text(
        json.dumps(report, indent=2),
        encoding="utf-8",
    )

    print(json.dumps(report, indent=2))
    print(f"Evidence created: {output}")


if __name__ == "__main__":
    main()