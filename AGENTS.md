# AGENTS.md — Kinesis Repository Rules

Every LLM agent and contributor working in this repository MUST follow these rules.

## 1. Source of Truth
- Read [PLAN.md](./PLAN.md) and [BACKLOG.md](./BACKLOG.md) before starting any task.
- Reference a task ID (`T-XXX`) in branch names and commit messages.
- Update `PLAN.md` whenever an architectural or data-model decision changes.
- Check off items (`- [x]`) in `BACKLOG.md` only once the work is implemented, tested, and merged (or ready in the final merge commit).

## 2. Git Flow (Mandatory)
- **Never commit dev tasks directly to `main`.**
- Create a branch per task (or cohesive group of small tasks clearly listed in commits):
  - Naming: `<type>/T-XXX-short-slug` (e.g., `feat/T-006-core-db-models`, `chore/T-003-backend-bootstrap`).
  - Allowed types: `feat`, `fix`, `chore`, `docs`, `refactor`, `test`.
- **Pre-commit check:** Run targeted tests plus lint/typecheck for the **changed logic** before each commit.
- **Pre-merge check:** Run the **full test suite** (all backend + all frontend tests, lint, and typecheck/build) before merging into `main`.
- **Merge strategy (local):**
  - Branch has **1 commit** → fast-forward merge: `git merge --ff-only <branch>`
  - Branch has **2 or more commits** → preserve history with no-ff merge: `git merge --no-ff <branch>`
- **If GitHub PRs are enabled later:** Open PRs instead of merging locally, keeping the same full-suite CI requirement.

## 3. Testing & Coverage Standards
- **Backend (`backend/`):** Maintain `>= 85%` coverage on domain, service, API, and importer modules via `pytest --cov`.
- **Frontend (`frontend/`):** Write `vitest` unit/component tests for state logic, timers (mocked wall clock), offline queue, and critical workout flows.
- **API Contract:** Regenerate OpenAPI TypeScript types whenever FastAPI schemas change.
- **Privacy:** NEVER commit personal workout exports (`calistree-sessions-export.json`, `*export*.json`, SQLite DBs, `.env`). Use small anonymized synthetic fixtures under `tests/fixtures/`.

## 4. UX & Frontend Consistency
- Once `docs/DESIGN_SYSTEM.md` exists (`T-002`), follow its tokens, typography, spacing, and shared UI primitives strictly — avoid ad-hoc styling drift.
- Mid-workout ergonomics are non-negotiable:
  - Dark-mode default with high outdoor contrast.
  - Touch targets `>= 48px`.
  - Minimal typing during active sessions (prefer 1-tap `+`/`-` and pre-filled last-session values).
  - Rest/hold timers MUST use wall-clock timestamps (`Date.now()`), never naive tick counters.

## 5. Architecture & Resource Discipline (Lean EC2 `t4g.micro`, AWS Free Plan)
- Keep runtime footprint minimal: single Docker container, **1 Uvicorn worker**, **SQLite (WAL mode)**.
- Do not add extra background services, databases, or heavy runtime dependencies without explicit user approval.
- Never build Docker images or run `npm run build` on the AWS EC2 `t4g.micro` host — builds run locally or in CI.
- Respect the **Variants vs. Modifiers** rule in `PLAN.md` §4 (biomechanical variations = separate `exercises`; weight/bands/tempo/RPE/equipment overrides = set/routine modifiers).
- Tag all exercise media with `license`, `attribution`, and `publishable`.

## 6. Database Migrations (Alembic)
- Whenever any SQLAlchemy ORM model under `backend/app/models/` is added, modified, or removed (columns, constraints, indexes, or tables), generate an Alembic migration script under `backend/alembic/versions/`:
  - `cd backend && .venv/bin/alembic revision --autogenerate -m "<short_description>"`
- Always inspect the generated migration before committing:
  - Confirm SQLite batch compatibility (`render_as_batch=True` / `op.batch_alter_table`).
  - Confirm both `upgrade()` and `downgrade()` are complete and reversible.
  - Ensure no unintended schema drift is included.
- Verify the migration cleanly on a fresh SQLite database (`alembic upgrade head`, `alembic downgrade -1`, `alembic upgrade head`) before committing, and ensure `scripts/docker-entrypoint.sh` applies migrations on startup cleanly.
