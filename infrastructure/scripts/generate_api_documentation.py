
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DOCS = ROOT / "docs"
POSTMAN = ROOT / "postman"

DOCS.mkdir(exist_ok=True)
POSTMAN.mkdir(exist_ok=True)

BASE = "/api/v1"

UUID = {"type": "string", "format": "uuid"}
STRING = {"type": "string"}
PASSWORD = {
    "type": "string",
    "minLength": 1,
    "maxLength": 72,
}
EMAIL = {"type": "string", "format": "email"}
AMOUNT = {"type": "integer", "minimum": 1}

REVIEWERS = "finance_admin, platform_admin"
OPERATIONS = (
    "operations_analyst, finance_admin, platform_admin"
)

spec = {
    "openapi": "3.0.3",
    "info": {
        "title": "FinCore REST API",
        "version": "1.0.0",
        "description": (
            "Financial simulation API. "
            "Source-derived request contracts with generic "
            "response schemas. Internal routes are not "
            "necessarily accessible through the gateway."
        ),
    },
    "servers": [
        {"url": "http://localhost:8082"}
    ],
    "security": [{"bearerAuth": []}],
    "paths": {},
    "components": {
        "securitySchemes": {
            "bearerAuth": {
                "type": "http",
                "scheme": "bearer",
                "bearerFormat": "JWT",
            }
        },
        "schemas": {
            "Success": {
                "type": "object",
                "properties": {
                    "success": {"type": "boolean"},
                    "data": {},
                    "pagination": {"type": "object"},
                },
            }
        },
    },
}

collection = {
    "info": {
        "name": "FinCore API Assessment",
        "description": (
            "Use an authorized local access token. "
            "Mutating requests require synthetic resources "
            "and appropriate roles. Do not run the entire "
            "collection against an active demonstration database."
        ),
        "schema": (
            "https://schema.getpostman.com/json/"
            "collection/v2.1.0/collection.json"
        ),
    },
    "auth": {
        "type": "bearer",
        "bearer": [
            {
                "key": "token",
                "value": "{{accessToken}}",
                "type": "string",
            }
        ],
    },
    "variable": [
        {"key": key, "value": value}
        for key, value in {
            "baseUrl": "http://localhost:8082",
            "accessToken": "",
            "email": "alice@fincore.test",
            "password": "",
            "confirmationPassword": "",
            "fullName": "Demo User",
            "walletId": "",
            "sourceWalletId": "",
            "destinationWalletId": "",
            "transactionId": "",
            "resourceId": "",
            "challengeId": "",
            "code": "",
            "refreshToken": "",
            "idempotencyKey": "fincore-demo-request-001",
            "provider": "mock",
        }.items()
    ],
    "item": [],
}

folders = {}


def example_value(name, schema):
    if name in {
        "email",
        "password",
        "confirmationPassword",
        "fullName",
        "walletId",
        "sourceWalletId",
        "destinationWalletId",
        "transactionId",
        "challengeId",
        "code",
        "refreshToken",
    }:
        return "{{" + name + "}}"

    if name == "question":
        return "What is the dispute resolution policy?"

    if name == "reason":
        return "Synthetic assessment dispute"

    if name == "resolution":
        return "Reviewed during assessment"

    if name == "name":
        return "Assessment Wallet"

    if name == "nickname":
        return "Demo Beneficiary"

    if "enum" in schema:
        return schema["enum"][0]

    if "default" in schema:
        return schema["default"]

    if schema.get("type") == "integer":
        return 100

    if schema.get("format") == "uuid":
        return "{{resourceId}}"

    return "example"


