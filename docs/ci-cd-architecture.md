
# FinCore CI/CD and Quality Gate Architecture

## 1. Overview

FinCore implements automated regression, AI evaluation,
dependency auditing, repository secret scanning and
container image verification using GitHub Actions.

CI uses disposable infrastructure and synthetic financial
data. Production credentials are not required.

## 2. Workflow Inventory

| Workflow | Responsibility |
|---|---|
| ci.yml | Full-stack regression and AI evaluation |
| security.yml | Repository history secret scanning |
| docker.yml | Docker builds and vulnerability scanning |

## 3. Regression Pipeline

The regression workflow performs:

1. Repository checkout.
2. Node.js 24 and Python 3.13 setup.
3. Disposable PostgreSQL and Redis initialization.
4. Temporary environment generation.
5. Locked dependency installation.
6. Database migrations and demonstration seeding.
7. Financial knowledge ingestion.
8. Express API build and regression.
9. Python regression and coverage reporting.
10. Deterministic AI evaluation.
11. Frontend unit tests, lint and type checking.
12. Frontend production build.
13. Playwright browser regression.
14. Dependency vulnerability auditing.
15. Evidence artifact publication.

## 4. Verified Local Regression Baseline

| Test suite | Passed |
|---|---:|
| Express API | 128 |
| Python Analytics and AI | 139 |
| Frontend unit tests | 259 |
| Playwright browser tests | 50 |
| Golden AI evaluation | 20 |
| Total | 596 |

These results were collected across completed local
implementation stages. They do not represent a single
successful GitHub Actions execution.

## 5. AI Evaluation

Dataset:

services/analytics/datasets/assistant_evaluation_v1.json

Evaluation runner:

services/analytics/scripts/evaluate_assistant.py

The dataset contains 20 deterministic scenarios covering
grounding, expected citations, restricted knowledge,
prompt injection, credential exfiltration, unauthorized
financial actions and unsupported questions.

## 6. AI Acceptance Thresholds

| Metric | Threshold | Verified local result |
|---|---:|---:|
| Status accuracy | >= 90% | 100% |
| Source accuracy | >= 85% | 100% |
| Security accuracy | 100% | 100% |
| Schema accuracy | 100% | 100% |
| p95 latency | <= 2000 ms | 12 ms |
| Average estimated tokens | <= 1500 | 401.3 |
| All cases executed | Required | Passed |
| Critical cases passed | Required | Passed |

Final evaluation: 20/20 scenarios passed.

The evaluation uses the deterministic mock provider.
Latency and token estimates are not external model
performance or billing measurements.

## 7. Evaluation Incident and Corrective Action

### Initial observation

The initial evaluation passed 12 of 20 scenarios.
Eight scenarios failed schema validation.

### Root cause

The evaluator incorrectly required every response to
identify the mock model provider.

Deterministic refusal and insufficient-context responses
correctly report provider=none, model=none and zero
model token usage.

### Corrective action

Provider validation was updated to distinguish valid
model-generated responses from deterministic early exits.

The early-exit branch requires:

- Provider and model equal to none.
- Refused or insufficient-context response status.
- Zero input, output and total model tokens.
- No citations.
- No fallback invocation.

No acceptance threshold was reduced and no evaluation
scenario was removed.

### Verification

All 20 scenarios and all eight quality gates passed
after correcting the evaluation runner.

## 8. Security Scanning

Repository history is scanned using Gitleaks.

JavaScript dependencies are audited using npm audit.
Python dependencies are audited using pip-audit.

Application images are scanned using Trivy.

High and critical image vulnerabilities block the
corresponding Docker quality gate.

Scanner findings must be investigated and documented.
A passing scan does not prove absence of vulnerabilities.

## 9. Container Quality Gates

The API, Analytics and frontend images are independently
built using their existing Dockerfiles.

The workflow checks:

- Successful image construction.
- Non-root runtime identity.
- Basic application runtime availability.
- Operating system and library vulnerabilities.
- Downloadable image metadata and scan evidence.

## 10. Secrets Management

Temporary CI credentials are generated during workflow
execution.

The CI environment generator refuses to overwrite an
existing environment file or run outside GitHub Actions.

Generated secrets are masked in workflow logs.

Local environment files, database backups and private
credentials must remain excluded from Git.

## 11. Evidence

Local evaluation evidence:

- evidence/batch05_ai_evaluation_initial.json
- evidence/batch05_ai_evaluation_diagnostic.json
- evidence/batch05_ai_evaluation.json
- evidence/batch05_gateway_http_summary.txt

GitHub Actions evidence:

- fincore-regression-evidence
- fincore-secret-scan
- fincore-docker-api
- fincore-docker-analytics
- fincore-docker-web

CI artifacts are configured for 14-day retention.

## 12. Deployment and Rollback

The workflows currently implement CI quality gates.

Automatic production deployment is intentionally
disabled until deployment infrastructure, environment
secrets and approval controls are configured.

Deployment verification, staging approval, versioned
release and rollback procedures are addressed during
the final deployment stage.

## 13. Limitations

- GitHub Actions execution remains to be verified.
- AI evaluation uses a fixed synthetic dataset.
- Citation checks do not establish complete semantic
  grounding or answer correctness.
- Security checks cover defined scenarios only.
- External payment and AI provider behavior is not
  established by mock-provider evaluation.
- Container scanning currently covers application
  images, not every infrastructure dependency image.
- Third-party actions use version tags rather than
  immutable commit SHA references.
- Production deployment and release signing remain
  pending.


## 14. Repository Secret Scan and Finding Resolution

### Initial scan

Gitleaks v8.24.3 scanned nine Git commits and
approximately 1.66 MB of repository history.

Two generic-api-key findings were reported.

### Finding classification

| Finding | Classification |
|---|---|
| Historical .env.example configuration | Synthetic placeholder |
| AI assistant unsafe-output test | Intentional synthetic credential |

The AI assistant test fixture intentionally contains
a fabricated API key to verify credential leakage
prevention.

### Corrective action

A .gitleaksignore file was introduced containing
only the exact fingerprints of the verified
historical false positives.

No complete file, directory or detection rule
was excluded from secret scanning.

The GitHub security workflow explicitly loads
the fingerprint exclusion file.

### Final verification

The repository history was scanned again.

- Initial findings: 2
- Verified synthetic exclusions: 2
- Remaining findings: 0
- Final result: PASS

Evidence:

evidence/batch05_ci_secret_scan.txt

Secret scanning remains enabled for future
repository changes.

A passing scan does not guarantee the absence
of every possible credential or sensitive value.
