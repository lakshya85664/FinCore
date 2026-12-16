# FinCore — Analytics and AI Engineering

## 1. Overview

Batch 02 implements financial analytics, secure knowledge
retrieval, a grounded financial assistant, and persistent
financial agent workflows.

All financial operations use synthetic data and simulated
funds. The AI system provides decision support and cannot
independently authorize financial mutations.

## 2. Architecture

```mermaid
flowchart TD
    Client[Client Application]
    API[Express API Gateway]
    Auth[JWT and Session Authorization]
    Agent[Persistent Agent Orchestrator]
    Analytics[FastAPI Analytics Service]
    Knowledge[Secure Knowledge Retrieval]
    Provider[Configurable AI Provider]
    Approval[Human Approval Gate]
    Ledger[Atomic Ledger Engine]
    DB[(PostgreSQL and pgvector)]

    Client --> API
    API --> Auth
    Auth --> Analytics
    Auth --> Agent
    Analytics --> Knowledge
    Knowledge --> DB
    Analytics --> Provider
    Agent --> Analytics
    Agent --> Approval
    Approval --> Ledger
    Ledger --> DB
    Agent --> DB
```

## 3. Financial Analytics

Implemented capabilities:

- Decimal-based financial calculations.
- Configurable transaction fees.
- Interest calculations.
- Financial statement generation.
- Settlement reconciliation.
- Synthetic risk scoring.
- Individual settlement mismatch detection.
- Typed request and response validation.
- Internal service authentication.

Financial risk scores are decision-support indicators,
not proof of fraud.

## 4. Knowledge Engineering

The knowledge pipeline supports:

- Document normalization.
- Content hashing and deduplication.
- Overlapping document chunks.
- Deterministic 384-dimensional embeddings.
- PostgreSQL pgvector similarity search.
- Tenant-aware retrieval.
- Role-based document access.
- Document versioning and reindexing.
- Document revocation.
- Retention-aware retrieval.
- Partial batch failure handling.

The initial dataset contains eight synthetic financial
policy documents.

The default embedding implementation uses deterministic
feature hashing rather than a pretrained semantic model.

## 5. Financial AI Assistant

The assistant implements:

- Versioned system prompts.
- Configurable mock and OpenAI-compatible providers.
- Structured model output validation.
- Authorized knowledge retrieval.
- Source citations.
- Request correlation identifiers.
- Provider timeout and retry handling.
- Bounded concurrency.
- Output token limits.
- Token usage estimation and reporting.
- Prompt injection detection.
- Credential disclosure prevention.
- Financial action refusal.
- Deterministic fallback responses.
- Feature flag controls.
- Persistent AI request audit records.

The default provider is mock mode, which enables
repeatable testing without paid API dependencies.

External provider behavior is tested using mocked HTTP
responses. Live provider execution has not been verified.

## 6. Financial Agent Engineering

Financial agent workflows implement:

- Typed tool definitions.
- Read-only transaction inspection.
- Refund proposal generation.
- Bounded execution steps.
- Persistent workflow checkpoints.
- Human approval and rejection.
- Reviewer role validation.
- Password confirmation.
- Prevention of reviewer self-approval.
- Idempotent workflow creation.
- Idempotent financial execution.
- Planner outage recovery.
- Transactional rollback.
- Persistent audit events.

Financial mutations are executed exclusively through
the authorized Express ledger engine.

## 7. Workflow Lifecycle

```mermaid
stateDiagram-v2
    [*] --> created
    created --> awaiting_approval
    created --> failed
    awaiting_approval --> approved
    awaiting_approval --> rejected
    approved --> completed
    approved --> approved: Recoverable execution failure
    completed --> [*]
    rejected --> [*]
    failed --> [*]
```

A planner outage preserves the created checkpoint,
allowing the workflow to resume later.

An execution failure caused by insufficient funds
preserves the approved checkpoint without posting
partial ledger entries.

## 8. API Contracts

### Internal FastAPI endpoints

- POST /v1/analytics/fees
- POST /v1/analytics/interest
- POST /v1/analytics/statements
- POST /v1/analytics/reconciliation
- POST /v1/analytics/risk
- POST /v1/knowledge/ingest
- POST /v1/knowledge/ingest/batch
- POST /v1/knowledge/search
- POST /v1/knowledge/revoke
- POST /v1/assistant/chat
- GET /v1/agents/tools
- POST /v1/agents/plan

Internal endpoints require service authentication.

### Public Express endpoints

- POST /api/v1/assistant/chat
- POST /api/v1/agents/runs
- GET /api/v1/agents/runs/:id
- POST /api/v1/agents/runs/:id/resume
- POST /api/v1/agents/runs/:id/review
- POST /api/v1/agents/runs/:id/execute

Public endpoints require authenticated sessions and
appropriate resource-level authorization.

## 9. Security Controls

| Control | Implementation |
|---|---|
| Authentication | JWT and persistent sessions |
| Session revocation | Database-backed validation |
| Tenant isolation | Tenant-scoped queries |
| Authorization | Role and resource checks |
| Internal authentication | Service token |
| Prompt safety | Input and document screening |
| Output safety | Schema and content validation |
| Financial execution | Human approval |
| Sensitive actions | Password confirmation |
| Duplicate prevention | Idempotency and database constraints |
| Auditability | Persistent audit records |

## 10. Verified Test Results

Verification date: 16 December 2026.

| Test category | Passed | Failed |
|---|---:|---:|
| Python regression | 139 | 0 |
| Financial backend | 17 | 0 |
| Agent integration | 22 | 0 |
| Authenticated gateway smoke tests | 8 | 0 |
| Total | 186 | 0 |

TypeScript compilation: successful.

All backend health and readiness checks passed.

## 11. Database Verification

Persisted agent runs: 80.

- Awaiting approval: 40
- Approved: 12
- Completed: 20
- Failed: 4
- Rejected: 4

Persisted approval records: 76.

- Pending: 40
- Approved: 32
- Rejected: 4

Duplicate refunds or reversals: 0.

Global ledger difference: 0 minor currency units.

These records include repeated synthetic integration
test executions and intentional failure scenarios.

## 12. Evidence

Evidence files are stored in the root evidence directory.

Key artifacts:

- batch02_analytics_tests.txt
- batch02_financial_benchmark.json
- batch02_knowledge_tests.txt
- batch02_secure_retrieval.json
- batch02_ai_assistant_tests.txt
- batch02_ai_assistant_demo.json
- batch02_ai_request_audit.txt
- batch02_ai_schema_migration.txt
- batch02_authenticated_gateway.json
- batch02_authenticated_gateway_tests.txt
- batch02_agent_workflow_tests.txt
- batch02_final_backend_regression.txt
- batch02_agent_database_verification.txt

## 13. Known Limitations and Remaining Work

- All financial funds and risk scenarios are simulated.
- Mock AI is the default provider.
- Live external AI provider verification remains pending.
- Embeddings use deterministic feature hashing.
- Prompt screening is not a comprehensive security boundary.
- Citation validation does not guarantee full claim entailment.
- Distributed rate limiting remains pending.
- Persistent ingestion recovery requires further enhancement.
- Physical deletion of expired knowledge requires a cleanup job.
- Disposable CI test databases remain pending.
- Assistant streaming, cancellation, history and feedback
  remain part of subsequent implementation.
- Production monitoring and deployment hardening remain pending.

## 14. Conclusion

Batch 02 establishes the financial analytics and AI
engineering foundation of FinCore.

Verified agent workflows demonstrate persistent recovery,
human supervision, atomic execution, duplicate prevention,
tenant isolation and balanced financial ledger operations.