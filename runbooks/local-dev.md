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

Gateway on `http://localhost:3000`; services on `4101`–`4109` (`4109` is the AI classification service).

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


## Isolated checkout and event integration checks

Run `pnpm test:integration` (`pnpm.cmd` in PowerShell). This uses only
`docker-compose.test.yml`, project `atelier-integration-test`, database
`atelier_test`, synthetic fixtures and dedicated broker credentials. No DB or
broker ports are published. Unit tests (`pnpm test`) do not require Docker.
Stripe and Shippo are mocked at their client modules; inventory HTTP calls,
PostgreSQL transactions and RabbitMQ delivery are real. CI runs this job before
its smoke/deployment jobs.

To remove this test environment after checking the logs:

```sh
docker compose -p atelier-integration-test -f docker-compose.test.yml down -v
```

Do not apply that cleanup command to another Compose project. This test volume
contains generated fixtures only; no production/user data is copied into it.

### Replay one event after repairing its cause

First identify the exact event ID, owning service/schema, original exchange,
and original consumer queue. Inspect the error and repair the handler/dependency
before replay. Preserve the same event ID so transactional consumer dedup applies.
Never purge a queue, clear `processed_events`, or reset all outbox attempts.

For an unpublished exhausted outbox row, execute in the owning service container
(its `DATABASE_URL` must use that schema's service role):

```sh
node --experimental-strip-types packages/events/src/replay-event.ts outbox commerce EVENT_UUID
```

This resets only that unpublished row's attempts/error. The ordinary publisher
retries it. A published/missing row returns `replayed:false` and exit code 1.
Replace `commerce` only with the actual owner (`artist_artwork` or `verification`).
For a DLQ, execute in a container with the correct broker URL/exchange:

```sh
node --experimental-strip-types packages/events/src/replay-event.ts dlq atelier.admin.v1.dlq EVENT_UUID
```

The script scans the queue's initial backlog, holds unmatched messages unacked,
publishes the matching message with publisher confirmation and mandatory routing,
then ACKs that DLQ message. Closing the channel returns all unmatched messages.
A crash between publish and ACK may redeliver; DB dedup makes that safe. Avoid
concurrent DLQ replay operations. Check the specific processed-event row, business
record, remaining DLQ count and outbox error after replay. External provider
side effects are not exactly once and require their own reconciliation.

### Paid checkout with inventory failure

Commerce records the intended inventory action durably in `checkout_sessions`.
Completed sessions commit their original reservation IDs; expired sessions release
them. Every 30 seconds, pending actions retry up to 10 attempts, serializing each
session with its PostgreSQL row lock. Reservation commit/release are idempotent.
Inspect `stripe_session_id`, `status`, `order_ids`, `reservation_ids`,
`inventory_attempts`, `inventory_error`, and `inventory_synced_at` with the
Commerce role. Do not mark an expired lease sold or silently change the buyer.
A provider-confirmed late payment is recorded as paid even after local expiry,
but inventory must reconcile before shipping. If inventory is unavailable, reconcile with the
payment provider (including a refund where appropriate) before resolving the case.
After repairing a transient failure, reset only the diagnosed session:

```sql
update commerce.checkout_sessions set inventory_attempts=0
where stripe_session_id='EXACT_SESSION_ID' and inventory_synced_at is null;
```

The worker retries it; success clears the error and stamps `inventory_synced_at`.
Signed user writes now require the same principal-signing secret in Gateway,
Account, Artist Artwork and Commerce. Internal inventory/event operations retain
service-token authentication. Apply additive migration 0032 before starting the
new Commerce version; do not down-migrate during an application rollback.
## Phase 3: internal observability

Use `docker compose -f docker-compose.yml -f docker-compose.telemetry.yml -f docker-compose.observability.yml --profile observability up -d --build` with a unique `GRAFANA_ADMIN_PASSWORD`. Check RAM/disk first (`docker stats --no-stream`, `docker system df`, `df -h`); retain room for rollback images and backups. Do not enable this profile on the VPS without measuring its remaining headroom.

Grafana is at `http://127.0.0.1:13300`, login `admin` and your configured password. For remote administration use `ssh -L 13300:127.0.0.1:13300 <vps>`; do not publish Collector, Tempo, Prometheus or metrics ports. The provisioned **Atelier services** dashboard shows request rate/errors/p95, pool, CPU/RAM, outbox, queues/DLQ, consumer failures, reconciliation age and pending/firing alerts. Explore the **Tempo** datasource to search by service or trace ID from JSON logs. No log storage backend is added.

Prometheus scrapes each application on its Docker-only port 9464; RabbitMQ uses its internal Prometheus plugin. Applications collect outbox data using their own role/schema; Collector has no database credentials. Traces retain 24 hours; metrics retain three days (also bounded to 512 MB). Trace spans contain route templates/status only, not URL queries, credentials, SQL text/parameters, user IDs or payment bodies. W3C context is forwarded only to configured internal service origins; existing correlation IDs remain intact. An unavailable telemetry exporter never blocks business requests or shutdown.

Run isolated acceptance tests in PowerShell:

```powershell
$env:GRAFANA_ADMIN_PASSWORD = 'isolated-grafana-password'
pnpm.cmd test:observability
docker compose -p atelier-observability-test -f docker-compose.test.yml -f docker-compose.telemetry.yml -f docker-compose.observability-test.yml --profile observability run --rm --no-deps --entrypoint promtool prometheus test rules /etc/prometheus/alerts.test.yml
docker compose -p atelier-observability-test -f docker-compose.test.yml -f docker-compose.telemetry.yml -f docker-compose.observability-test.yml --profile observability down -v
```

This uses a fresh test database and broker, Stripe/Shippo client mocks, the real Gateway outbound client in a test-only HTTP harness, real Commerce/Artist handlers and the Collector/Tempo/Prometheus/Grafana images. The harness does not add an authentication bypass to production. Existing Gateway authorization route tests cover the authenticated route boundary. Test services do not publish DB/broker/OTLP ports. Backend outages are additionally exercised by the SDK unit test. Promtool asserts the five alert rules and the minimum-request guard; no email/webhook alert receiver is configured.

## Phase 4 — immutable images and recovery

The VPS workflow uses Node 24, including a user installation under `$HOME/.local/bin`, and authenticates GHCR pulls using the job's short-lived `GITHUB_TOKEN` with `packages: read`. It checks for both rollback baseline files before changing the checkout. A legacy deployment using local image tags and public service ports still requires the approved initial digest rollout below; an image-ID inventory is preparation, not a valid digest baseline. Failed release builds skip log collection and cleanup commands whose generated Compose configuration is absent; cleanup still attempts every configured isolated stack and reports any teardown failure.

When neither baseline file exists, CI caches the tested application digests while its registry token is still live, then stops at the bootstrap guard without changing the checkout or existing containers. This preparation requires at least 8 GiB free, a cached PostgreSQL image for the read-only disk probe, and a Bash login shell for the deployment user. Paired baseline files skip bootstrap caching; a partial baseline fails closed. Complete the authorized initial rollout using the cached digests before rerunning the deployment job. The token expires after the job, so a saved Docker login alone does not provide later manual pull access.

Run `pnpm.cmd test:release:unit`, then `pnpm.cmd test:release` with Docker Desktop running. The acceptance test builds actual images, checks readiness/business reads, runs the seven integration tests on those images, pushes only to an isolated localhost registry, updates one Gateway image while checking the other container IDs, injects an exiting image and verifies rollback, then checks database restore. Expect `Phase 4 local acceptance passed: tested images, independent digest deploy, rollback, verified database restore`. Local worktree tests use HEAD as a fixture revision; they do not publish to GHCR or claim uncommitted code is a release.

The registry binds `127.0.0.1:15000`; application/DB/broker test ports are not published. For a repeat, preserve/move `.runtime-logs/release-recovery` and clean only the isolated projects:

```powershell
$env:ATELIER_INTERNAL_SERVICE_TOKEN = 'isolated-release-token'
$env:ATELIER_PRINCIPAL_SIGNING_SECRET = 'isolated-release-principal'
docker compose -p atelier-release-test -f .runtime-logs/release-test.compose.json down -v
docker compose -p atelier-release-integration-test -f docker-compose.test.yml -f .runtime-logs/release-integration.json down -v
docker compose -p atelier-release-registry-test -f docker-compose.registry-test.yml down -v
```

CI builds once, tests those images, then publishes commit tags using `GITHUB_TOKEN` with `packages: write`. The `release-manifest` artifact contains the SHA, config hash and ten digests (nine on releases made before the AI service joined), without credentials. Production needs Node 24 and Compose supporting `!reset`, `!override` and `up --wait`. Set repository variables `VPS_COMPOSE_PROJECT` (the existing project), `PUBLIC_HTTPS_URL`, `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`; retain existing SSH variables/secrets. Configure VPS Docker login separately with a dedicated `read:packages` token passed through `docker login ghcr.io --password-stdin`. Never echo credentials or include them in a manifest. The demo runner uses the exact workflow SHA and the same digest deploy path.

CI retrieves the previous successful main release artifact and runs old images against the new schema. On the first transition there is no previous digest artifact: `Previous-release compatibility NOT VERIFIED` requires a manual compatibility test before production bootstrap. Keep migrations additive; the existing runner runs before image swap, while the previous version serves. Application rollback never runs down migrations.

For local bootstrap compatibility, run `$env:ATELIER_PREVIOUS_LOCAL_IMAGES='true'; node scripts/test-release-compatibility.mjs` in PowerShell after the acceptance test. It uses existing `atelier-*:latest` image IDs against the isolated migrated database and restores the new test images afterward. This does not test the exact previous production release SHA. Remove that environment variable afterward. Release images carry OCI source/revision labels; manifests also record a hash of Gateway build-time public Supabase configuration. CI refuses production publication without the Supabase URL and publishable key (or legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY`). Changing those build variables selects Gateway for redeployment.

Backup/restore select the container through `COMPOSE_PROJECT_NAME` and `COMPOSE_FILE`; set `POSTGRES_DB`/`POSTGRES_USER` for a nondefault DB. Dump and verification sidecar share an exported snapshot. Restore only accepts a new `*_restore_test` database, rejects existing targets and production names, then checks table counts, schema ACLs, artwork/order reads and cross-schema denial. Production promotion is a separate disaster-recovery operation.

The first digest rollout requires an approved maintenance window: measure disk/RAM, verify a backup, retain old images, harden ports with `docker-compose.production.yml`, and start the initial tested digest manifest. Then `node scripts/release.mjs adopt MANIFEST .runtime-logs/releases EXISTING_PROJECT https://your-host` records an already healthy digest release after checks. Later deploys refuse to run without this rollback baseline. Snapshot files contain runtime environment secrets and have owner-only permissions; never upload them as artifacts. Keep manifest/config snapshots together. Preflight requires 8 GiB free on Docker's filesystem by default; adjust `RELEASE_MIN_FREE_KB` only after measuring new images, rollback images and backup size. Nothing prunes images, volumes or backups. Imported `met-import` images remain in the existing artwork volume, outside image build context.

Bootstrap commands below are for the authorized maintenance window on the VPS, from the clean checkout matching the manifest SHA, with the production environment loaded. Replace the project, manifest and HTTPS placeholders. Complete previous-version compatibility, backup verification and Azure port review first. Unlike later application releases, this initial port hardening may recreate infrastructure containers; retain the existing project and volumes.

```sh
export COMPOSE_PROJECT_NAME=EXISTING_PROJECT
bash scripts/release-preflight.sh
bash scripts/backup-db.sh
node scripts/release.mjs prepare MANIFEST .runtime-logs/bootstrap.compose.json "$COMPOSE_PROJECT_NAME"
export COMPOSE_FILE="$PWD/.runtime-logs/bootstrap.compose.json"
docker compose pull $(node scripts/release.mjs names)
bash scripts/apply-migrations.sh
docker compose up -d --no-build --pull never --wait --wait-timeout 240
node scripts/release.mjs adopt MANIFEST .runtime-logs/releases "$COMPOSE_PROJECT_NAME" https://your-host
```

`prepare` only writes the private digest configuration. If a process is interrupted, an existing `deploy.lock` blocks further deployment. Inspect running digests and the current/previous manifest/config pairs before recovering the state; do not remove a lock while a deployment is running.

The Windows demo runner requires Git Bash at `C:/Program Files/Git/bin/bash.exe` for the existing migration and preflight scripts. Configuration hashes normalize CRLF/LF so the Linux-built manifest matches a Windows checkout of the same files.

Deploy: `node scripts/release.mjs deploy MANIFEST .runtime-logs/releases EXISTING_PROJECT https://your-host`. The workspace graph includes transitive consumers; shared build/config/migration changes expand the set. Runtime environment changes also select the affected service. The merged manifest keeps old digests for unaffected services. Deployment checks dependencies, applies migrations, and runs `up -d --no-deps --no-build` only for selected application services. Gates compare running image IDs with digests and verify readiness, internal business reads and public HTTPS. Failure restores old images AND runtime config, verifies rollback, and still exits nonzero. DB/broker/artwork volumes are not restarted or replaced by application releases. If adopting an already enabled observability profile, set `ATELIER_RELEASE_OBSERVABILITY=true`; later releases preserve that profile automatically. Keep its Grafana password available for Compose interpolation.

Check bindings with `node scripts/audit-production-ports.mjs EXISTING_PROJECT`: only Gateway on `127.0.0.1:3000`, no published DB/broker/service ports. Cloudflare Tunnel uses that loopback origin. Separately inspect the Azure NIC's effective NSG, including subnet rules, with `az network nic list-effective-nsg --resource-group RESOURCE_GROUP --name NIC_NAME`. Restrict SSH to approved admin IPs; deny public 3000/4101–4109/5432/5672/15672/13300/4318/9464. Review `ss -ltnp` and OS firewall rules on the VPS. Local Compose tests cannot certify Azure NSG, Cloudflare Tunnel or public HTTPS.

## AI classification service in the release

`ai-classification-service` (Python image, port 4109, `/health` only, no Node binary) is a mandatory release service like the nine Node services, so a release builds, tests, publishes and deploys ten images. CI runs `scripts/verify-service-live.mjs` after the deploy step; it is read-only and waits until the service's container runs the image digest recorded in current.json and is healthy. To run it by hand over SSH, from the VPS checkout:

```sh
node scripts/verify-service-live.mjs ai-classification-service FULL_40_CHAR_COMMIT --project EXISTING_PROJECT --manifest .runtime-logs/releases/current.json --timeout 900 --interval 15
```

First release with the AI service: the release config hash changes, so all ten services are recreated once. The hand-built local image `atelier-ai-classification-service` must stay on the VPS until the first green release, because it is the rollback path. Remove it only after that release is verified. The baseline `current.json` on the VPS lists nine services; the release tooling accepts that once (`LEGACY_OPTIONAL_SERVICES`). The CI deploy step prunes images unused for 24 hours, so after the first green release the hand-built `atelier-ai-classification-service` image is removed automatically; do not rely on it for rollback after that.

## Auth settings the code relies on (Supabase)

Passwords live only in Supabase Auth. The gateway (`apps/web-gateway/src/app/api/auth/*`) assumes the settings below; the code
cannot enforce them, so check them when a project is created or moved. For local `supabase start` they are in
`supabase-local/supabase/config.toml` and `supabase-local/supabase/templates/`; for a hosted project they are in the dashboard.

| Setting (dashboard path) | Value | Why |
| --- | --- | --- |
| Authentication → Emails → SMTP Settings | custom SMTP enabled | the built-in sender only reaches project members and is heavily rate-limited; templates are locked without it |
| Authentication → Emails → Templates → Reset password | body contains `{{ .Token }}` (see `templates/recovery.html`) | "Forgot password" asks for a CODE; the default template sends only a link and the user would wait for a code that never comes |
| Authentication → Emails → Notifications → Password changed | enabled | the owner learns of a takeover |
| Authentication → Sign In / Providers → Email → OTP length | 8 (the form accepts 6 to 10 digits) | a numeric code is guessable; the public anon key lets anyone call Supabase's verify endpoint directly, past the gateway's limits |
| Same → OTP expiration | 3600 seconds (1 hour; 900 is stricter) | long enough for a slow e-mail; with 8 digits the extra time gives a guesser almost nothing. The e-mail template must say the same |
| Authentication → Sign In / Providers → Email → Secure password change | on | a stolen session cannot set a new password without having signed in lately; the change route sets it through a session made seconds earlier by checking the current password, so it keeps working |
| Authentication → Sign In / Providers → Password: minimum length | 8 | the app's own rule (signup, change, reset) |
| Authentication → Rate Limits | keep the defaults or lower | all Supabase calls leave from the gateway's one address, so its per-IP limits are shared by every visitor |
| Authentication → Attack Protection → CAPTCHA | recommended | the strongest guard for the reset code; the gateway routes would then have to pass a `captchaToken` |

## What the gateway does and does not cover

- Per-visitor and per-account limits are in memory and per instance (`src/lib/server/rate-limit.ts`): they reset on a restart and do not
  add up across instances. The map holds at most 10,000 keys. The visitor's address is `cf-connecting-ip`, else the LAST
  `x-forwarded-for` entry, so port 3000 must stay reachable only through the tunnel/proxy (it is bound to 127.0.0.1).
- "Forgot password" answers the same whether or not the address has an account, including when Supabase answers 429 ("too soon").
- After a reset every session of the account is revoked; after a change every other session is. If that sign-out fails the reset
  answer says so (`signedOutEverywhere: false`) and the page tells the person.
- Known and accepted: the per-address counters (3 forgot / 5 reset per 10 minutes) let someone lock a victim out of a reset for a few
  minutes by spending them; an attacker can still call Supabase's own endpoints directly, which only its settings above can limit.
