# Kinesis — Backlog

Track progress using task IDs (`T-XXX`). Reference the task ID in branch names and commit messages. Only mark a task `- [x]` once it is merged and verified on `main` (see [AGENTS.md](./AGENTS.md)).

---

## MX — Live Tasks
- [x] In the AGENTS.md, add a new behavior for creating migration scripts for schema changes. Alembic migrations should be generated whenever a schema change is made to the SQLAlchemy models. 


---

## M0 — Governance, UX Design System & Repo Bootstrap

- [x] **T-001** Initialize repository with `PLAN.md`, `BACKLOG.md`, `AGENTS.md`, `README.md`, and `.gitignore`.
  - *Acceptance:* Docs reflect all agreed architecture/workflow decisions; clean initial commit on `main`.
- [x] **T-002** Define UX wireframes and `docs/DESIGN_SYSTEM.md` (referencing Mobbin patterns & Stitch Design canvas).
  - *Acceptance:* Color tokens (dark-mode default, outdoor high contrast), typography, spacing, `>= 48px` touch-target rules, core primitives, and key screen flows (Library, Routine Builder, Active Workout Player, History) documented.
- [x] **T-003** Bootstrap Python FastAPI backend (`pyproject.toml`, SQLAlchemy 2, Alembic, `/api/v1/health`, `pytest` + `pytest-cov`, `ruff`/`mypy`).
  - *Acceptance:* Tests run and pass with coverage output; health endpoint responds `200 OK`; dev dependencies pinned.
- [x] **T-004** Bootstrap React + TypeScript + Vite PWA frontend (Tailwind tokens from `DESIGN_SYSTEM.md`, `vitest`, OpenAPI typegen script).
  - *Acceptance:* Production build succeeds; sample component test passes in `vitest`; `openapi-typescript` script configured.
- [x] **T-005** Add multi-stage `Dockerfile`, `docker-compose.yml` (local dev), and helper scripts (`scripts/`).
  - *Acceptance:* Single container serves both built PWA assets and `/api/v1/health` locally on one port.

## M1 — Backend Core, Seed Catalog & Calistree Importer

- [x] **T-006** Implement core DB models and initial Alembic migration (`users`, `exercises`, `exercise_media`, `exercise_relations`, `equipment_profiles`, `routines`, `routine_exercises`, `sessions`, `session_exercises`, `session_sets`).
  - *Acceptance:* Migration upgrades/downgrades cleanly on SQLite; WAL mode and FK constraints enabled; default single user seed works.
- [x] **T-007** Author curated calisthenics seed catalog JSON (~100–130 exercises prioritized around core bodyweight/parallettes/bar/mobility movements + progression edges) and idempotent seed script.
  - *Acceptance:* Re-running seed script creates zero duplicates; original/public-domain cues; UTF-8 safe; progression/regression edges validated (no broken refs or self-loops).
- [x] **T-008** Implement Exercises & Progression Relations API (CRUD, search, filter by movement family / equipment / origin, custom user exercises, media rows).
  - *Acceptance:* Full CRUD + filter tests pass (`>= 85%` coverage); relations endpoint returns ordered regressions/progressions/variations.
- [x] **T-009** Implement Routines API (CRUD, archive, ordered sections `warmup`/`main`/`cooldown`, weekday schedule, targets for reps/seconds/minutes/weight/rest).
  - *Acceptance:* Tests cover ordering, section updates, validation, and non-destructive editing relative to past sessions.
- [x] **T-010** Implement Sessions & History API (start from routine or ad-hoc, log/update/delete sets & extra exercises, pause duration, complete session, history listing, per-exercise history & last-performed lookup).
  - *Acceptance:* Supports unilateral L/R, holds, duration, weight, length, band assistance, tempo, RPE, eccentric, and skipped sets; modifying a session never mutates its routine template.
- [x] **T-011** Implement Calistree JSON Importer (CLI + API endpoint).
  - *Acceptance:* Dry-run preview with unmapped warnings; skips empty `recordedSets: []` by default; maps `repsOS`/`timeOS`/`weightOS`, `length`, `isEccentric`, `isSkipped`; alias/normalization map (e.g., `Weighted pullup` → `Pullup` keeping weight); creates `imported_placeholder` for unmapped UTF-8 names; idempotent on `(user_id, external_source, external_id)`; tested with small synthetic fixtures only.
- [x] **T-012** Implement schema-versioned full JSON Export & Import backup endpoints.
  - *Acceptance:* Round-trip export → fresh DB import preserves routines, custom/placeholder exercises, relations, sessions, and sets without duplication.

## M2 — MVP PWA Frontend