def add(
    group,
    method,
    path,
    title,
    access="authenticated",
    body=None,
    required=None,
    status=200,
    idem=False,
    pagination=False,
    internal=False,
    extra_parameters=None,
):
    method = method.lower()

    operation = {
        "summary": title,
        "tags": [group],
        "description": "Access: " + access,
        "responses": {
            str(status): {
                "description": "Successful operation",
                "content": {
                    "application/json": {
                        "schema": {
                            "$ref": (
                                "#/components/schemas/Success"
                            )
                        }
                    }
                },
            },
            "400": {"description": "Invalid request"},
            "401": {"description": "Authentication required"},
            "403": {"description": "Forbidden"},
            "404": {"description": "Resource unavailable"},
            "409": {"description": "Conflict"},
            "429": {"description": "Rate limited"},
            "503": {"description": "Service unavailable"},
        },
    }

    if access == "public":
        operation["security"] = []

    if internal:
        operation["description"] += (
            ". Direct/internal route; gateway access "
            "may be blocked or unavailable."
        )

    parameters = []

    for parameter in re.findall(r"\{([^}]+)\}", path):
        schema = UUID

        if parameter == "provider":
            schema = {
                "type": "string",
                "enum": ["mock", "stripe"],
            }

        parameters.append({
            "name": parameter,
            "in": "path",
            "required": True,
            "schema": schema,
        })

    if idem:
        parameters.append({
            "name": "Idempotency-Key",
            "in": "header",
            "required": True,
            "schema": {
                "type": "string",
                "minLength": 8,
                "maxLength": 150,
            },
        })

    if pagination:
        parameters.extend([
            {
                "name": "limit",
                "in": "query",
                "schema": {
                    "type": "integer",
                    "minimum": 1,
                    "maximum": 100,
                    "default": 20,
                },
            },
            {
                "name": "offset",
                "in": "query",
                "schema": {
                    "type": "integer",
                    "minimum": 0,
                    "default": 0,
                },
            },
        ])

    if extra_parameters:
        parameters.extend(extra_parameters)

    if parameters:
        operation["parameters"] = parameters

    if body is not None:
        operation["requestBody"] = {
            "required": True,
            "content": {
                "application/json": {
                    "schema": {
                        "type": "object",
                        "properties": body,
                        "required": (
                            list(body)
                            if required is None
                            else required
                        ),
                    }
                }
            },
        }

    spec["paths"].setdefault(path, {})[method] = operation

    # Internal routes are documented but not included
    # as executable gateway requests.
    if internal:
        return

    postman_path = path.replace(
        "{id}", "{{resourceId}}"
    ).replace(
        "{provider}", "{{provider}}"
    )

    url = "{{baseUrl}}" + postman_path

    if pagination:
        url += "?limit=20&offset=0"

    headers = []

    if body is not None:
        headers.append({
            "key": "Content-Type",
            "value": "application/json",
        })

    if idem:
        headers.append({
            "key": "Idempotency-Key",
            "value": "{{idempotencyKey}}",
        })

    request = {
        "method": method.upper(),
        "header": headers,
        "url": url,
        "description": "Required access: " + access,
    }

    if access == "public":
        request["auth"] = {"type": "noauth"}

    if body is not None:
        request["body"] = {
            "mode": "raw",
            "raw": json.dumps(
                {
                    name: example_value(name, schema)
                    for name, schema in body.items()
                },
                indent=2,
            ),
            "options": {
                "raw": {"language": "json"}
            },
        }

    item = {
        "name": title,
        "request": request,
        "response": [],
        "event": [
            {
                "listen": "test",
                "script": {
                    "type": "text/javascript",
                    "exec": [
                        'pm.test("Expected success status", function () {',
                        f"    pm.expect(pm.response.code).to.eql({status});",
                        "});",
                    ],
                },
            }
        ],
    }

    if group not in folders:
        folders[group] = {
            "name": group,
            "item": [],
        }

    folders[group]["item"].append(item)


# Authentication

add(
    "Authentication", "POST",
    BASE + "/auth/register",
    "Register customer", "public",
    {
        "email": EMAIL,
        "password": {
            "type": "string",
            "minLength": 10,
            "maxLength": 72,
        },
        "fullName": STRING,
    },
    status=201,
)

add(
    "Authentication", "POST",
    BASE + "/auth/login",
    "Login and create MFA challenge", "public",
    {"email": EMAIL, "password": PASSWORD},
)

