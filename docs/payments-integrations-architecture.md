# FinCore — Payments and External Integrations Architecture

## 1. Overview

Batch 03 extends FinCore with asynchronous payment processing, provider adapters, signed webhooks, durable event persistence, Redis-backed job processing, atomic settlements, customer notifications and financial reconciliation.

The implementation is designed for a simulated financial environment. No real customer funds are processed.

## 2. Technology Stack

| Component | Technology |
|---|---|
| REST API | Express and TypeScript |
| Database | PostgreSQL 16 |
| Queue infrastructure | Redis 7 and BullMQ |
| Redis client | ioredis |
| Payment providers | Mock and Stripe test-mode adapter |
| Notification providers | Mock, SMTP and Twilio adapters |
| Automated testing | Vitest and Supertest |
| Runtime | Node.js 24 |
| Financial accounting | Integer minor units and double-entry ledger |

## 3. High-Level Architecture

```mermaid
flowchart TD
    A[Authenticated Client] --> B[Express Payment API]
    B --> C[Payment Provider Adapter]
    C --> D[Signed Webhook Gateway]
    D --> E[Provider Event Store]
    D --> F[Transactional Outbox]
    F --> G[Outbox Dispatcher]
    G --> H[Redis BullMQ]
    H --> I[Settlement Worker]
    I --> J[PostgreSQL Transaction]
    J --> K[Wallet Balances]
    J --> L[Double Entry Ledger]
    J --> M[Settlement Records]
    J --> N[Notification Events]
    N --> O[Notification Worker]
    O --> P[Email and SMS Providers]
    E --> Q[Reconciliation Service]
    M --> Q
    L --> Q
    Q --> R[Reconciliation Findings]
    R --> S[Authorized Operations Review]
```

## 4. Payment Intent Lifecycle

Payment creation requires an authenticated customer, an authorized wallet, a valid amount and an idempotency key.

The service reserves the payment intent before contacting the configured payment provider. Repeated requests with identical parameters return the existing payment intent. Conflicting requests using the same idempotency key are rejected.

Creating a payment intent does not credit the customer wallet.

Supported payment states include:

- creating
- pending
- processing
- succeeded
- failed
- expired
- cancelled

Successful funding occurs only after verified provider events are processed by the settlement service.

## 5. Payment Provider Abstraction

The payment provider abstraction separates application logic from external payment services.

The mock provider generates deterministic payment references and supports signed synthetic webhook events.

The Stripe adapter supports test-mode configuration, provider-side idempotency and webhook verification. Live-mode payment processing is prohibited by the simulation configuration.

The mock provider is the verified default implementation. External Stripe test-mode connectivity remains an outstanding validation requirement.

## 6. Webhook Security and Idempotency

Webhook processing includes:

- Raw request body handling.
- Provider signature verification.
- Timestamp tolerance validation.
- Structured event validation.
- Provider identity validation.
- Payment reference validation.
- Duplicate event detection.
- Conflicting payload detection.
- Durable database persistence.

Provider events and their corresponding outbox records are persisted transactionally.

Repeated webhook delivery does not create additional financial credits.

## 7. Durable Outbox and Queue Processing

PostgreSQL provides the durable source of truth for payment events.

The outbox dispatcher publishes settlement jobs to Redis using BullMQ. Stable job identifiers support deduplication.

The payment worker processes jobs asynchronously with configurable concurrency, bounded retry attempts and backoff.

Queue monitoring, outage recovery and administrative retry scripts support operational recovery.

A temporary Redis outage must not cause an accepted payment event to disappear from the durable database.

The settlement service remains idempotent because queue delivery alone cannot guarantee exactly-once execution.

## 8. Atomic Financial Settlement

Successful settlement performs financial validation before updating balances.

Validation includes:

- Payment identity.
- Provider reference.
- Expected amount.
- Currency.
- Payment state.
- Wallet eligibility.
- Existing settlement detection.

Financial posting, wallet updates, ledger entries and settlement records are committed within a database transaction.

Database uniqueness constraints and transaction-level locking prevent duplicate settlements.

All monetary values are represented in integer minor units.

A successful financial posting produces matching debit and credit ledger entries.

## 9. Notification Processing

Notification events are persisted for payment outcomes, including:

- payment.succeeded
- payment.failed
- payment.review_required

The notification subsystem supports email and SMS channels.

Notification idempotency keys prevent duplicate event creation. Delivery processing supports concurrent claim protection, persistent retry state and retry exhaustion.

The mock provider returns deterministic simulated delivery references.

SMTP and Twilio adapters are included for external integration, but actual external delivery has not yet been verified.

Notification failure does not reverse a successfully committed financial transaction.

## 10. Reconciliation

The reconciliation service compares payment records, settlement records, provider events and relevant financial evidence.

Reconciliation findings include:

- PROVIDER_EVENT_REVIEW_REQUIRED
- SETTLEMENT_MISMATCH
- MISSING_SUCCESSFUL_SETTLEMENT

Reconciliation runs persist their status, inspected payment counts and exception counts.

Reconciliation does not automatically modify wallet balances or repair financial discrepancies.

Exceptions are retained for authorized operational review.

## 11. Authentication and Authorization

Customer payment resources are restricted by authenticated user and tenant ownership.

