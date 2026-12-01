# Architecture

PillarOS is a modular monolith: a React single-page client communicates with a synchronous FastAPI application at /api/v1. SQLAlchemy owns relational persistence. PostgreSQL (Neon) is the deployment target; an explicit SQLite development URL supports offline development and isolated tests. Alembic migrations are run explicitly, never at startup.

Authentication uses HttpOnly SameSite=Lax JWT access and opaque rotating refresh cookies, plus an origin check and a double-submit CSRF token on authenticated writes. Passwords use Argon2id. Refresh hashes are stored server-side. User-row locking serializes timer operations on PostgreSQL; a database constraint permits at most one open focus interval per user. Every linked object is resolved within the current owner.

Roadmap content is normalized into weeks, days, topics, resources, assessments and questions. Learning progress remains on stable topic rows during import updates. Assessments snapshot prompts and marks per attempt so future curriculum edits do not rewrite history. Imports and session completion commit atomically. Statistics derive from recorded focus intervals and explicit manual confirmations, never planned durations.

UTC timestamps are stored internally; selected IANA timezones define analytics boundaries. Notes use Markdown with raw HTML disabled and safe link schemes. Server validation limits import size/depth/count and URLs.

The application uses no AI service, queue, Redis, paid infrastructure or background scheduler. Revision due dates are queried from persisted records.

Operational constraints: in-process rate limits assume one application worker; put a shared rate limiter at the reverse proxy before scaling to multiple workers. Password recovery/email verification are future extensions. Deploy frontend and API at one origin behind TLS.
