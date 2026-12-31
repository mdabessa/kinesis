# Kinesis

A personal-first calisthenics & bodyweight workout tracker inspired by Calistree — designed to run lean in a single Docker container on an AWS Free Plan EC2 Graviton (`t4g.micro`, Arm64) instance behind Cloudflare Access, with a clean architecture ready to evolve into a public web app (and Capacitor Android app) later.

## Core Documents

- [PLAN.md](./PLAN.md) — Architecture, data model, deployment strategy, Calistree importer spec, UX principles, and roadmap.
- [BACKLOG.md](./BACKLOG.md) — Prioritized milestone & task checklist (`T-001`–`T-033`).
- [AGENTS.md](./AGENTS.md) — Mandatory workflow rules for LLM agents (git flow, testing/coverage, UX consistency, resource discipline).
- [deploy/README.md](./deploy/README.md) — AWS Free Plan EC2 `t4g.micro` deployment runbook (`aws-provision.sh`, SSM Session Manager, `cloudflared`, Cloudflare Access, 1 GB swap, daily SQLite + optional S3 backups).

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

## CI & Container Images

GitHub Actions ([`.github/workflows/ci.yml`](./.github/workflows/ci.yml)) runs automatically on pull requests, pushes to `main`, and `v*` tags:

- **Pull requests:** Runs backend checks (`pytest` with coverage report + `85%` floor, `ruff`, `mypy --strict`), frontend checks (`tsc`, `vitest`, Vite PWA build + artifact verification), and an `amd64` container smoke test (startup auto-migrate/seed, healthcheck, `Cache-Control: no-cache`).
- **Pushes to `main` & `v*` tags:** Also builds and pushes a multi-arch (`linux/amd64,linux/arm64`) image to GitHub Container Registry:
  `ghcr.io/mdabessa/kinesis:latest` (plus `sha-<commit>` and semver tags).

Images are always built in CI — **never** on the EC2 `t4g.micro` host.

> **Status:** M0–M2 (`T-001`–`T-020`) and M4 (`T-025`–`T-029`) complete; container tuned (`T-021`), multi-arch CI/GHCR pipeline added (`T-022`), and AWS Free Plan EC2 Graviton runbook & CLI script ready (`T-023`). Next: live AWS provisioning & Calistree import (`T-024`) or M5 (`T-030`).
