# PillarOS development rules
- Implement the supplied specification phase by phase; record actual validation in PROGRESS.md.
- React/TypeScript/Vite frontend; FastAPI/SQLAlchemy backend; PostgreSQL in production.
- Never read or print local secrets, commit .env files, or mutate unrelated databases.
- All user-owned queries must be scoped to the authenticated user. Validate linked record ownership.
- Persist authoritative records; derive progress and actual time. Planned time is never actual time.
- Use UTC timestamps and user-local dates. Keep completion and imports transactional and idempotent.
- Test security boundaries, imports, timers, assessment scoring, revisions and backup integrity.
- Keep UI actions functional and show useful errors. Do not invent statistics.
