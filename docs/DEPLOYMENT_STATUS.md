# Deployment status

## Vercel frontend — deployed

- Production URL: https://pillaros-ai.vercel.app
- Team: `akshat-nayals-projects` (`team_HQgNiADjBsDCeA8Pnt9RV9iV`).
- Project: `pillaros` (`prj_W6M5wPH04gtpGMOBGtXQzr5GEDyP`).
- Latest checked deployment: `dpl_5KSqY5z5cXuuUb2RtbZHr8dJJBGb` (commit `18abdb63ca2fe3ae43483e6ade5b1096e8d87208`), production, READY.
- React/Vite, root directory `frontend`, Node.js 22.x, `npm ci`, `npm run build`, output `dist`.
- GitHub pushes to `main` automatically build and deploy the frontend.

`frontend/vercel.json` configures security headers, SPA fallback and a same-origin `/api` rewrite to `https://pillaros-api-j82q.onrender.com`. API requests are excluded from the SPA fallback and are not cached.

## Render backend — live; isolated schema migration pending deploy

- Workspace: `Programmer.Space` (`tea-d33bpqumcj7s73a8f4kg`).
- Blueprint: `exs-dc7jueqfngtc73fjqlqg`, repository `AkshatSinghNayal/PillarOS`, branch `main`, file `render.yaml`.
- Service ID: `srv-dc7k3497lnhs73c0qk70`.
- Service URL: https://pillaros-api-j82q.onrender.com
- [Service dashboard](https://dashboard.render.com/web/srv-dc7k3497lnhs73c0qk70).
- `FRONTEND_URL` is set to `https://pillaros-ai.vercel.app`, `APP_ENV=production`, `DATABASE_URL` and `MIGRATION_DATABASE_URL` are configured privately in Render against the shared Neon database, and `PILLAROS_INITIALIZE_EMPTY_DATABASE` is currently `false`.
- Health endpoints `/api/v1/health` and `/api/v1/health/database` return HTTP 200, while user registration/login are blocked until the isolated `pillaros` schema is initialized.

### Next release steps for shared Neon database

1. Deploy the schema-isolation backend update (`DATABASE_SCHEMA=pillaros` default) to Render.
2. Temporarily set `PILLAROS_INITIALIZE_EMPTY_DATABASE=true` on the Render service and deploy once so PillarOS creates only the isolated `pillaros` schema (`pillaros.alembic_version` and the 23 `pillaros.*` tables), leaving all existing `public.*` objects untouched.
3. Immediately set `PILLAROS_INITIALIZE_EMPTY_DATABASE=false` again and redeploy.
4. Verify registration, login, cookies/CSRF, import, timer, assessment, and backup workflows via `https://pillaros-ai.vercel.app`.
