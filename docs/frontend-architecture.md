# FinCore — Frontend Architecture

## 1. Overview

FinCore is an integrated financial intelligence platform
developed for Technical Skills Evaluation Project 02.

The frontend provides a unified interface for financial
operations, customer services, AI-assisted decision support,
human-supervised agent workflows and administration.

All financial operations are performed in a simulation
environment.

## 2. Technology Stack

| Technology | Purpose |
|---|---|
| Next.js 16.5.2 | Application framework and App Router |
| React 19.3.1 | Component-based user interface |
| TypeScript 5.9.3 | Static type safety |
| Tailwind CSS 4 | Responsive styling |
| TanStack Query 5 | Server-state management |
| React Hook Form | Form management |
| Zod 4 | Runtime schema validation |
| Lucide React | Interface icons |
| Vitest 5.1.2 | Automated unit testing |
| React Testing Library | Component testing |
| Playwright 1.66.0 | Browser and API access testing |
| ESLint | Static code analysis |

## 3. System Architecture

```mermaid
flowchart TD
    U[Browser User] --> W[Next.js Frontend]
    W --> A[Authentication Provider]
    W --> Q[TanStack Query]
    W --> S[Session Bridge]
    S --> API[Express REST API]
    Q --> P[Same-Origin API Proxy]
    P --> API
    API --> DB[(PostgreSQL and pgvector)]
    API --> R[(Redis)]
    API --> F[FastAPI Analytics and AI]
    F --> DB
    R --> PW[Payment Worker]
    R --> NW[Notification Worker]
    PW --> DB
    NW --> DB
    RW[Reconciliation Worker] --> DB
```

The browser communicates with the Next.js application
through same-origin requests.

The Express API remains responsible for authentication,
authorization, financial validation and transactional
database operations.

The FastAPI service provides financial calculations,
knowledge retrieval, AI assistance and agent planning.

## 4. Local Service Configuration

| Service | Local Port |
|---|---|
| Next.js frontend | 3100 |
| Express API | 4100 |
| FastAPI analytics | 8100 |
| PostgreSQL | 5433 |
| Redis | 6380 |
| Planned gateway | 8082 |

FinCore uses separate local ports and Docker volumes
to avoid interfering with the WorkSphere project.

## 5. Frontend Organization

The frontend is located under apps/web.

Major source directories include:

- src/app: App Router pages and session endpoints.
- src/components: Reusable layouts and workspaces.
- src/providers: Authentication and query providers.
- src/hooks: Data retrieval and mutation hooks.
- src/types: Runtime response schemas and types.
- src/schemas: Form input validation.
- src/lib: API utilities, permissions and formatting.
- tests/unit: Unit and component tests.
- tests/e2e: Playwright browser and API tests.

The architecture separates presentation, authentication,
validation, network access and business operations.

## 6. Application Routes

| Route | Responsibility |
|---|---|
| / | Public landing page |
| /login | Login and simulated MFA |
| /register | Customer registration |
| /dashboard | Authenticated dashboard |
| /wallets | Wallet management |
| /beneficiaries | Beneficiary management |
| /transfers | Financial transfers |
| /transactions | Transaction history |
| /payments | Payment intents and payment history |
| /statements | Financial statements and CSV export |
| /disputes | Customer dispute management |
| /notifications | Notification history |
| /assistant | Knowledge-grounded AI assistant |
| /agents | Human-supervised agent workflows |
| /operations | Operational monitoring |
| /reconciliation | Settlement reconciliation |
| /support | Support case management |
| /audit | Administrative audit events |
| /api/session/[action] | Server-side session bridge |

## 7. Authentication Architecture

The authentication workflow includes:

1. Credential submission.
2. Server-side credential validation.
3. Simulated MFA challenge creation.
4. MFA verification.
5. Access and refresh token issuance.
6. Authenticated profile retrieval.
7. Role-aware navigation.
8. Session refresh and logout.

Access tokens are maintained in frontend memory.

Refresh tokens used by the frontend session bridge
are stored in an HttpOnly cookie with SameSite protection.

The cookie is configured as Secure in production mode.

The session bridge validates request origin and rejects
unsupported session operations.

The backend checks active sessions and user permissions
before allowing protected operations.

Frontend route protection improves the user experience
but is not a replacement for backend authorization.

## 8. Role-Based Access Control

FinCore supports five roles:

- customer
- support_agent
- operations_analyst
- finance_admin
- platform_admin

