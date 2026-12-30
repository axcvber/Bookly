# Bookly – Development Phases

Seven phases. Each ends with a gate: don't start the next phase until the gate passes and the result is deployed.

Do one step per Claude Code session, and split a step if it grows too large. Tick steps as they are done. Section numbers refer to `ARCHITECTURE.md`.

---

## Phase 1 – Foundation

**Goal:** a secure multi-tenant skeleton, deployed.

- [x] **1.1 Monorepo.** Turborepo, pnpm, apps and packages from §4, strict TypeScript, lint, Vitest. Pin the Prisma major version and record why.
- [x] **1.2 Local environment.** Supabase and Redis with Docker Compose. `.env.example`, with env validation at startup in every app.
- [x] **1.3 Database core.** `app` schema, `bookly_migrator` and `bookly_app` roles, `tenants`, `memberships`, `invitations`, `audit_log`, RLS policies.
- [x] **1.4 Tenant access.** `withTenant()` helper and the first pre-tenant lookup functions. Isolation tests, run as `bookly_app`: reads, writes, foreign keys and no tenant set.
- [x] **1.5 Auth.** Supabase Auth sign up and sign in with email or Google, JWT verification in NestJS, create business, invite and accept.
- [x] **1.6 Roles.** Guards for owner, admin and staff, with a test for each boundary. Team management: list members, change roles, remove people, cancel invitations. A business always keeps one owner.
- [x] **1.7 Design system.** Tailwind theme from `docs/design/tokens.css`, self-hosted Hanken Grotesk, shadcn/ui components restyled to match the mocks, custom booking components, all states shown on a `/dev/components` page. Stop for approval before building pages.
- [x] **1.8 Web shell.** Auth pages including password reset, create a business, accept an invitation, dashboard layout, business switcher, empty pages.
- [x] **1.9 Team page.** In Settings: list members, invite and copy the link, cancel an invitation, change a role, remove someone, leave.
- [x] **1.10 CI and logging.** gitleaks, in CI and before each push. Lint, typecheck and tests against real PostgreSQL and Redis. Structured JSON logs with request IDs and no customer data.
- [x] **1.11 Deployment.** Supabase (without Storage and Realtime), Redis and the apps on Dokploy at `bookly.axlisovsky.dev`, images through GHCR, memory limits, old images deleted, migration step, HTTPS, a Content Security Policy, database only reachable through SSH. Sign-in emails through Resend with our templates and real limits, no email addresses in the logs of Supabase. Diagram: system overview.

**Gate:** a user can sign up, create a business and invite a teammate on the live URL; isolation tests pass in CI.

---

## Phase 2 – Business setup

**Goal:** a business can enter everything needed to take bookings.

- [x] **2.1 Business profile.** Slug, time zone, currency, logo and cover photo upload to Cloudflare R2, accent colour, contact details. First check that the same S3 code works with R2 and with the local Supabase Storage.
- [x] **2.2 Services.** Create, edit, archive, categories, own order, prices in minor units, durations, buffers. When the currency changes, prices keep their numbers. The payment mode comes in 5.3.
- [x] **2.3 Staff.** Profiles, photo (R2), optional login, assigned services.
- [x] **2.4 Schedules.** Weekly hours with breaks, date overrides, time off, business holidays. Design: `schedule-desktop`.
- [x] **2.5 Policies.** Slot interval, minimum notice, maximum days ahead, cancellation and reschedule rules.
- [x] **2.6 Demos.** A command, on the server and locally, that issues a sample business with staff, services and schedules and an account for each role, lists them and revokes them. Expired ones are deleted every hour. Every later step adds its own data, starting with bookings in 3.3.

**Gate:** an owner can enter everything needed to take bookings.

---

## Phase 3 – Scheduling and booking

**Goal:** correct availability and no double bookings.

- [x] **3.1 Availability engine.** Pure `packages/scheduling` from §6. Unit tests for breaks, buffers, overrides, notice, midnight and daylight saving. Property tests: no returned slot overlaps a busy range.
- [x] **3.2 Appointments schema.** `customers`, `appointments`, `appointment_events`, exclusion constraint in a SQL migration, CI check that the constraint exists. Changing the time zone or currency of a business with bookings needs a rule. Also *Delete permanently* for archived staff who never had an appointment, for people added by mistake; the database refuses it for everyone else.
- [x] **3.3 Booking service.** State machine, holds, expiry, idempotency keys, `SLOT_TAKEN` handling, "any available" assignment. Bookings in the demos, made with it.
- [x] **3.4 Concurrency tests.** 100 parallel requests for one slot create one booking; the same for reschedules and expiring holds. Diagrams: booking states; two customers and one slot.
- [x] **3.5 Public booking page.** The API needs `BOOKING_LINK_SECRET` from here on. Repeat the test with 100 parallel requests over HTTP. Service, staff, date and time, details, confirmation. Mobile first, usable with a keyboard and screen reader. Design: `booking-mobile`, `booking-desktop`.
- [x] **3.6 Manage booking.** Secure link to view, cancel and reschedule within the policy. Also warn in the schedule editor when changes overlap existing appointments.
- [x] **3.7 Abuse protection.** Rate limits, also for sign-in: those requests reach Supabase from our server, so it needs the visitor's address. Limit on active holds. No bot check for now, see _Later_.
- [x] **3.8 Onboarding.** Guided manual setup that ends with a published booking link.

**Gate:** concurrency and daylight saving tests pass in CI; a booking without payment works on the live URL; a new owner can reach a published page without help.

---

## Phase 4 – Daily operations

**Goal:** a business can run its day in Bookly.