add(
    "Authentication", "POST",
    BASE + "/auth/verify-mfa",
    "Verify MFA internally", "public",
    {
        "challengeId": UUID,
        "code": {
            "type": "string",
            "pattern": "^[0-9]{6}$",
        },
    },
    internal=True,
)

add(
    "Authentication", "POST",
    BASE + "/auth/refresh",
    "Rotate refresh token internally", "public",
    {"refreshToken": STRING},
    internal=True,
)

add(
    "Authentication", "POST",
    BASE + "/auth/logout",
    "Revoke session",
)

add(
    "Authentication", "GET",
    BASE + "/auth/me",
    "Get current profile",
)

# Wallets

add(
    "Wallets", "GET",
    BASE + "/wallets",
    "List wallets",
)

add(
    "Wallets", "POST",
    BASE + "/wallets",
    "Create wallet", "customer",
    {"name": STRING},
    status=201,
)

add(
    "Wallets", "GET",
    BASE + "/wallets/{id}/statement",
    "Get wallet statement",
    pagination=True,
)

# Beneficiaries

add(
    "Beneficiaries", "GET",
    BASE + "/beneficiaries",
    "List beneficiaries",
)

add(
    "Beneficiaries", "POST",
    BASE + "/beneficiaries",
    "Create beneficiary", "customer",
    {"walletId": UUID, "nickname": STRING},
    status=201,
)

# Financial transactions

add(
    "Transactions", "POST",
    BASE + "/transfers",
    "Create atomic transfer", "customer",
    {
        "sourceWalletId": UUID,
        "destinationWalletId": UUID,
        "amountMinor": {
            "type": "integer",
            "minimum": 1,
            "maximum": 10000000000,
        },
        "confirmationPassword": PASSWORD,
    },
    status=201,
    idem=True,
)

add(
    "Transactions", "GET",
    BASE + "/transactions",
    "List transactions",
    pagination=True,
)

for action in ["refund", "reversal"]:
    add(
        "Transactions", "POST",
        BASE + "/transactions/{id}/" + action,
        "Create " + action,
        REVIEWERS,
        {"confirmationPassword": PASSWORD},
        status=201,
        idem=True,
    )

# Payments

add(
    "Payments", "POST",
    BASE + "/payments/intents",
    "Create payment intent", "customer",
    {
        "walletId": UUID,
        "amountMinor": AMOUNT,
    },
    status=201,
    idem=True,
)

add(
    "Payments", "GET",
    BASE + "/payments/intents",
    "List payment intents",
    pagination=True,
)

add(
    "Payments", "GET",
    BASE + "/payments/intents/{id}",
    "Get payment intent",
)

add(
    "Payments", "POST",
    "/webhooks/{provider}",
    "Receive signed provider event",
    "public",
    body={},
    status=202,
    internal=True,
    extra_parameters=[
        {
            "name": "X-FinCore-Signature",
            "in": "header",
            "schema": STRING,
        },
        {
            "name": "Stripe-Signature",
            "in": "header",
            "schema": STRING,
        },
    ],
)

# Disputes

add(
    "Disputes", "POST",
    BASE + "/disputes",
    "Open dispute", "customer",
    {
        "transactionId": UUID,
        "reason": {
            "type": "string",
            "minLength": 10,
            "maxLength": 1000,
        },
    },
    status=201,
)

add(
    "Disputes", "GET",
    BASE + "/disputes",
    "List disputes",
    pagination=True,
)

add(
    "Disputes", "PATCH",
    BASE + "/disputes/{id}",
    "Update dispute",
    "support_agent, platform_admin",
    {
        "status": {
            "type": "string",
            "enum": [
                "investigating",
                "resolved",
                "rejected",
            ],
        },
        "resolution": STRING,
    },
)

# Notifications

add(
    "Notifications", "GET",
    BASE + "/notifications",
    "List notifications",
    pagination=True,
)

# Operations

add(
    "Operations", "GET",
    BASE + "/operations/summary",
    "Operations summary",
    OPERATIONS,
)

add(
    "Operations", "GET",
    BASE + "/operations/audit",
    "Audit events",
    REVIEWERS,
    pagination=True,
)

