# PillarOS

**Build. Learn. Become.** A private, multi-user engineering learning workspace built with React, TypeScript, Vite, FastAPI and SQLAlchemy.

Pillars, structured curricula, daily and weekly planning, a persistent focus timer, self-assessments, spaced revision, Markdown notes, resources, real study analytics, and portable backups are implemented. See [PROGRESS.md](PROGRESS.md) for acceptance evidence and remaining release verification. No AI subscription or paid service is required.

## Run locally

Requirements: Node.js 22.12+ and Python 3.12+, with [uv](https://docs.astral.sh/uv/).

From the repository root:

```sh
python3 scripts/init_local.py
uv sync --project backend --frozen
npm --prefix frontend ci
```

The initializer creates a private, ignored `.env` with a random signing secret and an explicit **local SQLite development database**. It preserves any existing `.env`. SQLite is for local development and disposable tests; PostgreSQL is the production target.

Start the API in one terminal:

```sh
cd backend
uv run --frozen alembic upgrade head
uv run --frozen uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Start the frontend in another terminal:

```sh
cd frontend
npm run dev
```

Open [PillarOS](http://localhost:5173). Create your own account, choose optional pillars or start empty, and import a file from `examples/`. No demo statistics or default account are inserted. API documentation is at [localhost:8000/docs](http://localhost:8000/docs).

## Connect Neon

Use either a **dedicated database** or a **dedicated PostgreSQL schema** (`DATABASE_SCHEMA=pillaros` by default). All PillarOS tables, foreign keys, indexes, and `alembic_version` are explicitly schema-qualified inside `pillaros` (never `public`) so existing projects' tables and migration histories in `public` remain untouched. No Neon connection has been made during local implementation.

Edit the local `.env` using `.env.example` as a guide. Never put these values in frontend variables or commit them:

```dotenv
DATABASE_URL=postgresql+psycopg://USER:PASSWORD@HOST-pooler/DB?sslmode=require
MIGRATION_DATABASE_URL=postgresql+psycopg://USER:PASSWORD@HOST/DB?sslmode=require
DATABASE_SCHEMA=pillaros
JWT_SECRET=<at-least-32-random-characters>
FRONTEND_URL=http://localhost:5173
APP_ENV=development
```

Use the pooled endpoint for API requests and direct endpoint for Alembic, following [Neon’s connection guidance](https://neon.com/docs/connect/connection-pooling). The API pool is limited to five connections plus two overflow connections, per worker. Neon TLS is enforced; passwords with reserved URI characters must be URL-encoded. Generate a secret locally with `python3 -c 'import secrets; print(secrets.token_urlsafe(48))'`.

Once the database is configured, apply migrations explicitly from `backend/`:

```sh
uv run --frozen alembic upgrade head
uv run --frozen alembic check
```

Then restart the API. [Database health](http://localhost:8000/api/v1/health/database) performs a read-only `SELECT 1`. Migrations do not run at normal application startup. An explicit first-deploy option can initialize a verified absent or empty PillarOS PostgreSQL schema using server-held credentials while preserving unrelated schemas such as `public`; see [deployment](docs/DEPLOYMENT.md#initialize-an-empty-database-with-server-held-credentials). Do not run downgrade commands against real data without reviewing their data loss implications.

## Deploy

The recommended setup is **Vercel frontend + Render FastAPI service + Neon PostgreSQL**. The repository includes a Render Blueprint and a Vercel routing template. Follow the [deployment guide](docs/DEPLOYMENT.md) to configure credentials privately and route `/api` through the frontend origin so secure-cookie login works. Vercel-only hosting is possible with additional serverless configuration and limits; it is not the tested deployment target of this checkout.

See [current deployment status](docs/DEPLOYMENT_STATUS.md) for live targets and remaining configuration. The frontend is deployed and the Render backend service is created. Database URLs and migrations remain pending, so the full hosted application is not operational yet.

## Your first study day

1. Import `examples/roadmap.json`, inspect its preview, and confirm.
2. Open its roadmap to study topics, change learning status, and write remarks.
3. Open Today and add time blocks, or generate and edit a suggested plan.
4. Start a session, pause/resume in Focus Mode, then finish. Select topic mastery explicitly.
5. Take the weekly assessment independently, self-evaluate, and submit. Unanswered questions score zero; oral and practical scores stay separate.
6. Review weak questions and topics in Revision Queue. Default intervals are 1, 3, 7, 15 and 30 days.
7. Export a JSON backup from Backup and Export.

Only recorded active focus intervals and explicitly confirmed manual minutes count as study time. Planned duration does not. The timer keeps running until paused or finished, including when a tab is closed. Pomodoro target reminders require an open browser; they are not operating-system alarms. DSA overrides are explicit and recorded. A web application cannot block external websites.

## Imports and portability

JSON is canonical; combined curricula can use `curricula: [{pillar, roadmap}, ...]`. UTF-8 topic CSV, assessment CSV and deterministic structured Markdown are supported. Arbitrary documents and PDF parsing are not supported.

- [Import schema and exact Markdown grammar](docs/IMPORT_SCHEMA.md)
- [JSON sample](examples/roadmap.json)
- [Topic CSV sample](examples/roadmap.csv)
- [Assessment CSV sample](examples/assessment.csv)
- [Markdown sample](examples/roadmap.md)

Create rejects duplicate roadmap IDs. Merge adds missing content. Update changes matching curriculum content while retaining progress, remarks, revisions and assessment snapshots. Skip ignores existing roadmaps. Missing records in an updated file are retained, so removing content is an explicit action.

Workspace backups are versioned relational JSON, exclude credentials, and restore atomically after validation. Restoration preserves existing records and maps IDs safely into the current account. Re-importing the same backup is a no-op. Active timer intervals export as closed snapshots and restore as paused sessions. A separate CSV export reports actual study minutes by local date.

## Verify

```sh
cd backend
uv run --frozen pytest -q
```

```sh
cd frontend
npm test
npm run build
npm run test:e2e
```

API tests create isolated temporary SQLite databases and **never read the user's database URL**. Browser tests start a separate API on port 8001 and production frontend preview on 5174 with a disposable database, random secret and generated test accounts. Install the matching Chromium version with `npx playwright install chromium` if it is unavailable. Screenshots and failure traces are written to ignored `frontend/test-results/`.

The build performs strict TypeScript checking. Current validation evidence lives in [PROGRESS.md](PROGRESS.md). The backend suite has also passed on disposable PostgreSQL 16, including multi-connection checks. Neon connectivity and the final production infrastructure still require environment-specific verification before release.

## Repository

- `frontend/src/app/`: routing, authenticated shell and user context.
- `frontend/src/features/`: product workflows.
- `frontend/src/components/`: accessible dialogs, Markdown and shared UI.
- `frontend/src/hooks/`: serialized autosave with navigation flushing.
- `backend/app/routers/`: versioned, owner-scoped REST endpoints.
- `backend/app/services/`: imports, progress, timing and revision rules.
- `backend/app/models/`: normalized SQLAlchemy data model.
- `backend/alembic/`: explicit reversible schema migrations.
- `backend/uv.lock` and `frontend/package-lock.json`: dependency locks.

[Architecture](docs/ARCHITECTURE.md) · [ER diagram](docs/ER.md) · [Deployment](docs/DEPLOYMENT.md) · [Security](docs/SECURITY.md) · [Implementation plan](IMPLEMENTATION_PLAN.md)

To verify PostgreSQL locally without accessing Neon, run `./scripts/verify_postgres.sh` with Docker available. It creates a disposable loopback-only PostgreSQL container with a random password, checks migration upgrade/downgrade/reapplication, runs the suite in new per-test schemas, and removes the container on exit. Concurrency checks specifically cover simultaneous timer starts, duplicate completion, and single-use refresh rotation.

Desktop, light and mobile screenshots in [docs/screenshots/](docs/screenshots/) show a disposable test account after the automated workflow. They are verification artifacts, not seeded study statistics.
