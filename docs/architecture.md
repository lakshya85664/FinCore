
# FinCore — Integrated System Architecture

## 1. Architecture Overview

FinCore follows a modular service-oriented architecture.

```mermaid
flowchart TD
    B[Browser] --> N[Nginx Gateway]
    N --> W[Next.js Frontend]
    N --> A[Express REST API]
    W --> A
    A --> P[(PostgreSQL)]
    A --> F[FastAPI Analytics and AI]
    F --> P
    A --> O[Durable Payment Outbox]
    O --> R[(Redis and BullMQ)]
    R --> S[Payment Worker]
    S --> P
    P --> T[Notification Worker]
    P --> C[Reconciliation Worker]
```

## 2. Service Responsibilities

| Service | Responsibility |
|---|---|
| Web | User interface and session management |
| API | Authentication, financial operations and authorization |
| Analytics | Calculations, risk analysis, retrieval and AI |
| PostgreSQL | Financial records and persistent workflow state |
| pgvector | Knowledge embeddings and similarity search |
| Redis | Asynchronous job processing |
| Payment Worker | Verified payment settlement |
| Notification Worker | Notification delivery |
| Reconciliation Worker | Financial mismatch detection |
| Nginx | Reverse proxy and gateway routing |

## 3. Entity Relationship Diagram

```mermaid
erDiagram
    TENANTS ||--o{ USERS : contains
    USERS ||--o{ SESSIONS : owns
    USERS ||--o{ WALLETS : owns
    USERS ||--o{ BENEFICIARIES : saves
    WALLETS ||--o{ LEDGER_ENTRIES : posts
    TRANSACTIONS ||--|{ LEDGER_ENTRIES : balances
    USERS ||--o{ PAYMENT_INTENTS : requests
    PAYMENT_INTENTS ||--o{ PROVIDER_EVENTS : receives
    PAYMENT_INTENTS ||--o{ SETTLEMENTS : reconciles
    TENANTS ||--o{ KNOWLEDGE_DOCUMENTS : owns
    KNOWLEDGE_DOCUMENTS ||--o{ KNOWLEDGE_CHUNKS : contains
    USERS ||--o{ AGENT_RUNS : starts
    AGENT_RUNS ||--o| APPROVALS : requires
```

This diagram represents conceptual relationships rather than every physical database constraint.

## 4. Financial Transaction Workflow

```mermaid
flowchart TD
    A[Transfer Request] --> B[Authentication]
    B --> C[Authorization and Validation]
    C --> D[Idempotency Check]
    D --> E[Lock Wallets]
    E --> F[Verify Available Funds]
    F --> G[Create Transaction]
    G --> H[Create Debit and Credit Entries]
    H --> I[Commit Database Transaction]
    I --> J[Return Result]
```

Failures roll back the database transaction.

Refunds and reversals create compensating ledger entries.

## 5. Payment Workflow

```mermaid
flowchart TD
    A[Payment Intent] --> B[Provider Simulation]
    B --> C[Signed Webhook]
    C --> D[Verify Signature]
    D --> E[Persist Event and Outbox]
    E --> F[BullMQ Queue]
    F --> G[Settlement Worker]
    G --> H[Atomic Ledger Posting]
    H --> I[Notification]
    H --> J[Reconciliation]
```

Durable outbox records preserve work during Redis outages.

## 6. AI Assistant Architecture

```mermaid
flowchart TD
    A[User Question] --> B[Authenticated API]
    B --> C[Safety Validation]
    C --> D[Role and Tenant Filter]
    D --> E[Vector Retrieval]
    E --> F[Versioned Prompt]
    F --> G[Model Provider]
    G --> H[Structured Validation]
    H --> I[Response and Citations]
    H --> J[Safe Fallback]
```

The default provider uses deterministic mock embeddings and extractive responses.

An optional OpenAI-compatible adapter is available but has not been live-validated.

## 7. Supervised Agent Workflow

```mermaid
flowchart TD
    A[Created] --> B[Inspect Transaction]
    B --> C[Evaluate Refund]
    C --> D{Eligible}
    D -->|No| E[Rejected]
    D -->|Yes| F[Awaiting Approval]
    F --> G{Human Review}
    G -->|Reject| E
    G -->|Approve| H[Approved]
    H --> I[Revalidate Transaction]
    I --> J[Execute Atomic Refund]
    J --> K[Completed]
```

Agent execution is bounded and checkpointed.

Financial execution requires an independent authorized reviewer and password confirmation.

## 8. Deployment Architecture

```mermaid
flowchart TD
    A[Authorized Browser] --> B[ngrok HTTPS]
    B --> C[Google OAuth]
    C --> D[Nginx Port 8082]
    D --> E[Next.js]
    D --> F[Express API]
    F --> G[Internal Services]
```

Only the gateway port is published in the isolated configuration.

Internal services share a Docker network. This is host-port isolation rather than full network segmentation.

## 9. Security Controls

- JWT access tokens
- Rotating refresh tokens
- HttpOnly refresh cookies
- Simulated MFA
- Role-based authorization
- Tenant and resource isolation
- Password confirmation
- Input validation
- Signed provider webhooks
- Request rate limiting
- Audit logging
- Non-root application containers

## 10. Architecture Limitations

The current deployment is a restricted local-hosted HTTPS demonstration.

The agent uses a typed internal tool registry rather than a verified MCP deployment.

Production infrastructure, live provider testing and continuous monitoring require further implementation.
