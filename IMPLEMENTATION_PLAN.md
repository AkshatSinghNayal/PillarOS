# Implementation plan

Source: supplied PillarOS master specification, 2 December 2026.

0. Establish repository, modular architecture, dependencies, configuration, migrations and health checks.
1. Secure cookie authentication, rotating refresh sessions, profile/preferences and responsive themed shell.
2. Normalized pillars/roadmaps/weeks/days/topics, resources and Markdown notes with real progress.
3. Validated canonical JSON/CSV/Markdown import, preview, transactional conflict handling and examples.
4. Today and weekly planner, linked sessions, deterministic suggestions, templates, overlap warnings.
5. Server-authoritative focus intervals, pause/resume, idempotent completion, daily budgets.
6. Weekly self-assessments, saved answers, immutable submitted history, practical scores.
7. Deduplicated spaced revision and persisted review history.
8. Real dashboard/analytics, filters and persisted layout preferences.
9. Backup/restore, tests, responsive/browser verification and deployment documentation.

Each phase is marked implemented, partial or pending in PROGRESS.md. External Neon verification requires a user-supplied isolated database; local tests use a disposable SQLite database, with PostgreSQL migration verification when a local server is available. No automatic migrations run on application startup.
