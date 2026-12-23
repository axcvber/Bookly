# 0001 – Pin Prisma to major version 7

Date: 2026-12-22. Status: accepted.

## Decision

Pin `prisma`, `@prisma/client` and `@prisma/adapter-pg` to exactly 7.10.1. Update them together, and stay on major version 7.

## Why

- **Prisma 8 is a release candidate.** The Prisma docs promise no compatibility between release candidates.
- **`latest` is misleading.** On npm, `prisma@latest` is 8.0.0-rc.45 while `@prisma/client@latest` is 7.10.1, so an unpinned install mixes two majors.
- **Prisma 6 is no longer supported** (since 19 November 2026).
- **Prisma 7 is supported** for 18 months after 8.0 is released.

## How it fits our rules

| Need | Prisma 7 |
| --- | --- |
| Hand-written SQL for constraints, RLS, roles and functions | `pnpm db:new-migration` drafts the SQL, then we edit it |
| `withTenant()` | `$transaction(async (tx) => ...)`, with `$executeRaw` inside |
| Migrate as `bookly_migrator`, run as `bookly_app` | The CLI reads its URL from the Prisma config file. The app passes its own URL to the driver adapter |

## Not covered by the docs, so we test it

- RLS policies, grants and check constraints do not show up as differences (tested in 1.3). Exclusion constraints still need the same test in 3.2.
- `bookly_migrator` needs `CREATE` on the database, plus `USAGE` on `auth` and `REFERENCES (id)` on `auth.users`. `infra/database/roles.sql` grants them.

## Working next to Supabase's `auth` schema

`memberships.user_id` references `auth.users`, so Prisma has to know that schema. This has two effects:

- **`migrate dev` is not usable.** It sees Supabase's other `auth` tables as drift and offers to reset the schema. `pnpm db:new-migration` uses `migrate diff` instead, which never touches the live database.
- **A new database is "not empty"**, so `migrate deploy` refuses to start. `pnpm db:migrate` first marks the empty migration `0_baseline` as applied, which is Prisma's documented solution.

Foreign keys to tables outside Prisma use the `externalTables` feature, which is still in preview. Drafting migrations needs a shadow database; ours is `bookly_shadow`, so `bookly_migrator` does not need `CREATEDB`.

## Consequences

Prisma 8 replaces `$transaction` and the migration format, so moving to it will take real work. Only `packages/db` may import Prisma, which keeps that work in one place.

## Sources

- https://www.prisma.io/docs/orm/release-status
- https://www.prisma.io/docs/orm/v7/prisma-migrate/workflows/unsupported-database-features
- https://www.prisma.io/docs/orm/v7/prisma-client/using-raw-sql/raw-queries
- https://www.prisma.io/docs/orm/v7/prisma-migrate/understanding-prisma-migrate/shadow-database
- https://www.prisma.io/docs/orm/v7/prisma-schema/data-model/externally-managed-tables
- https://www.prisma.io/docs/orm/v7/prisma-migrate/workflows/baselining
