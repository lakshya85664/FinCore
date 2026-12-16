import asyncio
import json
import sys
from pathlib import Path

from app.core.database import (
    open_database,
    close_database,
    database_connection,
)

from app.models.knowledge import (
    KnowledgeDocumentRequest,
)

from app.services.knowledge import (
    ingest_document,
)


SERVICE_DIR = Path(__file__).resolve().parents[1]
ROOT_DIR = SERVICE_DIR.parents[1]


async def main():
    dataset_path = (
        SERVICE_DIR
        / "datasets"
        / "financial_knowledge.json"
    )

    documents = json.loads(
        dataset_path.read_text(
            encoding="utf-8"
        )
    )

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
                "FinCore Demo tenant not found. "
                "Run the Express database seed first."
            )

        results = []

        for document in documents:
            request = KnowledgeDocumentRequest(
                tenant_id=tenant["id"],
                **document,
            )

            result = await ingest_document(request)

            results.append({
                "title": document["title"],
                "source_reference": (
                    document["source_reference"]
                ),
                **result.model_dump(mode="json"),
            })

            print(
                f"{result.status.upper()}: "
                f"{document['title']} "
                f"({result.chunk_count} chunks)"
            )

        summary = {
            "dataset": dataset_path.name,
            "provenance": "synthetic FinCore policy dataset",
            "tenant_id": str(tenant["id"]),
            "total_documents": len(results),
            "total_chunks": sum(
                result["chunk_count"]
                for result in results
            ),
            "created": sum(
                result["status"] == "created"
                for result in results
            ),
            "updated": sum(
                result["status"] == "updated"
                for result in results
            ),
            "duplicates": sum(
                result["status"] == "duplicate"
                for result in results
            ),
            "embedding_version": "mock-hash-v1",
            "simulation": True,
            "documents": results,
        }

        evidence_dir = ROOT_DIR / "evidence"

        evidence_dir.mkdir(
            parents=True,
            exist_ok=True,
        )

        evidence_file = (
            evidence_dir
            / "batch02_knowledge_ingestion.json"
        )

        evidence_file.write_text(
            json.dumps(summary, indent=2),
            encoding="utf-8",
        )

        print("\nINGESTION SUMMARY")
        print(json.dumps(summary, indent=2))

        print(
            f"\nEvidence created: {evidence_file}"
        )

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