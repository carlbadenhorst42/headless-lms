# @headless-lms/api

The repo's own installation of `@headless-lms/server` — the same shape
`create-headless-lms` scaffolds. It owns only:

- `src/config.ts` — env → `ServerConfig`
- `src/main.ts` — container → server → listen (port 8000)
- `src/plugins/` — integrations, one folder per integration (directory name =
  integration id); `slack/` is a thin re-export of `@headless-lms/plugin-slack`
- `scripts/gen-openapi.ts` — boots the app in-process and writes
  `packages/sdk/openapi.json` (used by `pnpm gen:sdk`)

## Run

```bash
pnpm --filter @headless-lms/api dev          # tsx watch, reads root .env
pnpm --filter @headless-lms/api db:migrate   # headless-lms CLI via tsx
```

Needs Postgres + MinIO: `docker compose -f docker/docker-compose.yml up -d`.
OpenAPI docs at `http://localhost:8000/docs`.

## Vercel Services

Link the repository root to one Vercel project. The website serves `/`, the
admin portal serves `/admin`, and the student portal serves `/student`.
Fastify serves `/api` except for the website's `/api/search`, plus `/mcp` and
its OAuth discovery endpoints. The admin and student services receive
`LMS_API_INTERNAL_URL` automatically through their Vercel bindings. Leave this
variable unset in project settings.

For each deployment environment, set `BETTER_AUTH_URL` and `CLIENT_ORIGIN`
to its public origin and `ADMIN_APP_URL` to that origin followed by `/admin`.
Set `SHARED_STUDENT_ORIGIN` to the same origin and register that origin as the
domain of the learner app for the organization. Only one organization can
register the shared host. The portals share a same-origin session cookie.

Supply the API and worker with `DATABASE_URL`, `BETTER_AUTH_SECRET`,
`CREDENTIAL_STORE_KEY`, the `STORAGE_*` settings, and
`HATCHET_CLIENT_TOKEN`. Use externally reachable backing services and
configure `PUBSUB_DATABASE_URL` with a direct or session-mode Postgres
connection if `DATABASE_URL` uses transaction pooling. Set
`HATCHET_CLIENT_TLS_STRATEGY=tls` for Hatchet Cloud and configure
`RESEND_API_KEY` and `EMAIL_FROM` for email. Apply Postgres migrations with
the existing migration command before releasing the app.

For local verification, start the dependencies in `docker/docker-compose.yml`
and run `vercel dev --local` from the repository root. For ingress on port 3000,
use `http://localhost:3000` for the public origin settings above. The Vercel
daemon runs in production only. To exercise jobs locally, build the API with
`pnpm --filter '@headless-lms/api...' -r build` and run
`node --env-file=.env apps/api/dist/worker.js` against the local environment
alongside `vercel dev --local`. Give preview deployments isolated backing
services before attaching a worker to them.
