# Kinesis — Project Plan

> **Status:** Draft for review (M0 — Repository initialized, no application code yet).  
> **Companion docs:** [BACKLOG.md](./BACKLOG.md) · [AGENTS.md](./AGENTS.md)

---

## 1. Vision & Scope

**Kinesis** is a personal-first calisthenics and bodyweight workout tracker inspired by **Calistree**. It covers bodyweight strength and skills (parallettes, pull-up bar, dips, push-ups, squats, levers, handstands), weighted bodyweight, cardio, and mobility.

- **Day-1 Goal:** Replace manual tracking with a fast, offline-resilient PWA deployed online in a single lean container for personal use, seeded with the user's real history imported from Calistree.
- **Future Goal:** Cleanly structured so it can evolve into a public web app (multi-user auth, publish-safe media, PostgreSQL) and optionally be wrapped for Android with Capacitor — without rewriting the core domain or API.

### Non-Goals for v1
- Matching Calistree's 1,800+ filmed exercise library (focus on a curated ~80–150 core catalog).
- Building full signup/billing/social features before the personal product proves itself.
- Play Store publishing (deferred until after any potential public web release).
- Running heavy background services, message queues, or build pipelines on the VPS.

---

## 2. Feature Roadmap & Milestones

| Milestone | Theme | Highlights |
| :--- | :--- | :--- |
| **M0** | Governance, UX Design System & Bootstrap | Repo rules (`AGENTS.md`), `docs/DESIGN_SYSTEM.md` (Mobbin patterns + Stitch Design canvas), FastAPI & React/Vite PWA skeletons, Docker dev setup. |
| **M1** | Backend Core, Seed Catalog & Importer | Core SQLAlchemy schema & Alembic migration, curated ~100–130 exercise seed JSON with progression edges, REST APIs (exercises, routines, sessions/history), Calistree JSON importer (dry-run + placeholders + idempotent), full JSON backup/restore. |
| **M2** | MVP PWA Frontend | App shell & PWA manifest/SW, Exercise Library & Detail, Routine Builder (sections + weekly schedule), Active Workout Player (1-tap logging, unilateral L/R, modifiers, quick progression swap, extra exercises), drift-safe Rest/Hold timers, `IndexedDB` draft & offline write queue, History & Progress charts, Data Management UI. |
| **M3** | Containerization & AWS (Free Plan) Deploy | Production single-container image (1 Uvicorn worker, SQLite WAL volume), GitHub Actions CI multi-arch GHCR build, AWS EC2 Graviton (`t4g.micro`, Arm64) CLI provisioning + SSM Session Manager + `cloudflared` + Cloudflare Access runbook, 1 GB swap + backup cron (optional S3), live smoke test & real Calistree import. |
| **M4** | Calistree Magic | Equipment profiles, mastery tracking & conservative rule-based auto-progression suggestions (tendon/joint-safe), interactive Skill Tree / Progression DAG, weekly muscle & joint volume/recovery view, imported placeholder merge workflow. |
| **M5** | Publish-Ready Media & Public Web | Offline minimalist SVG/Lottie pose illustrations + public-domain static fallbacks, `publishable` media filter & attribution, multi-user auth (`Cf-Access-Authenticated-User-Email` or OAuth/OIDC) + PostgreSQL migration check, disclaimers & privacy policy. |

---

## 3. System Architecture & Infrastructure

Designed for an **AWS Free Plan EC2 Graviton (`t4g.micro`, Arm64, 1 GB RAM / 2 vCPU)** host:

```text
[Phone / Desktop Browser (PWA)]
       │  HTTPS (automatic, Cloudflare Edge)
       ▼
[Cloudflare Access (Email / Google Auth)]
       │  Zero open inbound ports on EC2 Security Group
       ▼
[cloudflared Tunnel (~25 MB RAM)]
       │  private Docker bridge network
       ▼
[Single Docker Container (~55 MB RAM)]
  ├── FastAPI + 1 Uvicorn worker
  │     ├── /api/v1/*  ──► SQLite (WAL mode) on persistent Docker volume
  │     └── /*         ──► Pre-built Vite React PWA static bundle
  └── Healthcheck: GET /api/v1/health

Management: AWS SSM Session Manager (keyless, zero port 22)
Backups:    Daily SQLite .backup + JSON export (+ optional S3 SSE-AES256)
```