Operations reconciliation endpoints require authorized staff roles.

Cross-tenant reconciliation access does not disclose another tenant's findings.

Notification endpoints enforce customer ownership or appropriate operations permissions.

Sensitive credentials are supplied through environment configuration and excluded from Git.

Dedicated least-privilege settlement service identity hardening remains a tracked production-readiness requirement.

## 12. API Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| POST | /api/v1/payments/intents | Create payment intent |
| GET | /api/v1/payments/intents | List customer payment intents |
| GET | /api/v1/payments/intents/:id | Retrieve payment intent |
| POST | /api/v1/webhooks/:provider | Receive signed provider event |
| GET | /api/v1/notifications | List customer notifications |
| GET | /api/v1/operations/payment-reconciliation | List reconciliation runs |
| GET | /api/v1/operations/payment-reconciliation/:id/findings | Retrieve reconciliation findings |
| GET | /api/v1/operations/notification-summary | Retrieve notification summary |

Complete request and response schemas will be included in the final OpenAPI documentation.

## 13. Database Migrations

Batch 03 introduces the following migrations:

- 004_payment_processing.sql
- 005_payment_settlement.sql
- 006_notifications_reconciliation.sql

These migrations extend payment intents, provider events, settlements, notification records, reconciliation records and the durable payment outbox.

## 14. Running the Workers

From services/api:

```cmd
npm run build
```

Payment worker:

```cmd
npm run worker
```

Notification worker:

```cmd
npm run worker:notifications
```

Continuous reconciliation worker:

```cmd
npm run worker:reconciliation
```

One-time reconciliation:

```cmd
npm run reconcile
```

Redis and PostgreSQL must be available before running the integrated services.

## 15. Automated Testing

The final TypeScript regression suite contains:

| Test suite | Passing tests |
|---|---:|
| Financial integration | 17 |
| Persistent agent workflows | 22 |
| Payment providers | 18 |
| Notification providers | 12 |
| Payment operations integration | 18 |
| Total | 87 |

Additional payment lifecycle and queue recovery scenarios validate synchronous settlement, asynchronous settlement and Redis outage handling.

Run the complete backend regression:

```cmd
npm test
```

Run targeted payment operations tests with the notification worker temporarily stopped:

```cmd
npx vitest run tests\payment-operations.test.ts
```

Run the asynchronous payment lifecycle with the payment worker running:

```cmd
npx tsx scripts\payment_lifecycle_smoke.ts --async
```

Tests must use an isolated development or test environment with synthetic data and mock providers.

## 16. Verified Results

The Batch 03 verification checkpoint recorded:

- TypeScript compilation: successful.
- Backend regression: 87 of 87 tests passed.
- Payment operations integration: 18 of 18 tests passed.
- Asynchronous payment lifecycle: 20 of 20 checks passed.
- Production dependency audit: zero reported vulnerabilities.
- Duplicate settlement groups: zero.
- Global ledger difference: zero minor units.
- Simulated email deliveries: 11.
- Simulated SMS deliveries: 12.
- Intentional notification failures: 4.
- Provider events processed: 11.
- Provider events ignored: 10.
- Provider events requiring review: 5.

These database counts are development snapshots containing retained synthetic test fixtures.

## 17. Evidence Artifacts

The evidence directory contains the following Batch 03 verification files:

### Payment processing

- batch03_payment_build.txt
- batch03_payment_lifecycle.json
- batch03_payment_lifecycle_tests.txt
- batch03_payment_regression.txt
- batch03_payment_schema.txt
- batch03_provider_tests.txt
- batch03_settlement_regression.txt
- batch03_settlement_verification.txt

### Asynchronous processing

- batch03_async_payment_lifecycle.json
- batch03_async_payment_tests.txt
- batch03_queue_metrics.txt
- batch03_queue_outage_tests.txt
- batch03_worker_build.txt
- batch03_worker_regression.txt

### Notifications and reconciliation

- batch03_notification_build.txt
- batch03_notification_delivery.txt
- batch03_notification_provider_tests.txt
- batch03_notification_regression.txt
- batch03_reconciliation_findings.txt
- batch03_reconciliation_runs.txt
- batch03_payment_operations_tests.txt

### Final verification

- batch03_final_backend_regression.txt
- batch03_final_build.txt
- batch03_production_audit.txt

## 18. Production Limitations and Follow-Up

FinCore remains a simulated financial engineering project.

Outstanding production-readiness work includes:

- External Stripe sandbox verification.
- External SMTP and Twilio sandbox verification.
- Dedicated settlement service identity and least-privilege authorization.
- External notification delivery ambiguity and provider-level idempotency.
- Additional queue failure and recovery testing.
- Reconciliation retention and operational alerting.
- Distributed rate limiting.
- Secure deployment and secret management.
- Backup and restore verification.
- Complete observability and incident response validation.

Mock integration results must not be represented as successful real-world payment or notification delivery.

## 19. Conclusion

Batch 03 establishes the asynchronous payment and integration foundation for FinCore.

Verified functionality includes signed webhook processing, durable event persistence, queue-based settlement, financial idempotency, atomic ledger posting, simulated customer notifications, reconciliation and tenant-aware operational access.

The next implementation milestone is the integrated Next.js frontend.