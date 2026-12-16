import pytest
import asyncio
import sys

from fastapi.testclient import TestClient

from app.main import app
from app.core.config import get_settings


@pytest.fixture(scope="module")
def client():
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


def test_health(client):
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json()["status"] == "healthy"


def test_database_readiness(client):
    response = client.get("/ready")

    assert response.status_code == 200
    assert response.json()["database"] == "connected"


def test_missing_internal_token(client):
    response = client.post(
        "/v1/analytics/risk",
        json={"amount_minor": 10000},
    )

    assert response.status_code == 401


def test_invalid_internal_token(client):
    response = client.post(
        "/v1/analytics/risk",
        headers={"X-Internal-Token": "invalid"},
        json={"amount_minor": 10000},
    )

    assert response.status_code == 401


def test_fee_endpoint(client, headers):
    response = client.post(
        "/v1/analytics/fees",
        headers=headers,
        json={
            "amount_minor": 100000,
            "rate_percent": "2.5",
        },
    )

    assert response.status_code == 200
    assert response.json()["fee_minor"] == 2500


def test_risk_endpoint(client, headers):
    response = client.post(
        "/v1/analytics/risk",
        headers=headers,
        json={
            "amount_minor": 10000,
        },
    )

    assert response.status_code == 200
    assert response.json()["risk_level"] == "low"


def test_invalid_input(client, headers):
    response = client.post(
        "/v1/analytics/fees",
        headers=headers,
        json={
            "amount_minor": -100,
            "rate_percent": "2",
        },
    )

    assert response.status_code == 422


def test_openapi_schema(client):
    response = client.get("/openapi.json")

    assert response.status_code == 200
    assert "/v1/analytics/risk" in response.json()["paths"]