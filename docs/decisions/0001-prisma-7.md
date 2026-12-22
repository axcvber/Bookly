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
| Hand-written SQL for constraints, RLS, roles and functions | `prisma migrate dev --create-only`, then edit the SQL |
| `withTenant()` | `$transaction(async (tx) => ...)`, with `$executeRaw` inside |
| Migrate as `bookly_migrator`, run as `bookly_app` | The CLI reads its URL from the Prisma config file. The app passes its own URL to the driver adapter |

## Not covered by the docs, so we test it

- Whether `migrate dev` leaves exclusion constraints and RLS policies alone (steps 1.3 and 3.2).
- Which privileges the restricted roles need (steps 1.3 and 1.4).

`migrate dev` also needs a shadow database. Use a dedicated one, so `bookly_migrator` does not need `CREATEDB`.

## Consequences

Prisma 8 replaces `$transaction` and the migration format, so moving to it will take real work. Only `packages/db` may import Prisma, which keeps that work in one place.

## Sources

- https://www.prisma.io/docs/orm/release-status
- https://www.prisma.io/docs/orm/v7/prisma-migrate/workflows/unsupported-database-features
- https://www.prisma.io/docs/orm/v7/prisma-client/using-raw-sql/raw-queries
- https://www.prisma.io/docs/orm/v7/prisma-migrate/understanding-prisma-migrate/shadow-database