- [x] **4.1 Calendar.** Day and week views by staff member, filtered by role. Design: `calendar-desktop`.
- [x] **4.2 Manual bookings.** Create, move, cancel, mark no-show and undo it.
- [x] **4.3 Live updates.** Private Realtime channel per tenant that triggers a reload. Test that another tenant cannot subscribe.
- [x] **4.4 Notifications.** `notifications` table, worker, retries, failure list, reminder times per business.
- [x] **4.5 Emails.** Confirmation, reminder, reschedule and cancellation templates, `.ics` file, manage link (the worker needs `BOOKING_LINK_SECRET`). Then change the question before cancelling in the calendar, which says that Bookly does not tell the customer. Also the team invitation email; until then the owner copies the invite link. Also emails about time off: to owners and admins when someone asks, and to that person about the decision.
- [x] **4.6 Customers.** List, detail, notes, history, no-show count, export and erase.

**Gate:** rescheduling sends exactly one reminder at the new time; the calendar updates live in a second browser.

---

## Phase 5 – Payments and plans

**Goal:** both Stripe integrations work in test mode, including failure cases.

- [x] **5.1 Webhook base.** Separate endpoints for Connect and Billing, signature checks, `stripe_events`, idempotent jobs.
- [x] **5.2 Connect onboarding.** Connect a test account, show its status. The country of the business in its profile, because Stripe needs it.
- [ ] **5.3 Paid bookings.** Block paid services until the Stripe account is ready (`isReadyForPayments`), when saving a service and when booking. Store the Stripe account with each payment, because a business can disconnect it and connect another one, and decide what disconnecting means for unpaid holds. A payment that arrives late must not bring back an appointment of a customer who was erased. Decide again about the bot check, because unpaid holds block a calendar. Payment mode and deposit per service (new columns and form fields), and the deposit copied onto the appointment (`deposit_minor`). A booking policy for whether a late cancellation keeps the deposit. Deposit and full payment, hold countdown, confirmation by webhook only. Diagram: paid booking flow.
- [ ] **5.4 Failure cases.** Failed payment, abandoned payment, late payment, duplicate and out-of-order events.
- [ ] **5.5 Refunds.** Policy-based and manual refunds, with emails.
- [ ] **5.6 Subscriptions.** Free, Pro and Business. Checkout, Customer Portal, switching between paid plans, failed renewals, cancellation.
- [ ] **5.7 Plan limits.** Central `PLANS` config from §7, usage counts, server checks, 80% warning, upgrade prompts, downgrade handling, "Powered by Bookly" badge. Tests at, below and above each limit. AI limits are added in Phase 6.

**Gate:** every case in 5.4 has an automated test; upgrade and downgrade work on the live URL.

---

## Phase 6 – AI and analytics

**Goal:** an assistant that takes real actions safely, and useful numbers for owners.

- [ ] **6.1 AI base.** OpenAI through the AI SDK, model names in env, Langfuse tracing, cost tracking, plan limits, cost cap per tenant.
- [ ] **6.2 Read tools.** Services, staff and slots, with server-side date handling.
- [ ] **6.3 Customer verification.** Email code or manage link before existing bookings are shown.
- [ ] **6.4 Pending actions.** Propose tools, confirmation card, single-use confirm endpoint, expiry. Diagram: assistant confirmation flow.
- [ ] **6.5 Chat interface.** Streaming, slot buttons, confirmation card, switch to the normal form at any time. Design: `chat-mobile`.
- [ ] **6.6 Evals.** About 50 conversations with a fixed clock, metrics from §9, zero-tolerance checks in CI.
- [ ] **6.7 Setup assistant.** Text or price list to an editable draft in onboarding.
- [ ] **6.8 Analytics.** Bookings, revenue net of refunds, popular services, cancellations, no-shows, staff utilisation. Design: `analytics-desktop`. History by plan, CSV export for Business. All dates use the business time zone.
- [ ] **6.9 Owner insights chat.** Read-only tools over the 6.8 queries, Business plan only, about 20 eval questions with exact figures.

**Gate:** all targets in §9 are met; invented slots, unconfirmed changes and data leaks are 0; insights figures match the analytics page.

---

## Phase 7 – Launch

**Goal:** anyone can try Bookly with a demo account, with proof that it works.

- [ ] **7.1 Observability review.** Logs, health checks and alerts cover every service, and logs contain no customer data.
- [ ] **7.2 Security review.** Headers, permissions, secrets, dependency audit, attempts to cross tenants and roles.
- [ ] **7.3 Load test.** k6 on availability and booking; record p50 and p95 on the VPS.
- [ ] **7.4 End-to-end tests.** Check that the browser tests cover the flows in §12. Add only what is missing.
- [ ] **7.5 Public demo.** An access code in front of the whole app, on top of the login, which the demo command from 2.6 issues and revokes with each demo; also codes without a demo. Decide whether the public booking page needs one. Attempts to enter a code are limited like signing in: extend `POST /public/auth-attempts` from 3.7. Stripe test card hint, no emails to unverified addresses.
- [ ] **7.6 Landing page.** Product summary, pricing, how to get a demo account.
- [ ] **7.7 Diagrams.** Check that the Excalidraw diagrams from earlier steps still match the app. Sources (`.excalidraw`) and SVGs are in `docs/diagrams/`.
- [ ] **7.8 README and video.** Problem, architecture, how double booking is prevented, test and eval results, trade-offs, known limits, short walkthrough video.

**Gate:** a stranger can book as a customer and see it appear in the owner's calendar, using only the public demo.

---

## Later

Google Calendar sync, waitlist, SMS, several services per appointment. A bot check (Cloudflare Turnstile) before booking and before emails, if the rate limits are not enough.
