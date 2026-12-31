# Kinesis

A personal-first calisthenics & bodyweight workout tracker inspired by Calistree — designed to run lean in a single Docker container on a 500 MB RAM Oracle Cloud VPS behind Cloudflare Access, with a clean architecture ready to evolve into a public web app (and Capacitor Android app) later.

## Core Documents

- [PLAN.md](./PLAN.md) — Architecture, data model, deployment strategy, Calistree importer spec, UX principles, and roadmap.
- [BACKLOG.md](./BACKLOG.md) — Prioritized milestone & task checklist (`T-001`–`T-033`).
- [AGENTS.md](./AGENTS.md) — Mandatory workflow rules for LLM agents (git flow, testing/coverage, UX consistency, resource discipline).

## Planned Stack

- **Backend:** Python 3.12+, FastAPI, SQLAlchemy 2, Alembic, SQLite (WAL mode), `pytest` + `pytest-cov`
- **Frontend:** TypeScript, React, Vite PWA, Tailwind CSS, `vitest`, OpenAPI-generated TS types (`openapi-typescript`)
- **Deployment:** Single multi-stage Docker container (1 Uvicorn worker serving static PWA + `/api/v1/*`) + `cloudflared` tunnel & Cloudflare Access

## Local Development & Docker

```bash
# Start FastAPI backend + Vite PWA dev server together
./scripts/dev.sh

# Run full verification suite (pytest + coverage, ruff, mypy, tsc, vitest, build)
./scripts/test-all.sh

# Regenerate TypeScript API types from FastAPI OpenAPI schema
cd frontend && npm run gen:api

# Run single-container production-like image locally on http://localhost:8000
docker compose up --build
```

> **Status:** M0 bootstrap complete (`T-001`–`T-005`). Ready for M1 domain models, seed catalog, and Calistree importer.
