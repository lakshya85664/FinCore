import asyncio
import json
import sys
from pathlib import Path
from time import perf_counter

from app.core.database import (
    open_database,
    close_database,
    database_connection,
)

from app.models.knowledge import (
    KnowledgeSearchRequest,
)

from app.services.knowledge import (
    search_knowledge,
)


async def main():
    await open_database()

    try:
        async with database_connection() as connection:

            cursor = await connection.execute(
                """
                SELECT id
                FROM tenants
                WHERE name = %s
                ORDER BY created_at
                LIMIT 1
                """,
                ("FinCore Demo",),
            )

            tenant = await cursor.fetchone()

        if tenant is None:
            raise RuntimeError(
                "FinCore Demo tenant not found"
            )

        scenarios = [
            {
                "name": "customer_transfer",
                "role": "customer",
                "query": "wallet transfer balance beneficiary",
            },
            {
                "name": "customer_refund",
                "role": "customer",
                "query": "refund reversal policy",
            },
            {
                "name": "customer_reconciliation",
                "role": "customer",
                "query": "financial reconciliation settlement",
            },
            {
                "name": "finance_reconciliation",
                "role": "finance_admin",
                "query": "financial reconciliation settlement",
            },
            {
                "name": "operations_risk",
                "role": "operations_analyst",
                "query": "risk scoring transfer velocity",
            },
        ]

        evidence = []

        for scenario in scenarios:

            started = perf_counter()

            response = await search_knowledge(
                KnowledgeSearchRequest(
                    tenant_id=tenant["id"],
                    role=scenario["role"],
                    query=scenario["query"],
                    top_k=3,
                    minimum_score=0.05,
                )
            )

            latency_ms = round(
                (perf_counter() - started) * 1000,
                3,
            )

            result = {
                **scenario,
                "latency_ms": latency_ms,
                **response.model_dump(mode="json"),
            }

            evidence.append(result)

            print("\n" + "=" * 60)
            print(f"SCENARIO: {scenario['name']}")
            print(f"ROLE: {scenario['role']}")
            print(f"QUERY: {scenario['query']}")
            print(f"LATENCY: {latency_ms} ms")

            for item in response.results:
                print(
                    f"- {item.title} | "
                    f"score={item.similarity_score}"
                )

                print(
                    f"  Source: {item.source_reference}"
                )

        customer_case = next(
            item
            for item in evidence
            if item["name"] == "customer_reconciliation"
        )

        finance_case = next(
            item
            for item in evidence
            if item["name"] == "finance_reconciliation"
        )

        restricted_source = (
            "fincore://operations/reconciliation/v1"
        )

        customer_denied = all(
            item["source_reference"] != restricted_source
            for item in customer_case["results"]
        )

        finance_allowed = any(
            item["source_reference"] == restricted_source
            for item in finance_case["results"]
        )

        assert customer_denied
        assert finance_allowed

        report = {
            "total_scenarios": len(evidence),
            "customer_restricted_source_denied": (
                customer_denied
            ),
            "finance_restricted_source_allowed": (
                finance_allowed
            ),
            "embedding_provider": "mock",
            "embedding_version": "mock-hash-v1",
            "scenarios": evidence,
        }

        evidence_dir = (
            Path(__file__).resolve().parents[3]
            / "evidence"
        )

        evidence_dir.mkdir(
            parents=True,
            exist_ok=True,
        )

        output = (
            evidence_dir
            / "batch02_secure_retrieval.json"
        )

        output.write_text(
            json.dumps(report, indent=2),
            encoding="utf-8",
        )

        print("\n" + "=" * 60)
        print("SECURITY VERIFICATION")
        print(
            f"Customer restricted source denied: "
            f"{customer_denied}"
        )
        print(
            f"Finance restricted source allowed: "
            f"{finance_allowed}"
        )
        print(f"Evidence created: {output}")

    finally:
        await close_database()


if __name__ == "__main__":
    if sys.platform == "win32":
        asyncio.run(
            main(),
            loop_factory=asyncio.SelectorEventLoop,
        )
    else:
        asyncio.run(main())