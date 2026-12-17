
# FinCore — Financial Intelligence Platform

## Technical Skills Evaluation — Project 02

- Developer: Lakshya Paliwal
- Project: FinCore
- Version: 1.0.0
- Date: December 2026
- Environment: Financial simulation

## 1. Project Overview

FinCore is an integrated financial intelligence platform that combines secure financial transactions, asynchronous payment processing, financial analytics, retrieval-augmented generation, and human-supervised AI workflows.

The application uses simulated financial data. No real money is processed.

## 2. Project Links

- GitHub: https://github.com/lakshya85664/FinCore
- Local application: http://localhost:8082
- HTTPS demonstration: https://quartered-justifier-alone.ngrok-free.dev

The HTTPS demonstration requires authorized Google OAuth access, an active ngrok tunnel, and running local Docker services.

## 3. Technology Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js, React, TypeScript |
| Styling | Tailwind CSS |
| State Management | TanStack Query |
| Validation | Zod, Pydantic |
| REST API | Express.js, Node.js |
| Analytics | Python, FastAPI |
| Database | PostgreSQL |
| Vector Database | pgvector |
| Queue | Redis, BullMQ |
| Authentication | JWT, simulated MFA |
| Reverse Proxy | Nginx |
| Containerization | Docker Compose |
| CI/CD | GitHub Actions |
| Security | Gitleaks, Trivy |
| Testing | Vitest, Supertest, pytest, Playwright |
| HTTPS Demonstration | ngrok, Google OAuth |

## 4. Application Features

### Customer Workspace

- Registration and authentication
- Simulated MFA verification
- Wallet management
- Beneficiary management
- Secure fund transfers
- Transaction history
- Payment intents
- Financial statements
- Dispute management
- Notifications
- AI financial assistant
- Refund workflow requests

### Administrative Workspace

- Financial operations dashboard
- Payment reconciliation
- Settlement mismatch detection
- Customer support
- Dispute resolution
- Audit event inspection
- Human approval of refund workflows

### AI Engineering

- Role-aware knowledge retrieval
- Tenant-isolated document search
- Deterministic embeddings
- Structured assistant responses
- Source citations
- Prompt injection defenses
- Unauthorized action refusal
- Configurable model provider
- Persistent agent checkpoints
- Bounded execution steps
- Human approval gates
- AI evaluation quality gates

## 5. Project Structure

    FinCore/
    ├── apps/
    │   └── web/
    ├── services/
    │   ├── api/
    │   └── analytics/
    ├── infrastructure/
    │   ├── nginx/
    │   └── scripts/
    ├── docs/
    ├── postman/
    ├── evidence/
    ├── backups/
    ├── .github/workflows/
    ├── docker-compose.yml
    ├── docker-compose.app.yml
    ├── docker-compose.gateway.yml
    ├── docker-compose.isolated.yml
    ├── .env.example
    └── README.md

## 6. Prerequisites

- Windows 11 or compatible operating system
- Docker Desktop
- Docker Compose
- Node.js 24
- Python 3.13
- Git
- VS Code

## 7. Environment Configuration

Create the environment file from the supplied example:

    copy .env.example .env

Configure unique database credentials, JWT secrets, internal service tokens and webhook secrets.

Keep simulation mode enabled for assessment demonstrations.

Never commit environment secrets, authentication tokens, MFA codes or database backups.

## 8. Run the Application

From the project root:

    docker compose -f docker-compose.yml -f docker-compose.app.yml -f docker-compose.gateway.yml -f docker-compose.isolated.yml up -d --build

Check container status:

    docker ps

Open:

    http://localhost:8082

For a fresh database, initialize migrations and seed data using the development environment with database connectivity available.

From services/api:

    npm ci
    npm run migrate
    npm run seed

From services/analytics, activate the Python virtual environment, install requirements-lock.txt and execute:

    python scripts/ingest_knowledge.py

Do not reseed an existing demonstration database unnecessarily.

Runtime containers intentionally omit development package managers.

## 9. Authentication

FinCore supports five roles:

- customer
- support_agent
- operations_analyst
- finance_admin
- platform_admin

Authorized demonstration accounts use simulated MFA.

Retrieve a fresh verification code locally:

    docker logs --tail 30 fincore-api

Never publish verification codes or credentials.

## 10. Financial Integrity

Financial transactions use integer minor currency units.

The ledger implements:

- Atomic database transactions
- Immutable debit and credit entries
- Balance verification
- Resource authorization
- Idempotency keys
- Concurrent transaction protection
- Compensating refunds and reversals

Payment intents do not immediately credit customer wallets.

Verified provider events are processed through durable asynchronous settlement workflows.

## 11. Automated Testing

| Test Suite | Verified Baseline |
|---|---:|
| Express API | 128 |
| Python Analytics and AI | 139 |
| Frontend Unit Tests | 259 |
| Playwright Browser Tests | 50 |
| Total Regression Tests | 576 |
| Additional AI Evaluation Cases | 20 |

These results were collected across completed project stages.

### API Tests

From services/api:

    npm run build
    npm test

### Analytics Tests

From services/analytics:

    python -m pytest -q

### Frontend Tests

From apps/web:

    npm run typecheck
    npm run lint
    npm test
    npm run build
    npm run test:e2e

Use isolated test dependencies rather than the active demonstration database.

## 12. CI/CD

GitHub Actions workflows:

- FinCore CI
- FinCore Docker Quality Gates
- FinCore Security

All three workflows passed at commit 58c8a91.

The pipelines implement regression testing, AI evaluation, container validation, dependency scanning and secret scanning.

## 13. Backup and Recovery

Database restoration was successfully verified.

| Metric | Result |
|---|---:|
| Backup Size | 796215 bytes |
| Users | 178 |
| Wallets | 141 |
| Transactions | 619 |
| Ledger Entries | 1238 |
| Knowledge Documents | 8 |
| Unbalanced Transactions | 0 |

The restore completed with exit code 0.

## 14. Documentation

- docs/architecture.md
- docs/api-reference.md
- docs/openapi.yaml
- docs/deployment-runbook.md
- docs/incident-report.md
- docs/assessment-matrix.md
- postman/FinCore.postman_collection.json

Additional module architecture documentation is available in docs/.

## 15. Evidence

The evidence directory contains:

- Automated test results
- AI evaluation reports
- Payment lifecycle verification
- Security scan results
- Docker build verification
- GitHub Actions results
- Backup restoration evidence
- Resource monitoring snapshots
- HTTPS deployment verification

## 16. Limitations

FinCore is an assessment demonstration, not a certified production banking system.

Payments, notifications, MFA and the default AI provider operate in simulation mode.

Permanent cloud hosting, encrypted offsite backups, continuous alerting, live provider validation, true response streaming and several advanced AI requirements remain partially fulfilled.

The ngrok deployment provides temporary restricted HTTPS access rather than independent cloud hosting.

## 17. Conclusion

FinCore demonstrates integrated financial engineering, full-stack development, secure API design, asynchronous processing, AI engineering, automated testing, containerization and operational recovery.
