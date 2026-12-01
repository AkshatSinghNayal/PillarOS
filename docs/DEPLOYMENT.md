# Deployment

Deploy the React build and API at one origin behind HTTPS. See [deployment status](DEPLOYMENT_STATUS.md) for the current frontend deployment and pending backend setup. No paid resource has been created.

## Recommended: Vercel + Render + Neon

- **Vercel:** the React/Vite frontend, with project Root Directory `frontend`, Node.js 22.x, build command `npm run build`, and output directory `dist`.
- **Render:** one Python web service running FastAPI, configured by the root `render.yaml` Blueprint. It uses `backend` as its root directory, Python 3.12, locked uv dependencies, and one Uvicorn worker.
- **Neon:** a dedicated PostgreSQL database, using the pooled endpoint for requests and the direct endpoint for migrations.

Browser traffic should follow `https://YOUR-FRONTEND/api/v1/...` through a Vercel external rewrite to Render. The browser sees one origin, preserving the app's HttpOnly Secure SameSite=Lax authentication cookies and CSRF checks. The frontend already requests relative `/api/v1` URLs; no public API URL environment variable is needed. The Vite development proxy is not part of a deployed static build.

### Setup order

1. Import the GitHub repository into Vercel with Root Directory `frontend` to reserve a stable production domain. Authentication will not work until the API routing below is configured. Keep production and preview databases separate; do not connect arbitrary preview deployments to the production API.
2. Create a dedicated Neon database and configure its pooled `DATABASE_URL` and direct `MIGRATION_DATABASE_URL` in a private local environment using `.env.example`. Run `uv run --frozen alembic upgrade head` and `uv run --frozen alembic check` from `backend/` against this reviewed database before accepting application traffic. These commands create/update the PillarOS schema; they do not run tests. Never run test or downgrade commands against it.
3. In Render, create a Blueprint from the repository and review `render.yaml`. It selects the free web-service plan and creates no database. Supply `DATABASE_URL`, `MIGRATION_DATABASE_URL`, and `FRONTEND_URL` when prompted. Set `FRONTEND_URL` to the exact Vercel production origin, for example `https://pillaros.vercel.app`, with no trailing slash or path. Render generates `JWT_SECRET` once; preserve it across deployments. Confirm `APP_ENV=production`.
4. After Render deploys, check `https://YOUR-API.onrender.com/api/v1/health` and `/api/v1/health/database`. The latter must report a working database connection. Copy the actual Render service URL; the name in the Blueprint does not guarantee a particular hostname.
5. Copy `docs/deployment/vercel.json.example` to **`frontend/vercel.json`**. Replace `https://REPLACE-WITH-YOUR-API.onrender.com` with the actual HTTPS Render origin, preserving `/api/:path*`. Commit this file and redeploy Vercel. The template deliberately has no active configuration until the real backend URL is known. It routes API requests before the SPA fallback, disables API caching, and supplies browser security headers.
6. From the Vercel production domain, verify registration, login, refresh, logout, database health, import, timer reload/completion, assessment submission, and backup export/restore. Check Secure/HttpOnly/SameSite flags and confirm responses containing user data are not cached. Test on an isolated staging database first.

