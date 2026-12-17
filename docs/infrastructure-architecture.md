# FinCore — Infrastructure Architecture

## 1. Overview

FinCore uses a containerized architecture consisting of a Next.js frontend, Express REST API, FastAPI analytics and AI service, PostgreSQL with pgvector, Redis, asynchronous background workers and an Nginx reverse proxy.

The infrastructure supports local development and isolated containerized execution.

## 2. Architecture

```mermaid
flowchart TD
    Client[Browser] --> Gateway[Nginx Gateway 8082]
    Gateway --> Web[Next.js Web 3000]
    Gateway --> API[Express API 4100]
    Web --> API
    API --> Analytics[FastAPI Analytics 8000]
    API --> PostgreSQL[(PostgreSQL and pgvector)]
    API --> Redis[(Redis)]
    Analytics --> PostgreSQL
    Redis --> PaymentWorker[Payment Worker]
    Redis --> NotificationWorker[Notification Worker]
    PaymentWorker --> PostgreSQL
    NotificationWorker --> PostgreSQL
    ReconciliationWorker[Reconciliation Worker] --> PostgreSQL
```

## 3. Container Inventory

| Container | Responsibility | Internal Port |
|---|---|---|
| fincore-gateway | Reverse proxy and public entry point | 8082 |
| fincore-web | Next.js frontend and session bridge | 3000 |
| fincore-api | Financial REST API | 4100 |
| fincore-analytics | Analytics, retrieval and AI services | 8000 |
| fincore-postgres | Financial and knowledge persistence | 5432 |
| fincore-redis | Background job infrastructure | 6379 |
| fincore-payment-worker | Payment settlement processing | Internal |
| fincore-notification-worker | Notification delivery | Internal |
| fincore-reconciliation-worker | Financial reconciliation | Internal |

## 4. Docker Compose Configuration

The infrastructure uses four complementary configuration files:

- docker-compose.yml: PostgreSQL, Redis, persistent volumes and networking.
- docker-compose.app.yml: Application services and background workers.
- docker-compose.gateway.yml: Nginx gateway and application origin configuration.
- docker-compose.isolated.yml: Removal of internal host-port mappings.

## 5. Application Images

The frontend, API and Analytics services use dedicated Dockerfiles.

Application runtime processes execute using non-root users. Docker ignore files exclude unnecessary development artifacts and sensitive configuration files from image build contexts.

Runtime configuration is injected through environment variables.

## 6. Gateway Routing

| Route | Destination |
|---|---|
| / | Next.js frontend |
| /api/session/* | Next.js session bridge |
| /api/v1/* | Express REST API |
| /gateway/health | Gateway health |
| /gateway/ready | API readiness |
| /v1/* | Blocked internal service routes |

Direct refresh and MFA verification endpoints are blocked at the gateway. Browser authentication uses the session bridge to manage refresh cookies.

## 7. Network Isolation

In isolated mode, port 8082 is the only published FinCore host port.

The frontend, API, Analytics, PostgreSQL and Redis remain accessible to authorized application components through the Docker network.

Host-port isolation does not constitute complete service-to-service network segmentation.

The existing WorkSphere project uses separate containers, ports, networks and persistent volumes.

## 8. Security Controls

Implemented controls include:

- Non-root application runtime users.
- Gateway request body limits.
- Gateway IP-based request throttling.
- Application-level rate limiting.
- Security response headers.
- Restricted direct authentication endpoints.
- Internal service authentication.
- JWT authentication and role-based authorization.
- HttpOnly refresh cookies.
- Authentication origin validation.
- Persistent volume separation.
- Exclusion of secrets and database backups from Git.

Express does not globally trust client-supplied forwarding headers.

## 9. Health and Readiness

PostgreSQL, Redis, frontend, API, Analytics and gateway services have health checks.

The API readiness endpoint verifies database connectivity. Analytics readiness verifies its database connection.

Background workers provide startup and processing logs. Dedicated worker health probes remain a future improvement.

## 10. Persistent Storage and Backup

PostgreSQL and Redis use named Docker volumes.

Application container recreation does not require deleting persistent volumes.

A PostgreSQL custom-format backup was generated before application containerization. Archive readability was verified using pg_restore.

A complete restoration exercise remains pending.

Database backups are excluded from version control.

## 11. Starting the Isolated Application

From the FinCore project root:

```cmd
docker compose -f docker-compose.yml -f docker-compose.app.yml -f docker-compose.gateway.yml -f docker-compose.isolated.yml up -d --no-build
```

Application URL:

http://localhost:8082

Gateway health:

http://localhost:8082/gateway/health

Gateway readiness:

http://localhost:8082/gateway/ready

## 12. Development Configuration

For local development requiring direct database or API access, omit docker-compose.isolated.yml.

Do not delete persistent volumes when switching between configurations.

## 13. Troubleshooting and Incident Resolution

### Analytics container startup failure

The original Python configuration assumed a fixed filesystem depth. This caused an IndexError inside the Docker image.

Configuration root discovery was updated to support both local development and container execution.

The Python regression suite subsequently passed all 139 tests.

### Gateway authentication routing failure

MFA verification succeeded, but the subsequent user profile request returned HTTP 404.

A conflicting Nginx regular-expression location intercepted legitimate API requests.

The configuration was corrected, validated and reloaded without rebuilding application images or modifying database records.

Subsequent authentication and gateway security checks passed.

## 14. Verification Evidence

Infrastructure evidence is stored in the evidence directory, including:

- Container status and image inventory.
- Non-root runtime verification.
- Health and readiness responses.
- Resource consumption.
- Nginx configuration validation.
- Host-port isolation.
- HTTP security checks.
- Database preservation and ledger consistency.
- Manual application verification.
- Python regression results.

## 15. Current Limitations

FinCore currently operates as a local financial simulation environment.

Public HTTPS deployment, complete backup restoration testing, distributed rate limiting, production MFA delivery, trusted proxy configuration and comprehensive worker health checks remain outstanding.

Mock AI and payment providers are used for deterministic development and testing.

The current infrastructure must not be represented as a production-ready banking platform.

## 16. Conclusion

The containerized architecture provides a reproducible application environment, persistent financial storage, asynchronous processing, controlled gateway routing and host-port isolation.

It establishes the infrastructure foundation for automated CI/CD, deployment verification and operational monitoring.