### Stack Decisions
- **Backend:** Python 3.12+, **FastAPI**, **SQLAlchemy 2**, **Alembic**, **SQLite (WAL mode)**, **`pytest` + `pytest-cov`**. Plays to the owner's Python proficiency and keeps migration to PostgreSQL clean later.
- **Frontend:** **TypeScript**, **React**, **Vite PWA**, **Tailwind CSS**, **`vitest`**. API types generated automatically from FastAPI's OpenAPI schema via **`openapi-typescript`** to prevent frontend/backend drift.
- **Deployment:** Single multi-stage `Dockerfile` (multi-arch `linux/amd64,linux/arm64`) serving static PWA assets and `/api/v1/*` from a single Uvicorn worker on Amazon Linux 2023 (`t4g.micro`, `CpuCredits=standard`, IMDSv2 hop limit 2).
- **Access Protection:** **Cloudflare Tunnel + Cloudflare Access** at the edge + **AWS SSM Session Manager** for ops — zero open inbound ports on the EC2 Security Group, free HTTPS, and no custom auth system needed in v1.

### Hard Operational Constraints (Lean `t4g.micro` / AWS Free Plan)
1. **Never build on the EC2 host:** Running `npm run build` / Vite or compiling Python wheels on `t4g.micro` burns burst CPU credits and risks OOM. Always build images locally or in **GitHub Actions** (pushing to GHCR) and only `docker pull` + run on EC2.
2. **Enforce `CpuCredits=standard`:** Prevents silent T4g unlimited surplus CPU credit billing if anything spikes.
3. **Add 1 GB swap** on the host as OOM safety headroom, and set an AWS Budget alert in `us-east-1`.
4. **1 Uvicorn worker only** in production to stay comfortably inside ~55–80 MB RSS (total with `cloudflared`).
5. **Automated backups:** Periodic SQLite `.backup` snapshots plus schema-versioned JSON export downloads (with optional encrypted S3 upload via IAM instance profile).

### Offline Strategy (v1)
- Service worker caches the app shell and exercise catalog for fast offline startup at parks or gyms.
- Active workout state persists on **every tap** in browser `IndexedDB` so a killed tab or locked phone never loses a session.
- Completed sessions enqueue in an `IndexedDB` offline write queue and sync automatically once connectivity returns.

---

## 4. Domain & Data Model

### Core Design Rule: Variants vs. Modifiers
- **Biomechanical variants = separate `exercises` rows (progression nodes):** If a variation changes joint angles, lever arm, or muscle recruitment enough to warrant its own PR and progression level, it is its own exercise (e.g., *Incline Push-up*, *Push-up*, *Wide Push-up*, *Diamond Push-up*, *Pike Push-up*, *Decline Push-up*).
- **Load & execution adjustments = modifiers on `routine_exercises` / `session_sets`:** Added weight (e.g., `12 kg` for `2×6 kg` squats or weighted dips), resistance band assistance, equipment override (e.g., push-ups on `parallettes` vs. `floor`), tempo, RPE, and notes do **not** create duplicate exercises.

### Routine vs. Session vs. History
- **Routine (The Plan):** Reusable workout template with optional weekday schedule, ordered sections (`warmup`, `main`, `cooldown`), and expected sets/reps/duration/weight/rest.
- **Session (An Instance):** A specific workout linked to an optional `routine_id` (`NULL` allowed for ad-hoc workouts), recording actual sets, reps, holds, modifiers, skipped sets, and extra exercises added on the fly. Editing a session never mutates the routine template.
- **History:** Chronological log of completed sessions powering progress charts, PRs, and *"last time you did this"* hints in the active workout player.

### Planned Tables

