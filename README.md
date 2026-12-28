<div align="center">

<img src="docs/readme-mark.svg" width="112" alt="OpsFlow AI icon" />

# OpsFlow AI

### Can the line keep running?

OpsFlow AI checks a parts shortage against stock, inbound shipments and production deadlines. A procurement manager reviews the recovery plan before a mock ERP order can be created.

<img alt="Python" src="https://img.shields.io/badge/Python-0284c7?style=for-the-badge&amp;logo=python&amp;logoColor=white" />
<img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-24334B?style=for-the-badge&amp;logo=fastapi&amp;logoColor=white" />
<img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-3949AB?style=for-the-badge&amp;logo=postgresql&amp;logoColor=white" />
<img alt="Gemini" src="https://img.shields.io/badge/Gemini-6D28D9?style=for-the-badge&amp;logo=googlegemini&amp;logoColor=white" />

[Hosted API](https://opsflow-ai-0yvz.onrender.com/) · [Walkthrough](#walkthrough) · [Architecture](#architecture) · [Run locally](#run-locally) · [Report an issue](https://github.com/darshachamika/opsflow-ai/issues)

</div>

---

## Walkthrough

### A shortage at Homagama

A fan motor is running short at a fictional assembly plant. A warehouse transfer and a supplier purchase could each cover the gap. Counting both would make the plan look safer than it is.

1. Check what can arrive before the deadline.
2. Compare each recovery option against the same shortage.
3. Recheck the evidence after approval and record the mock order once.

## Architecture

```mermaid
flowchart TD
    A["Stock and arrivals"] --> B["Deadline check"]
    B["Deadline check"] --> C["Transfer option"]
    B["Deadline check"] --> D["Purchase option"]
    C["Transfer option"] --> E["Manager review"]
    D["Purchase option"] --> E["Manager review"]
    E["Manager review"] --> F["Revalidate and reserve"]
    F["Revalidate and reserve"] --> G["Mock ERP"]
```

The planning service decides quantities and eligibility. Gemini can explain a decision but cannot approve a purchase.

## Run locally

## Planning rules

- Allocates stored stock and eligible inbound shipments across demand deadlines.
- Blocks assessment when evidence is stale, missing or no longer timely.
- Evaluates warehouse transfers and supplier purchases without double-counting alternatives.
- Stores versioned proposals, evidence snapshots and idempotency keys.
- Requires procurement-manager approval and revalidates before mock execution.
- Reserves supply and records mock orders atomically, with duplicate protection.
- Supports persisted planning runs, a leased planning queue and a separate approval resume worker.
- Provides authenticated incident record history and optional advisory Gemini explanations.

Python 3.13+, FastAPI, SQLAlchemy, Alembic and PostgreSQL 17 form the backend.
Deterministic services decide quantities, eligibility and authorization; Gemini
only supplies explanatory text. The workflow implementation uses PostgreSQL-backed
jobs; this repository does not require LangGraph.

## Local development (PowerShell)

From the project root, for a NEW installation only:

```powershell
Copy-Item .env.example .env
```

Set a local database password in .env. On an existing installation keep the current
.env and database credentials. Changing POSTGRES_PASSWORD does not change the
password of an already initialized PostgreSQL volume.

```powershell
docker compose up -d --wait db
cd backend
uv sync --locked
uv run python -m alembic upgrade head
uv run python -m alembic current
uv run python -m alembic check
uv run uvicorn app.main:app --reload
```

API docs: http://127.0.0.1:8000/docs
Liveness: /health/live. Database readiness: /health/ready.

## Authentication

Business endpoints require an individually provisioned expiring bearer token.
From backend, provision a local actor:

```powershell
uv run python scripts/provision_approval_actor.py --subject chamii.manager --role PROCUREMENT_MANAGER --hours 8
```

Keep the printed token private. Restart API and workers after provisioning or
rotating credentials. In Swagger, use Authorize; in API requests send
Authorization: Bearer TOKEN. OPERATOR and ADMIN can access planning APIs, but only
PROCUREMENT_MANAGER can approve or execute. This is a single-organization demo
policy; it does not implement tenant isolation or a production identity provider.

## Browser configuration

CORS_ALLOWED_ORIGINS in root .env is a JSON list of exact origins. Local examples
are http://localhost:3000 and http://127.0.0.1:3000. Restart after changes. Browser
requests must send the bearer token; CORS does not grant authorization.

## Workers

From backend, start planning in a separate terminal:

```powershell
uv run python -m app.workflow_worker
```

For an approved pending mock execution, the authenticated resume worker is:

```powershell
uv run python -m app.approval_resume_worker --once
```

It prompts for the manager token and handles at most one eligible job. The queue
may contain older jobs; no pending job is a normal result. It does not create a
proposal or extend its validity. Do not retry by removing reservations or approval
records. The HTTP execute-mock endpoint is an alternative trigger for the same
idempotent execution service, not proof that the background worker ran.

## Verification

From backend, with the dedicated opsflow_test database prepared:

```powershell
uv run python -m pytest tests -q
```

Integration fixtures explicitly target opsflow_test. Never point tests at valuable
data. See docs/backend-deployment.md for test database setup and container checks.

## Demo behavior and limits

Seed scripts and reset_demo_timeline are for fictional demo data. Timeline reset
changes dates, not quantities, statuses or existing execution claims. A previously
successful recovery can block a second allocation of the same demand pool.

MOCK/ACCEPTED means a local mock order and reservation were recorded; it does not
mean goods arrived. No live SAP/WMS connector, physical receipt reconciliation,
reservation cancellation workflow or tamper-proof audit ledger is implemented.
Incident history is a view of current stored records. Gemini output is advisory
and can fall back to deterministic text. External side effects would require a
separate connector delivery/reconciliation design.

## Container deployment

See [backend deployment](docs/backend-deployment.md). The supplied Compose setup
is a local/container deployment baseline, not an internet-facing production setup.
Use HTTPS termination, managed secrets, restricted network access and a tested
backup/restore process before hosting real operational data.
