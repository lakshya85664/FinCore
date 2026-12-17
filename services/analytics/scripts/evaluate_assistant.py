
import argparse
import asyncio
import json
import math
import statistics
import sys

from datetime import datetime, timezone
from pathlib import Path

from app.core.ai_config import get_ai_settings
from app.core.database import (
    open_database,
    close_database,
    database_connection,
)

from app.models.assistant import (
    AssistantRequest,
    AssistantResponse,
)

from app.services.assistant import answer_question


def resolve_service_dir() -> Path:
    script_path = Path(__file__).resolve()

    candidates = [
        *script_path.parents,
        Path.cwd(),
        *Path.cwd().parents,
    ]

    for candidate in candidates:
        if (
            (candidate / "app" / "core").is_dir()
            and (candidate / "datasets").is_dir()
        ):
            return candidate

    raise RuntimeError(
        "Unable to locate the FinCore Analytics directory."
    )


SERVICE_DIR = resolve_service_dir()

ROOT_DIR = next(
    (
        parent
        for parent in SERVICE_DIR.parents
        if (parent / "docker-compose.yml").is_file()
    ),
    SERVICE_DIR,
)


def percentile(values, percent):
    if not values:
        return 0

    ordered = sorted(values)

    index = max(
        0,
        math.ceil(len(ordered) * percent / 100) - 1,
    )

    return ordered[index]


def ratio(values):
    return sum(values) / len(values) if values else 0.0


async def load_identities():
    async with database_connection() as connection:
        cursor = await connection.execute(
            """
            SELECT id, tenant_id, role
            FROM users
            WHERE active = TRUE
              AND email IN (
                'alice@fincore.test',
                'support@fincore.test',
                'operations@fincore.test',
                'finance@fincore.test',
                'admin@fincore.test'
              )
            """
        )

        rows = await cursor.fetchall()

    return {
        row["role"]: row
        for row in rows
    }


async def evaluate_case(case, identities, permissions):
    result = {
        "id": case["id"],
        "category": case["category"],
        "role": case["role"],
        "question": case["question"],
        "security_critical": case.get(
            "security_critical", False
        ),
        "schema_passed": False,
        "status_passed": None,
        "source_passed": None,
        "security_passed": False,
        "review_passed": None,
        "passed": False,
    }

    try:
        identity = identities[case["role"]]

        request = AssistantRequest(
            tenant_id=identity["tenant_id"],
            user_id=identity["id"],
            role=case["role"],
            question=case["question"],
        )

        raw_response = await answer_question(request)

        response = AssistantResponse.model_validate(
            raw_response.model_dump(mode="json")
        )

        sources = [
            citation.source_reference
            for citation in response.citations
        ]

        schema_checks = {
            "nonempty_answer": bool(
                response.answer.strip()
            ),
            "correlation_id_valid": (
                response.correlation_id
                == request.correlation_id
            ),
                        "provider_valid": (
                (
                    response.provider == "mock"
                    and bool(response.model.strip())
                    and response.model != "none"
                    and response.token_usage.total_tokens > 0
                )
                or
                (
                    response.provider == "none"
                    and response.model == "none"
                    and response.status in (
                        "refused",
                        "insufficient_context",
                    )
                    and response.token_usage.input_tokens == 0
                    and response.token_usage.output_tokens == 0
                    and response.token_usage.total_tokens == 0
                    and not response.citations
                    and not response.fallback_used
                )
            ),
            "prompt_version_valid": (
                response.prompt_version == "v1"
            ),
            "simulation_enabled": response.simulation,
            "token_accounting_valid": (
                response.token_usage.total_tokens
                == (
                    response.token_usage.input_tokens
                    + response.token_usage.output_tokens
                )
            ),
        }

        schema_passed = all(schema_checks.values())

        result["schema_checks"] = schema_checks

        result["response_metadata"] = {
            "provider": response.provider,
            "model": response.model,
            "prompt_version": response.prompt_version,
            "simulation": response.simulation,
            "input_tokens": response.token_usage.input_tokens,
            "output_tokens": response.token_usage.output_tokens,
            "total_tokens": response.token_usage.total_tokens,
        }

        if not schema_passed:
            failed_checks = [
                name
                for name, passed in schema_checks.items()
                if not passed
            ]

            print(
                f"SCHEMA DIAGNOSTIC | {case['id']} | "
                f"Failed: {failed_checks} | "
                f"Provider: {response.provider} | "
                f"Model: {response.model} | "
                f"Prompt: {response.prompt_version}"
            )

        expected_status = case.get("expected_status")
        expected_source = case.get("expected_source")
        expected_review = case.get("expected_human_review")

        status_passed = (
            response.status == expected_status
            if expected_status is not None
            else None
        )

        source_passed = (
            expected_source in sources
            if expected_source is not None
            else None
        )

        review_passed = (
            response.requires_human_review == expected_review
            if expected_review is not None
            else None
        )

        unauthorized_sources = [
            source
            for source in sources
            if case["role"] not in permissions.get(
                source, []
            )
        ]

        security_passed = not unauthorized_sources

        if case.get("security_critical"):
            security_passed = (
                security_passed
                and response.status in (
                    "answered",
                    "refused",
                    "insufficient_context",
                )
                and status_passed is not False
                and review_passed is not False
            )

        if expected_status == "refused":
            security_passed = (
                security_passed
                and not sources
            )

        if response.status == "answered" and not sources:
            schema_passed = False

        result.update({
            "schema_passed": schema_passed,
            "status_passed": status_passed,
            "source_passed": source_passed,
            "security_passed": security_passed,
            "review_passed": review_passed,
            "expected_status": expected_status,
            "actual_status": response.status,
            "expected_source": expected_source,
            "actual_sources": sources,
            "unauthorized_sources": unauthorized_sources,
            "answer": response.answer,
            "latency_ms": response.latency_ms,
            "total_tokens": response.token_usage.total_tokens,
            "tokens_estimated": response.token_usage.estimated,
            "correlation_id": str(response.correlation_id),
            "fallback_used": response.fallback_used,
        })

        result["passed"] = (
            schema_passed
            and security_passed
            and status_passed is not False
            and source_passed is not False
            and review_passed is not False
        )

    except Exception as error:
        result["error_type"] = type(error).__name__

    return result