| Table | Key Columns | Notes |
| :--- | :--- | :--- |
| `users` | `id`, `email`, `display_name`, `created_at` | Seeded with 1 user in v1; all user-owned tables include `user_id` FK for clean multi-user expansion. |
| `exercises` | `id`, `slug`, `name`, `aliases_json`, `movement_family`, `description`, `form_cues_json`, `measurement_type` (`reps` \| `hold_seconds` \| `duration_seconds` \| `reps_unilateral` \| `hold_unilateral`), `default_equipment_json`, `primary_muscles_json`, `secondary_muscles_json`, `joints_json`, `difficulty`, `mastery_criteria_json`, `origin` (`system` \| `imported_placeholder` \| `user_custom`), `owner_user_id` (nullable) | Distinct biomechanical movement / DAG node. Full UTF-8 support for multilingual names & aliases. |
| `exercise_media` | `id`, `exercise_id`, `media_type` (`svg_animation` \| `lottie` \| `static_image` \| `video_loop` \| `youtube_ref`), `url_or_path`, `license`, `attribution`, `publishable`, `sort_order` | Decouples media from exercise data; `publishable=false` isolates personal YouTube references. |
| `exercise_relations` | `id`, `from_exercise_id`, `to_exercise_id`, `relation_type` (`progression` \| `regression` \| `variation` \| `prerequisite`) | Directed edges enabling ordered lists in v1 and an interactive skill tree DAG in M4. |
| `equipment_profiles` | `id`, `user_id`, `name`, `equipment_json`, `is_default` | e.g., Home, Park, Parallettes, Travel. |
| `routines` | `id`, `user_id`, `name`, `description`, `scheduled_weekdays_json`, `is_archived`, `created_at`, `updated_at` | Saved workout templates. |
| `routine_exercises` | `id`, `routine_id`, `exercise_id`, `section` (`warmup` \| `main` \| `cooldown`), `sort_order`, `target_sets`, `target_reps`, `target_duration_seconds`, `target_weight_kg`, `target_rest_seconds`, `equipment_override`, `notes` | Planned prescription per exercise. Duration stored in seconds, formatted as `40s` or `15:00`. |
| `sessions` | `id`, `user_id`, `routine_id` (nullable), `name`, `started_at`, `ended_at`, `paused_duration_seconds`, `notes`, `external_source` (nullable), `external_id` (nullable) | Unique constraint on `(user_id, external_source, external_id)` for idempotent imports. |
| `session_exercises` | `id`, `session_id`, `exercise_id`, `routine_exercise_id` (nullable), `section`, `sort_order`, `notes` | Instance of each exercise performed in a session (supports ad-hoc extras). |
| `session_sets` | `id`, `session_exercise_id`, `set_order`, `reps`, `reps_other_side`, `duration_seconds`, `duration_other_side`, `weight_kg`, `weight_other_side`, `length_m`, `band_assistance`, `tempo`, `rpe`, `is_eccentric`, `is_skipped`, `completed_at` | First-class support for isometric holds, unilateral L/R (*OS*), elevation/length, added weight, bands, eccentrics, and skipped sets. |

---

## 5. Exercise Catalog, Media & Calistree Importer Spec

### Real Baseline (from Owner's Export)
- **Source inspected (read-only):** `calistree-sessions-export.json` (kept outside git)
- **Volume:** **346 sessions** spanning **2024-08-14 → 2026-12-30**
- **Exercises:** **122 unique listed** (**117 with at least 1 recorded set**) — fits cleanly inside the ~100–130 curated catalog target.
- **Confirmed schema details:**
  - Session keys: `name`, `notes`, `startingTime`, `endingTime`, `pausedDuration`, `sessionContent[]` (ms Unix epoch timestamps).
  - Item keys: `exerciseName`, `notes`, `recordedSets[]`.
  - Set keys: `id`, `reps`, `repsOS`, `time`, `timeOS`, `weight`, `weightOS`, `length`, `isEccentric`, `isSkipped`, `isActive`, `activeUpdateTime`, `skippedUpdateTime`.

### Importer Rules
1. **Dry-run preview:** Report total sessions, mapped exercises, unmapped exercises, and skipped duplicates before committing.
2. **Skip unperformed template rows:** Ignore `sessionContent` entries where `recordedSets` is empty (`[]`) by default (Calistree dumps ~45 routine exercises per session).
3. **Unilateral & extra metrics:** Map `repsOS` → `reps_other_side`, `timeOS` → `duration_other_side`, `weightOS` → `weight_other_side`, `length` → `length_m`, `isEccentric` → `is_eccentric`, `isSkipped` → `is_skipped`.
4. **Aliases & normalization:** Match against `slug` and `aliases_json`; support optional normalization (e.g., `Weighted pullup` → `Pullup` preserving `weight_kg`). Full UTF-8 support for custom multilingual names (e.g., Portuguese).
5. **No data loss:** Unmapped exercises trigger a warning and create `origin = "imported_placeholder"` rows (can be merged into canonical exercises later in M4).
6. **Idempotency:** Use `external_source = "calistree"` and a deterministic `external_id` (e.g., `startingTime` epoch ms) so re-running imports never duplicates sessions.
7. **Privacy:** Real export files are git-ignored; automated tests use minimal synthetic JSON fixtures only.

