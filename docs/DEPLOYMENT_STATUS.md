# Deployment status

## Vercel frontend — deployed

- Production URL: https://pillaros-three.vercel.app
- Team: `akshat-nayals-projects` (`team_HQgNiADjBsDCeA8Pnt9RV9iV`).
- Project: `pillaros` (`prj_W6M5wPH04gtpGMOBGtXQzr5GEDyP`).
- Verified application commit: `c682a7331c70a8e901d660357ca4f00d2bf51c94`.
- Verified deployment: `dpl_BxhP6xwHQcpWpXfnD4ukwKCu34ct`, production, READY, build approximately 35 seconds.
- React/Vite, root directory `frontend`, Node.js 22.x, `npm ci`, `npm run build`, output `dist`.
- GitHub pushes to `main` automatically build and deploy the frontend.
- Browser verification: `/` and `/login` return HTTP 200, assets render the application, and no JavaScript page errors were observed. The runtime error-log query returned no entries; this frontend is static, so this is not backend monitoring.

**The full application is not operational yet.** The Render backend cannot start while its database URLs are empty. Registration, login and study workflows cannot work until database configuration and migrations are complete.

`frontend/vercel.json` configures security headers, SPA fallback and a same-origin `/api` rewrite to `https://pillaros-api-j82q.onrender.com`. API requests are excluded from the SPA fallback and are not cached. The frontend previously passed direct-route browser checks; full API verification must wait for database configuration.

## Render backend — service created; database setup pending

- Workspace: `Programmer.Space` (`tea-d33bpqumcj7s73a8f4kg`).
- Blueprint: `exs-dc7jueqfngtc73fjqlqg`, repository `AkshatSinghNayal/PillarOS`, branch `main`, file `render.yaml`.
- Reviewed initial sync: `exe-dc7juf2fngtc73fjqn00`.
- [Review/setup page](https://dashboard.render.com/blueprint/exs-dc7jueqfngtc73fjqlqg/sync/exe-dc7juf2fngtc73fjqn00).
- Plan: one new free Python web service, planned name `pillaros-api-j82q`, root `backend`, one Uvicorn worker, generated JWT secret. Existing resources are not adopted or changed.
- User explicitly approved creating the service with both database URLs temporarily empty and adding credentials privately in Render afterward. The apply operation was accepted and created the service.
- Service ID: `srv-dc7k3497lnhs73c0qk70`.
- Service URL: https://pillaros-api-j82q.onrender.com (not healthy yet).
- [Service dashboard](https://dashboard.render.com/web/srv-dc7k3497lnhs73c0qk70). Open **Environment** to add the database URLs.
- `FRONTEND_URL` is set to `https://pillaros-three.vercel.app`. `APP_ENV=production` and a Render-generated `JWT_SECRET` are supplied by the Blueprint; its value has not been retrieved or committed.
- Initial deploy `dep-dc7k34h7lnhs73c0qlig` ended `update_failed`. Log checks confirmed the expected production PostgreSQL configuration error with empty database URLs. No local SQLite fallback was enabled. Startup validation error messages now hide configuration input values to prevent secrets from appearing in exception text.

Configure `DATABASE_URL` (pooled Neon endpoint) and `MIGRATION_DATABASE_URL` (direct endpoint) privately in Render, using a dedicated PillarOS database. Set `FRONTEND_URL=https://pillaros-three.vercel.app`, with no trailing slash. Never paste credentials in chat or source control.

No Neon project/database has been created or modified during deployment setup. Do not assume a database is initialized: follow `DEPLOYMENT.md` to apply and check Alembic migrations against the dedicated database before accepting application traffic. Automated tests must never use that database.

After setting both database URLs, choose **Save, rebuild, and deploy** in Render. Verify migrations against the dedicated database, inspect the resulting deploy and runtime logs, verify both health endpoints, and verify secure-cookie authentication and critical workflows through the production frontend origin. These live backend checks remain pending.
