# PillarOS implementation progress

Updated: 2 December 2026. This file distinguishes implemented behavior from external release verification. Test accounts and screenshots come from disposable test databases; no example progress is inserted into the user's workspace.

## Phase 0 — implemented locally

- Inspected the empty repository before application code; created AGENTS.md, IMPLEMENTATION_PLAN.md, architecture, ER and import documentation.
- React/strict TypeScript/Vite/Tailwind frontend and modular FastAPI/SQLAlchemy backend, locked npm and uv dependencies, environment validation, Neon TLS and bounded connection pool.
- Health endpoints and explicit Alembic migration; no automatic schema changes at API startup.
- Migration: `81906db262cb_initial_normalized_workspace_schema.py`, 23 normalized application tables, constraints, indexes and reversible downgrade.
- Verification: frontend and API served locally; migration upgrade/check/downgrade/reapplication passed on disposable SQLite and PostgreSQL 16.
- External limit: the user's Neon credentials have not been supplied or used.

## Phase 1 — implemented

- Registration/login/logout, HttpOnly JWT access cookies, rotating hashed refresh tokens, CSRF/origin checks, bounded authentication rate limits, profile/preferences, password change and confirmed account deletion.
- Optional pillar onboarding, protected shell, collapsible desktop/mobile navigation, persistent dark/light/system themes and editable accent.
- Important files: backend/app/core/security.py, routers/auth.py, frontend/src/app/, features/Auth.tsx, Onboarding.tsx, Settings.tsx.
- Verification: expiry, replay, wrong token type/signature, logout/password-change revocation and cross-user isolation pass. Browser registration, reload, logout/login and theme switching pass.
- Limit: email verification and password recovery remain documented future extensions, as permitted by the specification.

## Phase 2 — implemented

- Pillar creation/editing/order/priority/color/icon/target/archive/confirmed deletion; roadmap creation/edit/export/delete; manual weeks/days/topics, collapsible tree/list/cards, topic status/bookmarks/remarks/exercises and resources.
- Mastery-derived progress excludes archived topics/pillars. Active week is derived from the earliest pending week. Parent progress and daily statistics use authoritative rows.
- Important files: models/entities.py, routers/content.py, services/progress.py, services/deletion.py, features/Pillars.tsx, Roadmaps.tsx.
- Verification: manual hierarchy, mastery, ownership, archive exclusion and linked-note cleanup pass. Browser import-to-study flow and topic remarks persist.

## Phase 3 — implemented

- Server-validated JSON, topic/assessment CSV and deterministic Markdown, combined curricula, drag/drop upload, detailed preview, safe links, size/depth/count limits, destination selection, create/merge/update/skip, atomic writes and import history.
- Update retains existing topic identity, progress, notes, revision entries and assessment snapshots. Omitted existing content is retained.
- Samples: examples/roadmap.json, roadmap.csv, assessment.csv, roadmap.md. Grammar: docs/IMPORT_SCHEMA.md.
- Important files: schemas/imports.py, services/importer.py, routers/imports.py, features/Importer.tsx.
- Verification: all formats, duplicate IDs/imports, progress preservation, merge/skip, safe URLs, canonical export round-trip, invalid import rollback and 50-question assessments pass.
- Limit: arbitrary prose/PDF conversion is intentionally outside the core specification. Reordering existing week/day numbers into conflicting numbers is rejected transactionally.

## Phase 4 — implemented

- Today statistics, time-block session editor, linked topics, timeline/list/week views, accessible drag sorting, overlap warnings, edit/reschedule/duplicate/delete/skip, atomic batch saving, deterministic suggestions and reusable schedule templates.
- Suggestions account for pending/priority topics, active weeks, due revisions, weekly target deficits, existing time blocks, breaks and remaining DSA allocation.
- Completion is idempotent; explicit topic mastery/revision is synchronized in one transaction. Time already recorded is retained instead of disappearing during rescheduling/deletion.
- Important files: schemas/planner.py, routers/planner.py, features/Planner.tsx, features/planner/SessionComponents.tsx.
- Verification: overlap, atomic batch validation, safe completion, no planned-time inflation and deterministic scheduling pass. Weekly editing/templates and keyboard sorting are covered by browser checks.

## Phase 5 — implemented