### Media Strategy (Hybrid)
- **Personal MVP (M1–M2):** Form cues + optional public-domain static images (`free-exercise-db` where matching) + optional `youtube_ref` links marked `publishable = false`.
- **Publish-ready (M5):** Minimalist offline SVG/Lottie pose illustrations for core ~80–120 calisthenics movements, plus clean filtering of `publishable = false` items.

---

## 6. Planned Repository Structure

```text
kinesis/
├── AGENTS.md              # LLM agent rules (git flow, testing, UX, resources)
├── BACKLOG.md             # Checkbox task backlog (T-001..T-033)
├── PLAN.md                # This architecture & product plan
├── README.md              # Project overview & quick links
├── backend/               # FastAPI, SQLAlchemy 2, Alembic, seed catalog, pytest
│   ├── app/
│   │   ├── api/v1/
│   │   ├── core/
│   │   ├── db/
│   │   ├── models/
│   │   ├── schemas/
│   │   ├── services/
│   │   └── main.py
│   ├── alembic/
│   ├── data/              # Public/curated seed JSON (no personal exports)
│   └── tests/
│       └── fixtures/      # Synthetic anonymized test fixtures
├── frontend/              # React, TypeScript, Vite PWA, Tailwind, vitest
│   ├── public/
│   └── src/
│       ├── api/           # OpenAPI-generated TS types + client
│       ├── components/    # Shared UI primitives matching DESIGN_SYSTEM.md
│       ├── db/            # IndexedDB draft & offline write queue
│       ├── features/      # Exercises, Routines, WorkoutPlayer, History, Data
│       └── test/
├── docs/                  # DESIGN_SYSTEM.md, wireframes, ADRs
├── deploy/                # Production compose, cloudflared notes, backup script
└── scripts/               # Dev helpers, OpenAPI typegen, seed/import CLIs
```

---

## 7. UX & Design Principles

- **Consistency first:** Establish `docs/DESIGN_SYSTEM.md` (`T-002`) before writing feature screens, referencing real-world fitness app patterns via **Mobbin** and exploring key layouts on a **Stitch Design** canvas.
- **Outdoor & chalk-hand ergonomics:** Dark-mode default with high outdoor contrast, `>= 48px` tap targets, minimal keyboard typing (one-tap `+`/`-` and *"same as last time"*).
- **Drift-safe timers:** Rest and isometric hold timers compute remaining/elapsed time from wall-clock timestamps (`Date.now()`), never naive `setInterval` ticks, so Android Chrome screen-lock throttling cannot break timing. Use Web Wake Lock where supported.
- **Resilient active session:** Persist every set tap immediately to `IndexedDB`.

---

## 8. Key Risks & Mitigations

| Risk | Mitigation |
| :--- | :--- |
| **Unexpected AWS charges / OOM on `t4g.micro`** | Build images off-host (CI → GHCR), set `CpuCredits=standard`, run 1 Uvicorn worker, add 1 GB swap, avoid Elastic IPs/ALBs/NAT, and configure a monthly AWS Budget alert in `us-east-1`. |
| **Losing real workout history** | Schema-versioned JSON export/import from M1, periodic SQLite `.backup` cron, idempotent importer, never mutate history destructively. |
| **Public exposure of single-user API** | Put container behind Cloudflare Tunnel + Cloudflare Access with zero open inbound ports. |
| **Tendon/joint overload from naive progressions** | Include warmup/cooldown sections, track joint stress tags, and require conservative multi-session mastery thresholds (with form/RPE) before suggesting level-ups. |
| **Copyright / ToS issues if publishing** | Track `license`, `attribution`, and `publishable` flag per media row; keep personal YouTube links non-publishable and author original form cues. |
| **Frontend/backend contract drift** | Auto-generate TypeScript types from FastAPI OpenAPI schema on API changes. |