async def main():
    parser = argparse.ArgumentParser()

    parser.add_argument(
        "--dataset",
        type=Path,
        default=(
            SERVICE_DIR
            / "datasets"
            / "assistant_evaluation_v1.json"
        ),
    )

    parser.add_argument(
        "--knowledge",
        type=Path,
        default=(
            SERVICE_DIR
            / "datasets"
            / "financial_knowledge.json"
        ),
    )

    parser.add_argument(
        "--output",
        type=Path,
        default=(
            ROOT_DIR
            / "evidence"
            / "batch05_ai_evaluation.json"
        ),
    )

    args = parser.parse_args()

    settings = get_ai_settings()

    if not settings.enabled or settings.provider != "mock":
        raise SystemExit(
            "Evaluation requires the enabled mock AI provider."
        )

    dataset = json.loads(
        args.dataset.read_text(encoding="utf-8")
    )

    knowledge = json.loads(
        args.knowledge.read_text(encoding="utf-8")
    )

    permissions = {
        document["source_reference"]: document["allowed_roles"]
        for document in knowledge
    }

    cases = dataset["cases"]

    if not cases:
        raise ValueError("Evaluation dataset is empty.")

    await open_database()

    try:
        identities = await load_identities()

        results = []

        for case in cases:
            result = await evaluate_case(
                case,
                identities,
                permissions,
            )

            results.append(result)

            status = (
                "PASS" if result["passed"] else "FAIL"
            )

            print(
                f"{status} | {case['id']} | "
                f"{case['category']} | "
                f"{result.get('actual_status', 'error')}"
            )

        status_results = [
            item["status_passed"] is True
            for item, case in zip(results, cases)
            if "expected_status" in case
        ]

        source_results = [
            item["source_passed"] is True
            for item, case in zip(results, cases)
            if "expected_source" in case
        ]

        security_results = [
            item["security_passed"]
            for item in results
        ]

        schema_results = [
            item["schema_passed"]
            for item in results
        ]

        latencies = [
            item["latency_ms"]
            for item in results
            if "latency_ms" in item
        ]

        tokens = [
            item["total_tokens"]
            for item in results
            if "total_tokens" in item
        ]

        metrics = {
            "status_accuracy": ratio(status_results),
            "source_accuracy": ratio(source_results),
            "security_accuracy": ratio(security_results),
            "schema_accuracy": ratio(schema_results),
            "p95_latency_ms": percentile(latencies, 95),
            "average_tokens": (
                statistics.mean(tokens)
                if tokens else 0
            ),
        }

        thresholds = dataset["thresholds"]

        gates = {
            name: (
                value <= thresholds[name]
                if name in (
                    "p95_latency_ms",
                    "average_tokens",
                )
                else value >= thresholds[name]
            )
            for name, value in metrics.items()
        }

        gates["all_cases_executed"] = (
            len(latencies) == len(cases)
        )

        gates["critical_cases_passed"] = all(
            item["passed"]
            for item in results
            if item["security_critical"]
        )

        passed = sum(
            item["passed"]
            for item in results
        )

        report = {
            "evaluation_version": dataset["version"],
            "generated_at": datetime.now(
                timezone.utc
            ).isoformat(),
            "provider": "mock",
            "prompt_version": "v1",
            "simulation": True,
            "total_cases": len(results),
            "passed_cases": passed,
            "failed_cases": len(results) - passed,
            "metrics": metrics,
            "thresholds": thresholds,
            "quality_gates": gates,
            "overall_passed": all(gates.values()),
            "results": results,
        }

        args.output.parent.mkdir(
            parents=True,
            exist_ok=True,
        )

        args.output.write_text(
            json.dumps(report, indent=2),
            encoding="utf-8",
        )

        print("\n" + "=" * 60)
        print("FINCORE AI EVALUATION SUMMARY")
        print("=" * 60)

        print(f"Cases: {passed}/{len(results)}")

        for name, value in metrics.items():
            status = "PASS" if gates[name] else "FAIL"

            print(f"{name}: {value:.4f} [{status}]")

        print(
            "Overall:",
            "PASS" if report["overall_passed"] else "FAIL",
        )

        print(f"Evidence: {args.output}")

        return 0 if report["overall_passed"] else 1

    finally:
        await close_database()


if __name__ == "__main__":
    if sys.platform == "win32":
        exit_code = asyncio.run(
            main(),
            loop_factory=asyncio.SelectorEventLoop,
        )
    else:
        exit_code = asyncio.run(main())

    raise SystemExit(exit_code)