add(
    "Operations", "GET",
    BASE + "/operations/payment-reconciliation",
    "Payment reconciliation runs",
    OPERATIONS,
    pagination=True,
)

add(
    "Operations", "GET",
    BASE + "/operations/payment-reconciliation/{id}/findings",
    "Reconciliation findings",
    OPERATIONS,
    pagination=True,
)

add(
    "Operations", "GET",
    BASE + "/operations/notification-summary",
    "Notification summary",
    OPERATIONS,
)

# AI Assistant

add(
    "AI Assistant", "POST",
    BASE + "/assistant/chat",
    "Ask financial assistant",
    body={
        "question": {
            "type": "string",
            "minLength": 3,
            "maxLength": 2000,
        }
    },
)

# Supervised agents

add(
    "Supervised Agents", "POST",
    BASE + "/agents/runs",
    "Create supervised refund workflow",
    body={
        "transactionId": UUID,
        "maxSteps": {
            "type": "integer",
            "minimum": 1,
            "maximum": 10,
            "default": 5,
        },
    },
    required=["transactionId"],
    idem=True,
)

add(
    "Supervised Agents", "GET",
    BASE + "/agents/runs/{id}",
    "Inspect workflow",
)

add(
    "Supervised Agents", "POST",
    BASE + "/agents/runs/{id}/resume",
    "Resume workflow planning",
)

add(
    "Supervised Agents", "POST",
    BASE + "/agents/runs/{id}/review",
    "Review workflow",
    REVIEWERS,
    {
        "decision": {
            "type": "string",
            "enum": ["approved", "rejected"],
        },
        "confirmationPassword": PASSWORD,
    },
)

add(
    "Supervised Agents", "POST",
    BASE + "/agents/runs/{id}/execute",
    "Execute approved workflow",
    REVIEWERS,
    {"confirmationPassword": PASSWORD},
)

# Gateway health

for endpoint in ["health", "ready"]:
    path = "/gateway/" + endpoint

    add(
        "Health", "GET",
        path,
        "Gateway " + endpoint,
        "public",
    )

    spec["paths"][path]["get"]["responses"]["200"] = {
        "description": "Gateway status",
        "content": {
            "application/json": {
                "schema": {"type": "object"}
            }
        },
    }

# Provider webhooks use signature authentication.
webhook = spec["paths"]["/webhooks/{provider}"]["post"]

webhook["description"] += (
    " Requires a valid configured provider signature "
    "over the original request body."
)

webhook["responses"]["200"] = {
    "description": "Duplicate or ignored provider event"
}

webhook["responses"]["202"] = {
    "description": "Verified event accepted"
}

# Finalize Postman collection.

collection["item"] = list(folders.values())

# JSON is a valid YAML 1.2 representation.
# This avoids requiring a third-party YAML package.

openapi_path = DOCS / "openapi.yaml"
postman_path = (
    POSTMAN / "FinCore.postman_collection.json"
)

openapi_path.write_text(
    json.dumps(spec, indent=2) + "\n",
    encoding="utf-8",
)

postman_path.write_text(
    json.dumps(collection, indent=2) + "\n",
    encoding="utf-8",
)

# Verify generated documents.

loaded_spec = json.loads(
    openapi_path.read_text(encoding="utf-8")
)

loaded_collection = json.loads(
    postman_path.read_text(encoding="utf-8")
)

operation_count = sum(
    len(operations)
    for operations in loaded_spec["paths"].values()
)

request_count = sum(
    len(folder["item"])
    for folder in loaded_collection["item"]
)

assert loaded_spec["openapi"] == "3.0.3"
assert operation_count >= 30
assert request_count >= 30

print("=" * 60)
print("FINCORE API DOCUMENTATION GENERATION")
print("=" * 60)

print("Created:", openapi_path)
print("Created:", postman_path)
print("Documented paths:", len(loaded_spec["paths"]))
print("Documented operations:", operation_count)
print("Postman requests:", request_count)
print("JSON serialization validation: PASS")
print("Documentation generation: SUCCESS")
print("=" * 60)
