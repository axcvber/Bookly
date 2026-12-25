# Bookly

[![CI](https://github.com/axcvber/Bookly/actions/workflows/ci.yml/badge.svg)](https://github.com/axcvber/Bookly/actions/workflows/ci.yml)

Appointment booking for service businesses. See `docs/ARCHITECTURE.md` for the spec and `docs/PHASES.md` for progress.

## Setup

You need Node 24.15 or newer (24.x), pnpm 12, Docker and [gitleaks](https://github.com/gitleaks/gitleaks), which looks for secrets before each push.

```sh
pnpm install
pnpm env:setup       # creates .env and infra/local/.env with random secrets
pnpm services:up     # PostgreSQL, Supabase Auth, Realtime and Storage, Redis, Mailpit
pnpm services:check  # proves that they work
pnpm db:setup        # creates the database roles and the bucket for images
pnpm db:migrate      # creates the tables
pnpm dev
```

| What                | URL                                  |
| ------------------- | ------------------------------------ |
| Web                 | http://localhost:3000                |
| Components          | http://localhost:3000/dev/components |
| API                 | http://localhost:3001/health         |
| API documentation   | http://localhost:3001/docs           |
| Supabase            | http://localhost:8000                |
| Emails sent locally | http://localhost:8025                |

`pnpm services:down` stops the services and keeps their data. To delete the data too, for example to start again with new secrets, run `docker compose -f infra/local/compose.yml down --volumes` and delete both `.env` files.

To sign in with Google locally, add your own Google client to `infra/local/.env`; the comments there explain how. Then open http://localhost:3000/auth/google.

Supabase Studio is optional: `docker compose -f infra/local/compose.yml --profile studio up -d`, then open http://localhost:8000 as `supabase` with the `DASHBOARD_PASSWORD` from `infra/local/.env`.

## Checks

```sh
pnpm lint
pnpm typecheck
pnpm test            # needs the services and a migrated database
pnpm e2e             # browser tests; first run: pnpm --filter @bookly/web exec playwright install chromium
pnpm e2e:build       # the same against a production build
```

## Production

Bookly runs on Dokploy at https://bookly.axlisovsky.dev. Every push to `main` that passes CI is deployed. See [`infra/dokploy/README.md`](infra/dokploy/README.md) and the [system overview](docs/diagrams/system-overview.svg).
