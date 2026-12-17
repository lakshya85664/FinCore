
# FinCore REST API Reference

## 1. Base URLs

Local gateway:

    http://localhost:8082

HTTPS demonstration:

    https://quartered-justifier-alone.ngrok-free.dev

The remote demonstration requires authorized Google OAuth access.

## 2. Authentication

Protected endpoints require:

    Authorization: Bearer ACCESS_TOKEN

JSON requests use:

    Content-Type: application/json

Idempotent financial mutations additionally require:

    Idempotency-Key: UNIQUE_REQUEST_KEY

Reuse the same key and payload when retrying the same logical operation.

## 3. Authentication Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| POST | /api/v1/auth/register | Register customer |
| POST | /api/v1/auth/login | Create MFA challenge |
| POST | /api/v1/auth/verify-mfa | Verify MFA internally |
| POST | /api/v1/auth/refresh | Rotate refresh token internally |
| POST | /api/v1/auth/logout | Revoke session |
| GET | /api/v1/auth/me | Current user profile |

The Next.js session routes mediate browser MFA verification and refresh operations.

Direct upstream MFA and refresh endpoints are blocked by the gateway.

## 4. Wallet and Beneficiary Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /api/v1/wallets | List owned wallets |
| POST | /api/v1/wallets | Create wallet |
| GET | /api/v1/beneficiaries | List beneficiaries |
| POST | /api/v1/beneficiaries | Create beneficiary |
| GET | /api/v1/wallets/{id}/statement | Wallet statement |

## 5. Transaction Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| POST | /api/v1/transfers | Atomic fund transfer |
| GET | /api/v1/transactions | Transaction history |
| POST | /api/v1/transactions/{id}/refund | Compensating refund |
| POST | /api/v1/transactions/{id}/reversal | Compensating reversal |

Transfers require customer authorization and password confirmation.

Refunds and reversals require finance_admin or platform_admin authorization.

Amounts use integer minor units.

100 minor units represent INR 1.00.

## 6. Payment Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| POST | /api/v1/payments/intents | Create payment intent |
| GET | /api/v1/payments/intents | List payment intents |
| GET | /api/v1/payments/intents/{id} | Payment details |
| POST | /webhooks/{provider} | Signed provider event |

Payment creation requires an idempotency key.

Webhook signatures must be verified before event processing.

The webhook is a direct API route. Public gateway exposure has not been verified.

## 7. Disputes and Notifications

| Method | Endpoint | Purpose |
|---|---|---|
| POST | /api/v1/disputes | Open dispute |
| GET | /api/v1/disputes | List authorized disputes |
| PATCH | /api/v1/disputes/{id} | Update dispute |
| GET | /api/v1/notifications | List notifications |

Dispute updates require support_agent or platform_admin authorization.

## 8. Operations Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /api/v1/operations/summary | Operations summary |
| GET | /api/v1/operations/audit | Audit events |
| GET | /api/v1/operations/payment-reconciliation | Reconciliation runs |
| GET | /api/v1/operations/payment-reconciliation/{id}/findings | Reconciliation findings |
| GET | /api/v1/operations/notification-summary | Notification summary |

Operations access is restricted by role and tenant.

Audit access requires finance_admin or platform_admin.

## 9. AI Assistant

POST /api/v1/assistant/chat

Example request:

```json
{
  "question": "What is the dispute resolution policy?"
}
```

Question length: 3 to 2000 characters.

Rate limit: 20 requests per minute per authenticated user.

Responses contain answer, status, citations, correlation ID, provider metadata, prompt version, latency, token usage and safety indicators.

## 10. Supervised Agent Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| POST | /api/v1/agents/runs | Create workflow |
| GET | /api/v1/agents/runs/{id} | Inspect workflow |
| POST | /api/v1/agents/runs/{id}/resume | Resume planning |
| POST | /api/v1/agents/runs/{id}/review | Human approval or rejection |
| POST | /api/v1/agents/runs/{id}/execute | Execute approved refund |

Example workflow creation:

```json
{
  "transactionId": "TRANSACTION_UUID",
  "maxSteps": 5
}
```

Example review:

```json
{
  "decision": "approved",
  "confirmationPassword": "YOUR_PASSWORD"
}
```

Review and execution require finance_admin or platform_admin.

Workflow owners cannot approve their own requests.

## 11. Health Endpoints

| Method | Endpoint |
|---|---|
| GET | /gateway/health |
| GET | /gateway/ready |

## 12. Response Format

Typical successful response:

```json
{
  "success": true,
  "data": {}
}
```

## 13. HTTP Status Codes

| Code | Meaning |
|---|---|
| 200 | Successful operation |
| 201 | Resource created |
| 202 | Event accepted |
| 400 | Invalid request |
| 401 | Authentication required |
| 403 | Access forbidden |
| 404 | Resource unavailable |
| 409 | Conflict |
| 429 | Rate limit exceeded |
| 503 | Dependency unavailable |

## 14. Pagination

Supported list endpoints use limit and offset parameters.

Default limit: 20.

Maximum limit: 100.

Default offset: 0.

## 15. API Documentation Limitations

The OpenAPI contract is source-derived.

Response schemas are generic where exhaustive models are unavailable.

The Postman collection requires locally supplied credentials and resource identifiers.

The collection has not been executed against the deployed application.
