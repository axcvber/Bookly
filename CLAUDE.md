# Bookly

Multi-tenant appointment booking SaaS for service businesses. Customers book on a public page or through an AI assistant. Businesses manage services, staff, schedules, payments and customers.

- Spec: `docs/ARCHITECTURE.md`
- Build order: `docs/PHASES.md`
- Design: `docs/design/DESIGN.md` (style), `docs/design/tokens.css` (Tailwind theme), `docs/design/IMPLEMENTATION-NOTES.md` (behaviour), `docs/design/screens/` (reference HTML and PNG)

Check the current phase and step before starting work. If the code and the spec disagree, say so instead of choosing silently.

## Stack

- Turborepo, pnpm, TypeScript strict
- `apps/web`: Next.js App Router, Tailwind, shadcn/ui restyled with our tokens, TanStack Query, AI SDK UI
- `apps/api`: NestJS REST API
- `apps/worker`: NestJS with BullMQ, through `@nestjs/bullmq`
- `packages/scheduling`, `domain`, `db`, `ai`, `shared`, `emails`, `payments`, `evals`
- Self-hosted Supabase: PostgreSQL, Auth, Realtime. Files go to Cloudflare R2 through its S3 interface; Supabase Storage only stands in for it locally and in CI. Do not use the Data API or Edge Functions.
- Prisma, with raw SQL migrations for constraints, RLS, roles and functions
- OpenAI through the AI SDK, only in `packages/ai`. Model names come from env, never hard-coded.
- Stripe Connect and Billing (test mode), only in `packages/payments`. The one exception is the card form in the browser, on the payment page. Resend, Langfuse Cloud
- Dokploy on a VPS, GHCR, GitHub Actions

Check the official docs for the installed version of Prisma, Supabase, Stripe, AI SDK and Next.js. Do not rely on memory for their APIs.

## Non-negotiable rules

1. **PostgreSQL prevents double bookings.** Never remove or weaken `appointments_no_overlap`, or replace it with a check in code. Handle error `23P01` as `SLOT_TAKEN`.
2. **Tenant tables only through `withTenant()`.** The app connects as `bookly_app`, never as an owner, superuser or service role. Every tenant table has `tenant_id`, RLS and composite foreign keys. New `SECURITY DEFINER` functions need approval.
3. **One booking service.** The page, dashboard and assistant all use `packages/domain`. Appointment status changes only through its state machine.
4. **Time.** Store appointments in UTC and working hours in local time with the business time zone. Dates without a time are text such as `2026-12-28`, see `dates.ts` in `packages/shared`. No date arithmetic on raw `Date` objects. `packages/scheduling` never reads the clock; pass `now` in.
5. **Money.** Integer minor units with a currency. Decimals come from `currencyDigits()` in `packages/shared`, never from `Intl`. Only a verified webhook confirms a payment.
6. **Everything external is idempotent.** Webhooks, refunds, emails and booking creation must be safe to repeat. Never call an external service inside a database transaction.
7. **The assistant cannot commit changes.** Its tools read or propose. Only the customer's confirm request executes. The tenant and customer identity come from the server, never from the model. The insights chat uses fixed read-only tools that return totals, never model-written SQL.
8. **Validate inputs** with Zod schemas from `packages/shared`: requests, jobs, webhooks and model output.
9. **No secrets or customer data** in code, logs or traces.

## Conventions

- One NestJS module per domain: controller → service → `packages/domain`. Controllers only handle HTTP and never get the database. Services hold what NestJS provides (database, config, clock, queues, external calls) and call the domain functions. Rules and queries live in `packages/domain`, because the worker and the assistant use them too. Another module uses a service through `exports`, not the database.
- A module with jobs registers its queue with `BullModule.registerQueue()` and has a `@Processor()` that extends `JobProcessor`, which logs failures without their text. What has to be done is in the database; a job only says when to look, or which row.
- Typed domain errors, mapped to HTTP responses in one filter.
- Every endpoint uses `@Endpoint()` from `apps/api/src/openapi`, with Zod request and response schemas from `packages/shared`, so it is documented in OpenAPI. It has tests over HTTP for success, invalid input, not signed in and not allowed.
- Routes need a login unless marked `isPublic`. Those need a `limit` in `@Endpoint()`, from `apps/api/src/limits/limits.ts`. Routes for one business start with `/businesses/:tenantId` and set `roles` in `@Endpoint()`; `TenantGuard` checks both. Add each new one to the access table in `apps/api/test/roles.e2e-spec.ts`.
- Web pages read data on the server with `api()` from `@/lib/auth/session`, and forms use Server Actions. Every dashboard page calls `requireBusiness()` itself, with the roles it allows. Actions take the business ID from the form or component, not from the cookie, which a second tab may have changed; the API checks the role. Forms use `onSubmit={keepValues(action)}` next to `action`, so a mistake does not empty them. Pages arrive complete: `export const instant = false` instead of `<Suspense>` with a placeholder. Use `<Suspense>` only for a slow part of a page. Page titles are only the name, `{ title: 'Sign in' }`; the root layout adds "– Bookly".
- Web files: a route folder holds only Next.js files (`page`, `layout`, `route`, `error`). What belongs to one page or route group goes into its `_components/` and `_lib/` (server actions, hooks, types). As soon as a second page needs it, move it to `src/components/<area>/`, `src/hooks` or `src/lib/<area>/` (`api`, `auth`, `forms`, `logging`, `theme`). A helper with a single user lives next to it, not in `lib`. `src/components`, `src/hooks` and `src/lib` never import from `src/app`.
- Server code in `apps/web/src/lib` starts with `import 'server-only'` and gets settings from `getEnv()`. Client components get only the fields they show.
- After the signed-in user or the business changes, load the page fresh (`useFreshPage`, or a route handler): Next.js keeps earlier pages in memory.
- `proxy.ts` sets a Content Security Policy with a nonce, so scripts from elsewhere are blocked and no page may be prerendered. `SUPABASE_URL` is for the server; anything a browser or a login token sees uses `SUPABASE_PUBLIC_URL`.
- Images go through `resizeImage` in the browser and `FilesService` in the API, which stores a file before the database points to it and never replaces one. Only the key is stored.
- Logs are one JSON object per line in production, with the request ID. In the API and worker use NestJS's `Logger`, in the web app `log()` from `@/lib/logging/log`. Log codes, IDs and route patterns, never emails, names, tokens, real addresses or the text of unknown errors: it can quote data.
- Plan limits come from the `PLANS` config, never from scattered checks.
- Archive services and staff; do not delete them.
- Migrations must work with the previous app version. Review Prisma's generated SQL before committing, because it may try to drop objects it does not know about.
- Tests use real PostgreSQL, not mocks, for booking, tenancy and payments. Every rule above has a test that tries to break it.
- Size the tests by risk. Rules, permissions, money, time and tenancy get unit, database or API tests. A browser test is only for a critical journey through several pages, or for what no other test can see. Each runs once: customer pages on a phone, the rest on a computer.
- Comments explain why, not what.