The Render free service may sleep when idle, so the first API request can be slow. Choose an always-on plan if that delay is unacceptable. Blueprint creation is an explicit hosting action; merely pushing the repository does not create a Render service. See [Render's FastAPI guide](https://render.com/docs/deploy-fastapi), [Blueprint reference](https://render.com/docs/blueprint-spec), and [Vercel external rewrites](https://vercel.com/docs/routing/rewrites).

### Can everything run on Vercel?

Yes: [Vercel supports FastAPI](https://vercel.com/docs/frameworks/backend/fastapi) through its Python runtime, so Render is not an absolute requirement. PostgreSQL would still live in Neon or another database service. This repository is currently prepared for a persistent API process on Render, rather than a tested Vercel-only deployment.

For Vercel-only hosting, configure the Python entrypoint and frontend routing/build, replace process-local authentication throttling with a shared/platform limiter, review per-instance database pool limits, and adapt the app's 10 MiB imports/backups to the [Vercel Functions request/response limits](https://vercel.com/docs/functions/limitations). The default request limit and non-streamed response limit are 4.5 MB; larger request bodies require a supported paid-plan beta configuration. Verify migrations separately and rerun the production auth/import/backup workflows. Persisted timer timestamps do not depend on a continuously running worker.

## Build and configure

1. Provision a dedicated Neon database in your existing cluster. Configure the pooled application URL and direct migration URL in the server environment, with TLS required.
2. Install locked dependencies: `uv sync --project backend --frozen --no-dev` and `npm --prefix frontend ci`.
3. Build: `npm --prefix frontend run build`.
4. Set a random JWT_SECRET, APP_ENV=production, and FRONTEND_URL=https://your-domain.example. Production configuration rejects SQLite or an HTTP frontend origin.
5. From backend/, run `.venv/bin/alembic upgrade head` after reviewing the migration against the intended database. Never run tests or downgrades against a primary Neon database.
6. Run `.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 1` under your process supervisor.
7. Serve frontend/dist with SPA fallback and forward /api/* to the API. Use an existing TLS reverse proxy. Configure an upload limit of 11 MiB there as well.

Example Caddy routing (replace the domain and absolute dist path):

```caddy
study.example.com {
    encode zstd gzip
    handle /api/* {
        reverse_proxy 127.0.0.1:8000
    }
    handle {
        root * /srv/pillaros/frontend/dist
        try_files {path} /index.html
        file_server
    }
    header {
        X-Content-Type-Options nosniff
        Referrer-Policy same-origin
        X-Frame-Options DENY
        Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
    }
}
```

The API uses HttpOnly Secure SameSite=Lax cookies in production, an explicit origin allowlist and CSRF tokens for writes. Keep frontend and API at the same public origin. Do not expose the Vite development server to the Internet.

## Initialize the PillarOS schema with server-held credentials

For a first deployment where credentials are stored only in Render, set `PILLAROS_INITIALIZE_EMPTY_DATABASE=true` on the PillarOS service and deploy the reviewed application commit. This is opt-in and disabled by default. It uses `MIGRATION_DATABASE_URL`, falling back to `DATABASE_URL` when the direct migration URL is unset. A Neon pooled endpoint is refused for initialization.

PillarOS isolates all of its 23 tables, foreign keys, indexes, and its `alembic_version` table inside a dedicated non-public PostgreSQL schema (`DATABASE_SCHEMA`, defaulting to `pillaros`). Before creating anything, the initializer acquires a PostgreSQL session advisory lock and inspects only non-extension relations inside the target `pillaros` schema. Unrelated objects and migration histories in other schemas (such as another project's tables in `public`) are preserved untouched.

If the target `pillaros` schema does not exist or is empty, the initializer applies the checked-in Alembic migration on that same locked connection. An already-current `pillaros` schema is a no-op; non-empty target schemas without PillarOS migration history or partial/divergent history in `pillaros` are refused without dropping or modifying existing objects. System databases and `public`/`pg_*`/`information_schema` target schemas are refused.

After successful initialization, set `PILLAROS_INITIALIZE_EMPTY_DATABASE=false` and deploy again. Leave it disabled during normal operation. Future schema upgrades remain an explicit Alembic release step; this option is not a general automatic migration mechanism. Verify application workflows as well as database connectivity.

## Operations

- Liveness: GET /api/v1/health. Read-only database check: GET /api/v1/health/database.
- Keep signing secrets stable across restarts. Never put credentials in frontend build variables or source control.
- The current authentication rate limiter is in-process; use one API worker. Add a shared reverse-proxy rate limiter before scaling horizontally. Do not trust forwarded client IP headers without a configured trusted proxy.
- Enable provider database backups, retain exported workspace backups as appropriate, and exercise restore on an isolated database.
- Update locked dependencies intentionally and rerun the critical workflow tests.
- Observe application failures without logging credentials, request bodies, cookies or JWTs. Configure error monitoring separately if needed.
- Email verification, password recovery and server-delivered reminder notifications are future extensions.

## Release gate

The complete suite has passed on disposable PostgreSQL 16, including concurrent timer starts, idempotent completion and refresh rotation. SQLite tests alone cannot prove those properties. Before launch in a new environment, run Alembic upgrade/check and API integration tests in an isolated PostgreSQL database, test concurrent timer starts and refresh rotation with multiple connections, verify secure cookie flags under TLS, and verify backup/restore using realistic data volume. Never point automated test setup at an existing production database.