| Capability | Customer | Support | Operations | Finance | Platform |
|---|---|---|---|---|---|
| Personal financial workspace | Yes | No | No | No | No |
| AI assistant | Yes | Yes | Yes | Yes | Yes |
| Agent workflows | Yes | Yes | Yes | Yes | Yes |
| Support workspace | No | Yes | Yes | Yes | Yes |
| Edit support cases | No | Yes | No | No | Yes |
| Operations dashboard | No | No | Yes | Yes | Yes |
| Reconciliation | No | No | Yes | Yes | Yes |
| Audit workspace | No | No | No | Yes | Yes |
| Review and execute eligible agent refunds | No | No | No | Yes | Yes |

Access to individual resources is additionally restricted
by backend ownership, tenant and workflow authorization.

Agent reviewers cannot approve their own refund requests.

## 9. Financial Operations

The frontend integrates with backend services for:

- Wallet creation and balance retrieval.
- Beneficiary registration.
- Confirmed financial transfers.
- Transaction history and pagination.
- Simulated payment intent creation.
- Financial statement generation.
- CSV statement export.
- Customer dispute submission.
- Notification history.

Financial values are represented in integer minor units
when communicating with financial APIs.

Input validation prevents unsupported monetary precision
and unsafe integer values.

Financial transaction execution remains a backend
responsibility.

Idempotency keys protect supported financial mutations
against accidental duplicate requests.

## 10. Customer Services

Customers can create payment intents and inspect their
settlement status.

The payment workflow uses signed provider events,
background processing and transactional ledger posting.

The notification workspace displays delivery state
and simulation information.

Customers can submit disputes against eligible
transactions and view investigation updates.

Support agents and authorized administrators can update
case status and resolution notes.

Statement exports include spreadsheet formula-injection
mitigation.

## 11. AI Assistant Architecture

```mermaid
sequenceDiagram
    participant U as User
    participant W as Frontend
    participant E as Express API
    participant F as FastAPI
    participant D as Knowledge Database

    U->>W: Submit question
    W->>E: Authenticated assistant request
    E->>F: Authorized internal request
    F->>D: Tenant and role filtered retrieval
    D-->>F: Authorized knowledge chunks
    F->>F: Safety and response validation
    F-->>E: Structured answer and metadata
    E-->>W: Validated response
    W-->>U: Answer, citations and disclaimer
```

The assistant workspace supports:

- Question submission.
- Conversation display.
- Request loading and cancellation controls.
- Knowledge source references.
- Retrieval scores.
- Provider and prompt version metadata.
- Latency and token usage information.
- Refusal and insufficient-context responses.
- Helpful and unhelpful feedback controls.
- Simulation disclaimers.

The current verified configuration uses a deterministic
mock provider and synthetic financial knowledge.

The assistant cannot directly execute financial mutations.

Conversation history and feedback are currently local
to the frontend interaction.

True model response streaming and durable conversation
persistence remain follow-up requirements.

Cancelling a frontend request does not guarantee that
the upstream model operation has stopped.

## 12. Human-Supervised Agent Workflows

```mermaid
stateDiagram-v2
    [*] --> Created
    Created --> Investigating
    Investigating --> AwaitingApproval
    Investigating --> Rejected
    Investigating --> Failed
    AwaitingApproval --> Approved
    AwaitingApproval --> Rejected
    Approved --> Completed
    Completed --> [*]
    Rejected --> [*]
    Failed --> [*]
```

The agent workspace supports:

- Transaction selection.
- Refund investigation creation.
- Workflow identifier retrieval.
- Bounded execution steps.
- Checkpointed workflow state.
- Proposed financial action inspection.
- Human approval or rejection.
- Password-confirmed refund execution.
- Completed workflow inspection.

The planner evaluates refund eligibility.

The Express backend enforces reviewer permissions,
approval requirements and transactional execution.

An approval alone does not modify financial balances.

Refund execution creates compensating ledger entries
and updates the original transaction status.

## 13. Administrative Workspaces

### Operations

The operations dashboard displays financial activity,
ledger integrity and notification summaries.

### Reconciliation

The reconciliation workspace displays reconciliation
runs, settlement status and findings requiring review.

### Support

The support workspace displays customer disputes
and authorized case management controls.

### Audit

The audit workspace displays recorded administrative
and financial events for authorized roles.

Administrative response schemas validate PostgreSQL
numeric values, supported statuses and structured
metadata.

## 14. State Management

TanStack Query manages remote server state.

The authentication provider manages user identity,
access tokens and session lifecycle.

Local component state manages temporary interaction
state, form inputs and conversation display.

React Hook Form and Zod validate supported form inputs.

Financial and administrative API responses are checked
against runtime schemas before being displayed.

Mutations are not automatically retried by the query
client.

## 15. Security Controls

Implemented frontend and integrated security controls
include:

