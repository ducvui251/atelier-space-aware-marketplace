# Runbook — Local development

Audience: developers getting the stack running on a workstation.

## Prerequisites

- Node 24 + pnpm 10.34.5 (`pnpm.cmd` on Windows PowerShell; do not use Corepack).
- Docker with Compose v2.
- A Supabase project (Auth only for now) with the anon key.

## First-time setup

1. Copy `.env.example` to **two** files:
   - `.env.local` — used by `pnpm dev` / `next build` on the host.
   - `.env` — used by `docker compose` (build args + runtime env).
2. Fill in `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` in both.
3. Set `ATELIER_INTERNAL_SERVICE_TOKEN` to any long random string in `.env`. It is **required**: Compose fails closed without it. Use the same value in `.env.local` when running services on the host.
4. Leave `STRIPE_SECRET_KEY` as a test key or empty for pure-catalog work — get a test key from the Stripe dashboard's Developers > API keys page.

## Running the stack

Full stack in Compose (recommended first):

```bash
docker compose up -d
bash scripts/wait-for-healthy.sh
```

Gateway on `http://localhost:3000`; services on `4101`–`4108`.

### Live source code in all application containers

Use Docker Compose 2.32.0 or newer and the same `.env` described above:

```bash
pnpm docker:dev
# Keep this terminal open for backend reloads; use another terminal for:
pnpm docker:dev:logs
# Stop the stack without removing any volumes:
pnpm docker:dev:stop
```

`docker-compose.dev.yml` mounts this checkout at `/app` in the gateway and all
eight TypeScript services. Next.js uses its development server (with polling for
Docker Desktop); Compose watches source files on the host and restarts backend
containers when their source or shared packages change. Postgres and RabbitMQ keep their existing images and data.
The artwork image volume also remains mounted, preserving imported images.

Linux `node_modules`, the pnpm cache, and Next.js output live in separate Docker volumes, keeping them
apart from dependencies installed on Windows/macOS. A startup dependency container runs
`pnpm install --frozen-lockfile` before applications start. After pulling changes to
`package.json`, `pnpm-lock.yaml`, or environment/configuration, run `pnpm docker:dev`
again; ordinary source edits do not require a rebuild. `pnpm docker:dev` runs in the
foreground so Compose can watch edits on Windows, macOS, and Linux. A collaborator pulls these
files, creates their own `.env`, and runs the same command from their checkout.
Secrets, databases, and ignored artwork assets do not travel through Git.

To return to the compiled production setup locally:

```bash
pnpm docker:dev:stop
docker compose up -d --build --remove-orphans
```

Do not use `down -v` to switch modes: that removes the database and image volumes.

### Sample data

A fresh volume only has the 3 artists + handful of artworks seeded by
`0002_seed_catalog.sql` — enough to smoke-test, not enough to browse. Populate
real artwork listings (with real images from the Met Open Access API) in one
step:

```bash
bash scripts/seed-sample-data.sh        # ~150 artworks (default)
bash scripts/seed-sample-data.sh 500    # or a custom count
```

Safe to re-run — both underlying scripts (`pull-met-artworks.mjs`,
`backfill-artwork-styles.sh`) only touch new/untagged rows. Requires the
stack already healthy and `ATELIER_INTERNAL_SERVICE_TOKEN` set (see
Prerequisites above).

### Shipping (Shippo)

`SHIPPO_API_TOKEN` is optional. Without it, checkout still charges a
placeholder-formula shipping fee and "Mark as shipped" generates a simulated
carrier waybill — nothing breaks. Set a `shippo_test_...` token (free account
at [goshippo.com](https://goshippo.com)) to get real carrier rate quotes and
real (test-mode) shipping labels/tracking numbers instead. Restart
`commerce-service` after changing it.

### Stripe testing through a Quick Tunnel

When the buyer opens the Gateway through Cloudflare, start the tunnel with the
repository launcher so Stripe returns to the same public host as the buyer:

```powershell
pnpm.cmd tunnel:quick
```

The launcher starts `cloudflared` as a hidden process, updates
`WEB_GATEWAY_URL` in the root `.env`, verifies `/api/health` through the public
URL, and recreates only `commerce-service`. Do not start `cloudflared` directly
for Stripe testing, because a newly generated Quick Tunnel URL would not reach
the running Commerce configuration. Quick Tunnel hostnames remain temporary;
run the launcher again after a computer restart or tunnel failure.

Hybrid development (host `pnpm dev` + containers for dependencies):

```bash
docker compose up -d postgres message-broker
# then run each service on the host:
pnpm --filter @atelier/account-service dev          # repeat per service
# and the gateway:
pnpm dev
```

Host runs use `*_SERVICE_URL` defaults of `http://localhost:<port>`; Compose runs use Compose DNS names. Do not mix the two URL styles.

## Database

- PostgreSQL is exposed on `localhost:5432` (user `atelier`, dev password `atelier_local_dev` — local dev only, never production).
- Migrations run automatically only on a fresh volume; for an existing volume, apply new files under `supabase/migrations/` manually with `psql` (or `docker exec -i datn-postgres-1 psql -U atelier -d atelier < supabase/migrations/00xx_name.sql`) in filename order.
- Each service connects with its own least-privilege role (`account_service`, `catalog_discovery_service`, …) restricted to its own schema.
- Backup/restore: `bash scripts/backup-db.sh` / `bash scripts/restore-db.sh`.

## Validation before pushing

```bash
pnpm validate     # type-check, lint, contract tests, build
```

CI additionally runs the compose smoke test and the Phase 0 boundary grep gates (picsum, token fallbacks, runbook references) — they run locally only inside the compose-smoke context, so keep `pnpm validate` green plus `docker compose config --quiet` with your `.env` present.

## Conventions that fail CI when violated

- No `picsum.photos` (or any remote placeholder generator) in `apps/web-gateway/src`, `services/*/src`, or migrations. Demo imagery lives in `apps/web-gateway/public/img/` (generated by `scripts/generate-placeholder-images.ps1`).
- No `@atelier/*-service` or `@/data` imports in Gateway `src/` (ESLint).
- No working default for `ATELIER_INTERNAL_SERVICE_TOKEN` in compose files.
- Every `runbooks/*.md` referenced by a tracked file must exist.