- [x] **T-013** Build app shell, bottom navigation, theme tokens, shared UI primitives, and PWA manifest/service worker.
  - *Acceptance:* Matches `docs/DESIGN_SYSTEM.md`; installable PWA; app shell loads offline.
- [x] **T-014** Build Exercise Library & Exercise Detail views (search, filters, form cues, progression/regression links, media slot + non-publishable personal reference link, custom exercise creation).
  - *Acceptance:* Fast filtering; displays UTF-8 names/aliases and `imported_placeholder` badge when applicable.
- [x] **T-015** Build Routines list & Routine Builder/Editor (sections, targets for reps/hold seconds/cardio minutes/weight/rest, weekday tags, reorder controls).
  - *Acceptance:* Create, edit, archive, and duplicate routines with zero keyboard friction for numeric adjustments.
- [x] **T-016** Build Active Workout Player (start from routine or ad-hoc, 1-tap set logging, "last session" reference, unilateral L/R inputs, weight/modifier edits, quick progression swap, add extra exercise).
  - *Acceptance:* All tap targets `>= 48px`; minimal typing; swapping an exercise or adding sets never mutates the routine template.
- [x] **T-017** Build wall-clock Rest & Hold Timers (countdown + stopwatch, audio/vibration alert, Web Wake Lock where supported).
  - *Acceptance:* Uses `Date.now()` timestamps so timers stay accurate after tab backgrounding or phone screen lock (covered by unit tests with mocked clock).
- [x] **T-018** Add `IndexedDB` active-session draft persistence & offline completed-session sync queue.
  - *Acceptance:* Reloading mid-workout restores draft intact; completing a session offline queues and syncs idempotently when back online.
- [x] **T-019** Build Workout History & Per-Exercise Progress Charts (session log, PR badges, reps/hold/weight/volume trends).
  - *Acceptance:* Handles both rep-based and time-based exercises plus unilateral sets accurately.
- [x] **T-020** Build Data Management screen (Calistree JSON import UI with dry-run & unmapped review + Kinesis JSON backup export/restore).
  - *Acceptance:* Clear preview summary before commit; one-click backup download.

## M3 — Containerization & AWS (Free Plan) Deployment

- [x] **T-021** Tune production single-container image (1 Uvicorn worker, SQLite WAL persistent volume, container memory limit & healthcheck for lean `t4g.micro` hosting).
  - *Acceptance:* Runs smoothly within ~70–120 MB RSS; DB persists across container restarts.
- [x] **T-022** Add GitHub Actions CI workflow (run full backend + frontend tests, coverage report, build & push multi-arch `linux/amd64,linux/arm64` Docker image to GHCR).
  - *Acceptance:* Image builds in CI — never on the EC2 `t4g.micro` host.
- [x] **T-023** Write AWS (Free Plan) EC2 Graviton deployment runbook & CLI scripts (`deploy/README.md`, `deploy/aws-provision.sh`, `docker-compose.prod.yml`, `cloudflared` + Cloudflare Access, SSM Session Manager, 1 GB swap & SQLite `.backup` + optional S3 cron script).
  - *Acceptance:* Reproducible step-by-step setup with zero open inbound ports and `CpuCredits=standard`.
- [ ] **T-024** Provision EC2 `t4g.micro` via AWS CLI, smoke-test live deployment behind Cloudflare Access, and import real Calistree history.
  - *Acceptance:* PWA installs on phone, verifies edge auth, imports full personal history cleanly, and persists after restart.

## M4 — Calistree Magic (Progressions, Skill Tree & Recovery)

- [x] **T-025** Implement Equipment Profiles (CRUD + filter catalog/routines by active profile).
- [x] **T-026** Implement Exercise Mastery tracking & conservative rule-based Auto-Progression suggestions (respects RPE/form quality and multi-session thresholds for tendon/joint safety).
- [x] **T-027** Build interactive Skill Tree / Progression DAG visualization per movement branch (*Locked → Working On → Mastered*).
- [x] **T-028** Build Weekly Muscle & Joint Volume / Recovery view.
- [x] **T-029** Add Placeholder Exercise Merge/Cleanup workflow (re-link `imported_placeholder` history to canonical exercises cleanly).

## M5 — Media & Public Web Readiness

- [x] **T-030** Add minimalist offline SVG/Lottie pose illustrations for core calisthenics movements + public-domain static fallbacks.
- [x] **T-031** Enforce `publishable` media filtering & license/attribution display for public mode.
- [x] **T-032** Add multi-user auth support (Cloudflare Access email header or OAuth/OIDC) and verify PostgreSQL migration path.
- [x] **T-033** Add health/injury liability disclaimer, privacy policy, and public landing/onboarding flow.
