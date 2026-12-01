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

**The full application is not operational yet.** `/api/v1/health` returns HTTP 404 because no API proxy is configured. The frontend correctly shows "Server unavailable". Registration, login and study workflows cannot work until the backend is deployed and connected.

`frontend/vercel.json` currently configures security headers and SPA fallback, excluding `/api`. After the actual Render URL is available, add the API rewrite from `docs/deployment/vercel.json.example` before the SPA rewrite and redeploy. Do not route API errors to `index.html` or cache user data.

## Render backend — plan approved in chat, environment setup pending

- Workspace: `Programmer.Space` (`tea-d33bpqumcj7s73a8f4kg`).
- Blueprint: `exs-dc7jueqfngtc73fjqlqg`, repository `AkshatSinghNayal/PillarOS`, branch `main`, file `render.yaml`.
- Reviewed initial sync: `exe-dc7juf2fngtc73fjqn00`.
- [Review/setup page](https://dashboard.render.com/blueprint/exs-dc7jueqfngtc73fjqlqg/sync/exe-dc7juf2fngtc73fjqn00).
- Plan: one new free Python web service, planned name `pillaros-api-j82q`, root `backend`, one Uvicorn worker, generated JWT secret. Existing resources are not adopted or changed.
- User approved applying this plan in chat. The apply operation has not been called because the required database settings have not yet been confirmed as configured. No backend service URL exists yet.

Configure `DATABASE_URL` (pooled Neon endpoint) and `MIGRATION_DATABASE_URL` (direct endpoint) privately in Render, using a dedicated PillarOS database. Set `FRONTEND_URL=https://pillaros-three.vercel.app`, with no trailing slash. Never paste credentials in chat or source control.

The Neon connection is available, but the currently exposed tool set lacks database discovery, connection-string retrieval and SQL execution. No Neon project/database has been created or modified during deployment setup. Do not assume a database is initialized: follow `DEPLOYMENT.md` to apply and check Alembic migrations against the dedicated database before accepting application traffic. Automated tests must never use that database.

Once the environment is configured, apply the approved Render plan, inspect build/runtime logs, verify both health endpoints, configure the Vercel API rewrite with the actual service URL, and verify secure-cookie authentication and critical workflows through the production frontend origin. These live backend checks remain pending.