- Timestamp-based persisted focus intervals, start/pause/resume/finish, custom and Pomodoro targets, autosaved session notes, linked revision action, actual/planned separation and daily DSA warnings/recorded override.
- Database partial unique index plus user-row locking prevents multiple active timers. Multiple tabs read the same server timer.
- Important files: services/time_tracking.py, routers/planner.py, features/Focus.tsx.
- Verification: timer reload, pause exclusion, duplicate timer prevention, DSA budget, concurrent starts and concurrent completion pass, including real PostgreSQL connections.
- Limit: focus runs until explicitly paused/finished; browser target reminders require an open browser and do not block external sites.

## Phase 6 — implemented

- Weekly independent answering, question navigation/all-question view, Markdown answers/remarks, bookmarks/skip, serialized autosave, save/resume, separate self-evaluation, weighted 0/partial/full marks, zero for unanswered questions, threshold and results.
- Submitted history is immutable and snapshots prompts/marks. Retakes, weak-question retakes and comparison via attempt history are supported.
- Practical descriptions/criteria/rubric/repository/notes/completion and bounded self-scores remain distinct from oral scores.
- Important files: routers/assessments.py, features/Assessments.tsx, features/assessments/AttemptWorkspace.tsx.
- Verification: 50-question scoring, unanswered handling, immutable history across updates, weak revision scheduling and separate practical scores pass. Browser answering/submission returns the expected score.

## Phase 7 — implemented

- Deduplicated topic/question revision, configurable intervals, Forgot/Difficult/Good/Easy progression, persisted events, due/overdue/upcoming/weak/reviewed/retired views and final-stage retirement.
- Due dates are calculated in the user's IANA timezone; no background worker is required.
- Important files: services/revisions.py, routers/revisions.py, features/Revisions.tsx.
- Verification: deduplication and interval/feedback calculations pass. Browser revision feedback is covered.

## Phase 8 — implemented

- Real curriculum/focus/targets/session/assessment/revision statistics, activity heatmap, planned-versus-actual chart, topic distribution, time-by-pillar chart, score trend and upcoming workload.
- Date-range/pillar filters, per-user widget visibility/order/reset, search, centralized resource library and paginated collections.
- Notes support pinned/searchable Markdown, edit/split/preview, visible autosave status and update time. Autosave serializes writes, saves edits made during an in-flight request, and flushes on navigation.
- Important files: routers/analytics.py, features/Dashboard.tsx, Notes.tsx, Resources.tsx, hooks/useAutosave.ts, lib/api.ts.
- Verification: local-midnight and DST interval accounting, safe Markdown and autosave race/navigation tests pass. Browser resource completion, note persistence, theme and dashboard preference checks are included.

## Phase 9 — frontend deployed; backend deployment pending

- Versioned credential-free JSON backup, bounded validation and preview, owner-safe UUID mapping, atomic/idempotent restoration, canonical roadmap exports and study-time CSV.
- Setup/deployment/security documentation, reproducible disposable PostgreSQL verification script, strict TypeScript production build, API/component/browser tests and desktop/light/mobile screenshots.
- API tests use temporary SQLite files or newly created schemas in a dedicated `pillaros_test` PostgreSQL database; browser tests use a separate disposable API/database. No tests use the user's Neon URL.
- Final validation is complete; results are recorded below.

## Verification evidence

