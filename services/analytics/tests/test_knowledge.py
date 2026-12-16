import asyncio
import sys
from datetime import (
    datetime,
    timedelta,
    timezone,
)
from uuid import uuid4

import psycopg
import pytest

from fastapi.testclient import TestClient

from app.main import app
from app.core.config import get_settings


@pytest.fixture(scope="module")
def tenants():
    settings = get_settings()

    first_id = uuid4()
    second_id = uuid4()

    with psycopg.connect(
        settings.resolved_database_url
    ) as connection:

        connection.execute(
            """
            INSERT INTO tenants (id, name)
            VALUES (%s, %s), (%s, %s)
            """,
            (
                first_id,
                f"RAG Test A {first_id}",
                second_id,
                f"RAG Test B {second_id}",
            ),
        )

    try:
        yield {
            "first": str(first_id),
            "second": str(second_id),
        }

    finally:
        with psycopg.connect(
            settings.resolved_database_url
        ) as connection:

            connection.execute(
                """
                DELETE FROM knowledge_documents
                WHERE tenant_id IN (%s, %s)
                """,
                (first_id, second_id),
            )

            connection.execute(
                """
                DELETE FROM tenants
                WHERE id IN (%s, %s)
                """,
                (first_id, second_id),
            )


@pytest.fixture(scope="module")
def client(tenants):
    backend_options = {}

    if sys.platform == "win32":
        backend_options["loop_factory"] = (
            asyncio.SelectorEventLoop
        )

    with TestClient(
        app,
        backend="asyncio",
        backend_options=backend_options,
    ) as test_client:
        yield test_client


@pytest.fixture
def headers():
    return {
        "X-Internal-Token": (
            get_settings().internal_service_token
        )
    }


def make_document(
    tenant_id,
    roles=None,
    content=None,
    retention_until=None,
):
    return {
        "tenant_id": tenant_id,
        "title": "Financial Test Policy",
        "source_reference": (
            f"test://knowledge/{uuid4()}"
        ),
        "content": content or (
            "Wallet transfers require sufficient "
            "balance and beneficiary confirmation."
        ),
        "allowed_roles": roles or ["customer"],
        "retention_until": retention_until,
    }


def search(
    client,
    headers,
    tenant_id,
    role="customer",
    query="wallet transfer balance",
):
    return client.post(
        "/v1/knowledge/search",
        headers=headers,
        json={
            "tenant_id": tenant_id,
            "role": role,
            "query": query,
            "top_k": 20,
            "minimum_score": 0.01,
        },
    )


def test_ingestion(client, headers, tenants):
    document = make_document(tenants["first"])

    response = client.post(
        "/v1/knowledge/ingest",
        headers=headers,
        json=document,
    )

    assert response.status_code == 200
    assert response.json()["status"] == "created"
    assert response.json()["chunk_count"] == 1


def test_duplicate_ingestion(client, headers, tenants):
    document = make_document(tenants["first"])

    first = client.post(
        "/v1/knowledge/ingest",
        headers=headers,
        json=document,
    ).json()

    second = client.post(
        "/v1/knowledge/ingest",
        headers=headers,
        json=document,
    ).json()

    assert second["status"] == "duplicate"
    assert first["document_id"] == second["document_id"]


def test_document_update(client, headers, tenants):
    document = make_document(tenants["first"])

    first = client.post(
        "/v1/knowledge/ingest",
        headers=headers,
        json=document,
    ).json()

    document["content"] = (
        "Updated financial wallet transfer "
        "confirmation and settlement policy."
    )

    second = client.post(
        "/v1/knowledge/ingest",
        headers=headers,
        json=document,
    ).json()

    assert second["status"] == "updated"
    assert first["document_id"] == second["document_id"]
    assert first["content_hash"] != second["content_hash"]


def test_similarity_retrieval(client, headers, tenants):
    document = make_document(
        tenants["first"],
        content=(
            "Mortgage collateral amortization "
            "mortgage collateral amortization."
        ),
    )

    inserted = client.post(
        "/v1/knowledge/ingest",
        headers=headers,
        json=document,
    ).json()

    response = search(
        client,
        headers,
        tenants["first"],
        query="mortgage collateral amortization",
    )

    assert response.status_code == 200

    results = response.json()["results"]

    assert results
    assert (
        results[0]["document_id"]
        == inserted["document_id"]
    )


def test_tenant_isolation(client, headers, tenants):
    document = make_document(
        tenants["second"],
        content="Confidential wallet transfer balance policy.",
    )

    inserted = client.post(
        "/v1/knowledge/ingest",
        headers=headers,
        json=document,
    ).json()

    response = search(
        client,
        headers,
        tenants["first"],
    )

    assert response.status_code == 200

    ids = {
        item["document_id"]
        for item in response.json()["results"]
    }

    assert inserted["document_id"] not in ids