## Design rules

- Order of authority: `ARCHITECTURE.md`, then `IMPLEMENTATION-NOTES.md`, then `DESIGN.md`, then the mocks. Sample data in the mocks is not a requirement.
- The exported HTML is a visual reference. Do not paste it into the app.
- Use design tokens only, never raw colour values in components.
- shadcn/ui provides behaviour and structure, not the look. Restyle each component to match the mocks as soon as it is added: height, radius, selected state, no borders or shadows. Never ship the default style. Add components only when needed, and do not use shadcn blocks or page templates.
- Every component is shown in every state on `/dev/components` (development only). Add new ones there. `apps/web/e2e/components.spec.ts` checks the whole page, so they need no test of their own.
- Page sections are a `Panel`, list entries a `ListRow`, forms a `Form` (in modals `ModalForm`). Fields are grey because they are on white panels. Dates are chosen with `DatePicker` and options with `Select`, never with the browser's own fields. Server Actions that change something use `runChange` from `@/lib/api/run-change`.
- Build modals from `Modal`, `ModalHeader`, `ModalForm` and `ModalFooter` in `components/ui/modal.tsx`, with `useSaveAction` for forms, and questions from `ConfirmDialog`. Never use `Dialog` directly.
- Join classes with `cn` from `@/lib/cn`, not from the `cn` package: ours knows our token names.
- `docs/design/tokens.css` is the only theme. When `shadcn init` or `add` generates colours, radii or a dark theme, delete them.
- In shadcn, `accent` means the hover background. Our brand colour is `primary`.
- Build these ourselves, with no shadcn version: service tile, staff option, day selector, time tile, booking summary, calendar grid and appointment block. Single-choice tiles are real radio groups.
- The accent colour is replaceable per business. Check contrast and choose light or dark text for it.
- For each UI step, take Playwright screenshots at 390px and 1440px, compare them with the mocks, and fix the differences.

## Commands

- `pnpm env:setup` – create `.env` (apps) and `infra/local/.env` (services) with random local secrets
- `pnpm env:production` – create `infra/dokploy/.env` for production; setup guide in `infra/dokploy/README.md`
- `pnpm services:up`, `pnpm services:down` (keeps data), `pnpm services:check`
- `pnpm files:check` – prove that a storage works with our code
- `pnpm db:setup` – create the database roles and the bucket for images; `pnpm db:migrate` – apply migrations. Tests need both, and running services
- `pnpm db:new-migration <name>` – draft a migration, then add RLS, grants and checks by hand. Never run `prisma migrate dev` or `migrate reset`: they try to reset Supabase's `auth` schema
- `pnpm demo issue "<name>" [--days 7]`, `pnpm demo list`, `pnpm demo revoke "<name>"` – a sample business with an owner, admin and staff account, printed once. On the server see `infra/dokploy/README.md`. New features add their data to `apps/api/src/demos/sample-business.ts`. Only `apps/api/src/demos` may import `@bookly/db/admin`, which bypasses RLS
- `pnpm emails:preview` – send every email in every variant to Mailpit, http://localhost:8025
- `pnpm e2e` – Playwright in `apps/web/e2e`, with its own web app and API on ports 3100 and 3101, so it can run next to `pnpm dev`. Needs running services
- `pnpm e2e:build` – the same tests, without `/dev/components`, against a production build
- `pnpm dev`, `pnpm build`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm format`

Not created yet:

- `pnpm eval` – assistant evals

## Working style

- Work on one step at a time. State a short plan first. Wait for approval when the step changes the schema, security, payments or assistant tools.
- When finished, run lint, typecheck and tests, tick the step in `docs/PHASES.md`, and summarise changes and open questions.
- Never skip, weaken or delete a failing test to make a step pass.
- Ask before adding a dependency that is not in the stack.
- Do not build anything from the "Not in v1" list.