- Authenticated route protection.
- Role-aware navigation.
- Backend resource authorization.
- In-memory access token handling.
- HttpOnly refresh cookie handling.
- Same-origin session validation.
- Runtime API response validation.
- Financial input validation.
- Password confirmation for sensitive actions.
- Human approval for agent-driven refunds.
- Safe text rendering of assistant responses.
- CSV formula-injection mitigation.
- Request timeout handling.
- Session revocation through logout.
- Security-related HTTP response headers.

Production security hardening and comprehensive
authenticated authorization regression remain part
of Batch 05.

## 16. Automated Testing

Final regression date: 17 December 2026.

### Unit Tests

| Module | Passed |
|---|---:|
| Foundation | 4 |
| Authentication | 24 |
| Financial operations | 30 |
| Customer services | 31 |
| AI assistant and agents | 86 |
| Administrative operations | 84 |
| Total | 259 |

### End-to-End Tests

| Module | Passed |
|---|---:|
| Foundation | 3 |
| Authentication | 8 |
| Financial operations | 10 |
| Customer services | 10 |
| AI assistant and agents | 8 |
| Administrative operations | 11 |
| Total | 50 |

Combined frontend automated tests: 309.

Final recorded results:

- Unit tests: 259 passed.
- E2E tests: 50 passed.
- Unit regression duration: 4.02 seconds.
- E2E regression duration: 9.3 seconds.
- TypeScript validation: passed.
- ESLint: passed.
- npm dependency audit: zero reported vulnerabilities.
- Production dependency audit: zero reported vulnerabilities.
- Production build exit code: 0.

The E2E suite primarily verifies public pages,
anonymous access protection and session validation.

It does not constitute complete automated coverage
of every authenticated financial workflow.

## 17. Production Build

The frontend uses Next.js standalone output.

Generated build artifacts include:

- .next/standalone/server.js
- .next/standalone/node_modules
- .next/static
- .next/BUILD_ID

The production build successfully generated all
configured application routes.

The standalone output will be used during the
containerization phase.

## 18. Production Smoke Verification

The manual production smoke checklist was completed.

Verified customer scenario:

- Alice Demo authenticated successfully.
- Two active wallets were displayed.
- Two saved beneficiaries were displayed.
- Total wallet balance was INR 5,500.
- Initial funding of INR 5,000 was recorded.
- Additional funding of INR 500 was recorded.
- Original INR 100 transfer was reversed.
- Corresponding INR 100 refund was completed.
- Transaction history loaded successfully.
- AI dispute question returned a relevant policy source.

The assistant cited the Dispute Resolution Procedure
with a retrieval score of 0.344 for the demonstrated
question.

The manual checklist also covered finance administrator
authentication, operations, ledger integrity, audit
access and sign-out.

No real financial transaction was performed.

## 19. Evidence

Batch 04 contains 43 text evidence files and one
customer-services manual verification JSON file.

Final consolidated evidence:

- evidence/batch04_final_unit_tests.txt
- evidence/batch04_final_e2e_tests.txt
- evidence/batch04_final_typecheck.txt
- evidence/batch04_final_lint.txt
- evidence/batch04_final_dependency_audit.txt
- evidence/batch04_final_production_audit.txt
- evidence/batch04_final_production_build.txt

Additional evidence covers authentication, financial
operations, customer services, AI workflows, support,
reconciliation and ledger integrity.

## 20. Local Execution

Prerequisites:

- Node.js 24 or compatible configured version.
- Running Express backend.
- Running FastAPI analytics service.
- PostgreSQL and Redis.
- Required background workers.
- Local environment configuration.

Development commands:

```cmd
cd apps\web
npm ci
npm run dev
```

Production commands:

```cmd
npm run build
npm run start
```

Validation commands:

```cmd
npm test
npm run test:e2e -- --workers=2
npm run typecheck
npm run lint
npm audit
npm audit --omit=dev
```

Local application URL:

http://localhost:3100

Environment secrets and generated build artifacts
must not be committed to Git.

## 21. Limitations and Remaining Work

The current application is a financial simulation,
not a regulated production banking system.

Remaining work includes:

- Production containerization and network isolation.
- Secure deployment configuration.
- CI/CD and automated security scanning.
- Comprehensive authenticated authorization tests.
- Durable assistant history and feedback.
- True streaming and cancellation improvements.
- Expanded AI grounding and evaluation coverage.
- External payment and notification sandbox verification.
- Monitoring, backup and restoration verification.
- Incident response exercises.
- Final API documentation and deployment evidence.

Zero reported npm vulnerabilities does not establish
that the application is free of security defects.

## 22. Conclusion

Batch 04 integrates the financial backend, analytics
service, AI assistant, supervised agents and operational
services into a unified Next.js application.

All 309 frontend automated tests passed, the production
build succeeded, and the production smoke checklist
was completed.

The application is ready to proceed to Batch 05:
Security, Containerization and CI/CD.