- PostgreSQL 16: **37/37 backend tests passed** in the final combined suite (76.69 seconds), including real multi-connection concurrency checks and active-week calculations.
- SQLite: 33 backend tests passed before PostgreSQL-specific concurrency checks and the active-week regression were added.
- Frontend: **8/8 component tests passed** (safe Markdown, form validation, autosave navigation/races/errors).
- End to end: **2/2 scenarios passed against the production build** (1.3 minutes). The first covers registration/import/topic/session/timer/assessment/notes/export/theme/mobile/re-login. The second covers weekly editing/templates, keyboard sorting, resource completion, daily remarks on navigation, revisions, dashboard preferences, settings and validated backup restoration.
- Migration: SQLite and PostgreSQL upgrade, schema comparison, downgrade and reapplication passed.
- Build: strict TypeScript plus Vite production build passes. Non-blocking upstream Zod annotation warnings and a >500 kB bundle warning remain.
- Dependency audit: zero known npm vulnerabilities after updating the test dependency. One upstream Starlette/httpx deprecation warning appears in API tests.
- Hosting preparation: Render Blueprint and Vercel routing template pass their published configuration schemas. Staged filenames exclude local secrets, databases, dependencies and generated outputs; a credential-pattern scan passed before publication.
- Vercel frontend: production build READY, with live browser checks returning HTTP 200 for `/` and `/login` and no JavaScript page errors. Render service `pillaros-api-j82q` has been created with a generated JWT secret and explicitly approved empty database URLs. Its initial startup failed the expected production PostgreSQL validation. A Vercel API rewrite now targets the actual Render URL. Database environment setup, migrations and healthy API verification remain pending. See [deployment status](docs/DEPLOYMENT_STATUS.md) for exact targets and continuation steps.
- Deployment follow-up: startup settings errors hide input values; the secret-redaction regression and authentication smoke test both pass (2/2, isolated local database). The Vercel API rewrite also passes the published configuration schema. The sandboxed ASGI test stalled; the same two checks passed outside the sandbox, and the stalled process was stopped.
- First-deploy initialization: opt-in server-side Alembic initialization reuses the inspected direct connection under an advisory lock, refuses non-empty/unrelated or partially migrated databases, and is disabled by default. Disposable PostgreSQL verification passed **44/44 backend tests**, including concurrent initialization and preservation of unrelated data; the migration upgrade/check/downgrade/reapplication cycle also passed. Live database connectivity is verified; schema initialization and final application verification are the current release step.
- Shared-database schema isolation: all 23 ORM tables, foreign keys, indexes, Alembic DDL, and `alembic_version` now isolate into a dedicated non-public PostgreSQL schema (`DATABASE_SCHEMA=pillaros` by default; `schema_translate_map` maps it to `None` on SQLite and per-test schemas in disposable PostgreSQL tests without relying on `search_path`). `bootstrap.py` inspects only the target schema so unrelated schemas and tables such as `public.users` and `public.alembic_version` remain untouched, while still refusing non-empty or divergent target schemas. Disposable PostgreSQL 16 verification (`./scripts/verify_postgres.sh`) passed **53/53 backend tests**, including shared-database preservation of `public.*`, runtime writes with `search_path=public`, custom non-public schemas, `alembic check` against a shared DB, and the `upgrade -> check -> downgrade -> upgrade` migration cycle.
- Bulk import and backup-restore responsiveness: switched `import_preview`, `import_confirm`, `preview_restore`, and `restore` endpoints from `async def` to sync `def` so synchronous multipart DB work runs in FastAPI's worker threadpool instead of blocking uvicorn's single-worker asyncio event loop (which previously caused Render's 5-second `/api/v1/health` checks to time out and restart the instance mid-import). Eliminated row-by-row `SELECT`/`db.flush()` round-trips in `importer.py` (`preview`/`persist`) and `backup.py` (`restore`) using preloaded scoped lookups, pre-assigned UUIDs (`uid()`), and per-table/level `db.add_all()` + `db.flush()` batches. Verified on SQLite (`46 passed, 8 skipped` in 30.38s) and disposable PostgreSQL 16 (`./scripts/verify_postgres.sh`: Alembic migration cycle + **54/54 backend tests** in 53.48s, including `test_large_multi_pillar_import_and_backup_restore` covering 5-pillar / 2,000-question import across `create`/`merge`/`update`/`skip` modes plus full backup/restore idempotency).

## Remaining work and operational limits

- Deploy the shared-database schema-isolation backend update to Render (`pillaros-api-j82q`), temporarily enable `PILLAROS_INITIALIZE_EMPTY_DATABASE=true` once to initialize only the isolated `pillaros` schema in the existing Neon database (preserving existing `public.*` tables/data/history), then set `PILLAROS_INITIALIZE_EMPTY_DATABASE=false` again.
- Verify registration, login, HttpOnly cookies/CSRF, import, timer, assessment, and backup workflows end-to-end through `https://pillaros-ai.vercel.app`.
- Use one API worker with the in-process rate limiter; configure shared reverse-proxy limiting before horizontal scaling.
- Real-device/accessibility review and production load testing remain prudent release verification; local Chromium coverage is not a formal accessibility certification.
- Phase 10 optional features (PWA, server reminders, application/interview tracker) are deliberately pending. Core use does not require them.