def test_role_isolation(client, headers, tenants):
    document = make_document(
        tenants["first"],
        roles=["finance_admin"],
    )

    inserted = client.post(
        "/v1/knowledge/ingest",
        headers=headers,
        json=document,
    ).json()

    customer = search(
        client,
        headers,
        tenants["first"],
        role="customer",
    ).json()

    finance = search(
        client,
        headers,
        tenants["first"],
        role="finance_admin",
    ).json()

    customer_ids = {
        item["document_id"]
        for item in customer["results"]
    }

    finance_ids = {
        item["document_id"]
        for item in finance["results"]
    }

    assert inserted["document_id"] not in customer_ids
    assert inserted["document_id"] in finance_ids


def test_revoked_document_excluded(
    client,
    headers,
    tenants,
):
    document = make_document(tenants["first"])

    inserted = client.post(
        "/v1/knowledge/ingest",
        headers=headers,
        json=document,
    ).json()

    response = client.post(
        "/v1/knowledge/revoke",
        headers=headers,
        json={
            "tenant_id": tenants["first"],
            "document_id": inserted["document_id"],
        },
    )

    assert response.status_code == 200

    results = search(
        client,
        headers,
        tenants["first"],
    ).json()["results"]

    assert inserted["document_id"] not in {
        item["document_id"]
        for item in results
    }


def test_revoked_document_cannot_be_reingested(
    client,
    headers,
    tenants,
):
    document = make_document(tenants["first"])

    inserted = client.post(
        "/v1/knowledge/ingest",
        headers=headers,
        json=document,
    ).json()

    client.post(
        "/v1/knowledge/revoke",
        headers=headers,
        json={
            "tenant_id": tenants["first"],
            "document_id": inserted["document_id"],
        },
    )

    response = client.post(
        "/v1/knowledge/ingest",
        headers=headers,
        json=document,
    )

    assert response.status_code == 422


def test_expired_document_excluded(
    client,
    headers,
    tenants,
):
    expired = (
        datetime.now(timezone.utc)
        - timedelta(days=1)
    ).isoformat()

    document = make_document(
        tenants["first"],
        retention_until=expired,
    )

    inserted = client.post(
        "/v1/knowledge/ingest",
        headers=headers,
        json=document,
    ).json()

    results = search(
        client,
        headers,
        tenants["first"],
    ).json()["results"]

    assert inserted["document_id"] not in {
        item["document_id"]
        for item in results
    }


def test_cross_tenant_revocation_denied(
    client,
    headers,
    tenants,
):
    document = make_document(tenants["second"])

    inserted = client.post(
        "/v1/knowledge/ingest",
        headers=headers,
        json=document,
    ).json()

    response = client.post(
        "/v1/knowledge/revoke",
        headers=headers,
        json={
            "tenant_id": tenants["first"],
            "document_id": inserted["document_id"],
        },
    )

    assert response.status_code == 404


def test_missing_internal_token(client, tenants):
    response = client.post(
        "/v1/knowledge/search",
        json={
            "tenant_id": tenants["first"],
            "role": "customer",
            "query": "wallet transfer",
        },
    )

    assert response.status_code == 401


def test_invalid_role(client, headers, tenants):
    response = search(
        client,
        headers,
        tenants["first"],
        role="super_admin",
    )

    assert response.status_code == 422


def test_empty_document_rejected(
    client,
    headers,
    tenants,
):
    document = make_document(tenants["first"])

    document["content"] = "   "

    response = client.post(
        "/v1/knowledge/ingest",
        headers=headers,
        json=document,
    )

    assert response.status_code == 422


def test_source_citation(client, headers, tenants):
    document = make_document(
        tenants["first"],
        content=(
            "Insurance premium underwriting "
            "insurance premium underwriting."
        ),
    )

    inserted = client.post(
        "/v1/knowledge/ingest",
        headers=headers,
        json=document,
    ).json()

    response = search(
        client,
        headers,
        tenants["first"],
        query="insurance premium underwriting",
    )

    results = response.json()["results"]

    match = next(
        result
        for result in results
        if result["document_id"]
        == inserted["document_id"]
    )

    assert (
        match["source_reference"]
        == document["source_reference"]
    )

    assert match["chunk_id"]
    assert match["embedding_version"] == "mock-hash-v1"


def test_batch_partial_failure(
    client,
    headers,
    tenants,
):
    valid = make_document(tenants["first"])

    invalid = make_document(
        tenants["first"],
        content="the and the and the and",
    )

    response = client.post(
        "/v1/knowledge/ingest/batch",
        headers=headers,
        json={
            "documents": [valid, invalid]
        },
    )

    assert response.status_code == 200

    result = response.json()

    assert result["total"] == 2
    assert result["successful"] == 1
    assert result["failed"] == 1


def test_metadata_permissions_update(
    client,
    headers,
    tenants,
):
    document = make_document(tenants["first"])

    first = client.post(
        "/v1/knowledge/ingest",
        headers=headers,
        json=document,
    ).json()

    document["allowed_roles"] = ["finance_admin"]

    second = client.post(
        "/v1/knowledge/ingest",
        headers=headers,
        json=document,
    ).json()

    assert second["status"] == "updated"

    results = search(
        client,
        headers,
        tenants["first"],
    ).json()["results"]

    assert first["document_id"] not in {
        item["document_id"]
        for item in results
    }