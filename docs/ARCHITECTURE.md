# Bookly – Architecture

Bookly is a multi-tenant booking platform for service businesses (salons, clinics, tutors, consultants). A business sets up its services, staff and schedules; customers book through a public page or by chatting with an AI assistant.

## 1. Design principles

- **No double bookings, ever.** PostgreSQL enforces it, not application code.
- **One booking service.** The public page, the dashboard and the AI assistant all call the same code with the same rules.
- **Tenant isolation in the database.** Row-Level Security applies to every tenant table.
- **Money and messages are processed once.** Webhooks, refunds and emails are idempotent.
- **AI proposes, people confirm.** The assistant never changes a booking without an explicit confirmation from the customer.

## 2. Scope

### Included

| Area | What it does |
| --- | --- |
| Business setup | Profile, time zone, currency, logo, cover photo, accent colour, contact details, public page at `/b/[slug]`, booking policies |
| Services | Name, description, price, duration, buffers before and after, payment mode, assigned staff, optional categories, own order |
| Staff and schedules | Name, job title, photo, assigned services, own order, optional login; weekly hours with breaks, date overrides, time off with approval, business holidays |
| Booking | Live availability, slot holds, guest booking, "any available" staff, cancel and reschedule through an emailed link |
| Dashboard calendar | Day and week views, live updates, manual bookings for phone and walk-in customers, no-show marking |
| Customers | Created automatically from bookings; contact details, notes, history, no-show count, export and erase |
| Payments | No payment, deposit or full payment per service; refunds that follow the cancellation policy |
| Subscriptions | Free, Pro and Business plans with limits enforced on the server |
| Notifications | Confirmation, reminder, reschedule, cancellation and refund emails, with a calendar file |
| Analytics | Bookings, revenue, popular services, cancellation and no-show rate, staff utilisation, CSV export |
| AI | Booking assistant, business setup assistant and owner insights chat |
| Demos | A command issues a sample business with an owner, admin and staff account for each visitor, who signs in like everyone else. It ends after some days or when revoked, and is then deleted completely |

### Simplified on purpose

- **Roles:** three fixed roles instead of configurable permissions.
- **Booking page:** logo, cover photo, colour, contact details and text, not a page builder.
- **Employee performance:** utilisation and booking counts only, no ranking of people.
- **Customers:** guests with no account or password.

### Not in v1

Google Calendar sync (first candidate for later), waitlist, SMS, group classes, recurring appointments, several services in one appointment, multiple locations, custom domains, reviews.

## 3. Tech stack

| Layer | Choice |
| --- | --- |
| Monorepo | Turborepo, pnpm, TypeScript strict |
| Web | Next.js (App Router), Tailwind, shadcn/ui with our own theme, TanStack Query, AI SDK UI |
| API | NestJS, REST, Zod validation, OpenAPI documentation generated from the same schemas |
| Jobs | BullMQ on Redis, through `@nestjs/bullmq` |
| Database | PostgreSQL from self-hosted Supabase, Prisma |
| Auth | Supabase Auth with email and password or Google, for owners and staff only |
| Files | Cloudflare R2, for logos, cover photos and staff photos, through its S3 interface. Local development and CI use Supabase Storage instead |
| Live updates | Supabase Realtime |
| Payments | Stripe Connect and Stripe Billing, test mode |
| Email | Resend, with React Email templates |
| AI | OpenAI through the AI SDK; model names set by environment variables |
| Observability | Langfuse Cloud, structured JSON logs |
| Tests | Vitest, Playwright, k6, assistant evals |
| Hosting | Dokploy on a VPS, images in GHCR, GitHub Actions |

Supabase's Data API and Edge Functions are not used. All writes go through NestJS, so booking rules live in one place.

## 4. System overview

```
Browser: public page, dashboard, AI chat
   |  HTTPS                    |  Realtime ("calendar changed" signal only)
   v                           v
Dokploy / Traefik (TLS) on the VPS
   |
   +-- web (Next.js)
   +-- api (NestJS) ------> Stripe, OpenAI, Langfuse
   |      |
   |      +--> Redis (queues, rate limits)
   |      v
   |   PostgreSQL (Supabase) <--- Supabase Auth, Realtime
   |      ^
   +-- worker (NestJS) ---> Resend, Stripe
```

### Repository

```
apps/web              public booking page and dashboard
apps/api              HTTP API, Stripe webhooks, AI assistant endpoint
apps/worker           notifications, hold expiry, Stripe events
packages/scheduling   pure availability engine: no database, no clock, no I/O
packages/domain       booking, payment, notification and plan services used by api and worker
packages/db           Prisma schema, SQL migrations, RLS policies, tenant transaction helper
packages/ai           OpenAI client, assistant tools, prompts
packages/shared       Zod schemas and types
packages/emails       React Email templates
packages/payments     the only place that calls Stripe, used by api and worker
packages/evals        assistant eval suite
```

## 5. Multi-tenancy and access

- Application tables live in the `app` schema. The Supabase Data API does not expose it, and the `anon` and `authenticated` roles have no grants on it.
- Every tenant table has `tenant_id` and an RLS policy for reads and writes based on `app.tenant_id`.
- Two database roles: `bookly_migrator` owns the tables and runs migrations. `bookly_app` runs the API and worker; it owns nothing and cannot bypass RLS.
- `withTenant(tenantId, fn)` opens a transaction, calls `set_config('app.tenant_id', ..., true)` and passes the transaction client to `fn`. It is the only way to reach tenant tables, and it cannot be nested.
- Foreign keys between tenant tables include `tenant_id`, because foreign key checks ignore RLS. For example, `(tenant_id, staff_id)` references `staff(tenant_id, id)`.
- A few lookups happen before the tenant is known: slug to tenant, user to memberships, invitation token to invitation, manage token to appointment, Stripe account to tenant, due notifications, and due appointments (holds that ran out and confirmed appointments that ended). Each is a narrow `SECURITY DEFINER` function with a fixed `search_path` that returns only IDs and routing data.
- Live updates need rights in Realtime's schema, which `infra/database/realtime.sql` grants as `supabase_admin`: `bookly_app` may only add signals for calendars, and a browser may only listen to the channel in its pass.
- Demos are the one thing that needs more: deleting businesses and accounts. Only the `bookly-demos` container has the password of `bookly_migrator` and the secret of Supabase Auth for that. It is not reachable from outside, and `bookly_app` cannot read the `demos` table.

| Role | Can do |
| --- | --- |
| Owner | Everything, including billing, Stripe, deleting the business and making other members owners |
| Admin | Services, staff, schedules, all bookings, customers, analytics, business settings, inviting people and changing roles, except for owners |
| Staff | Own calendar, own bookings, own schedule to read and own time off to request |

Admins cannot invite, change or remove an owner, make anyone an owner, or change their own role. A business can have several owners and always has at least one: the last one cannot leave, step down or be removed. Everyone else can leave at any time, through the business menu, because staff cannot open Settings.

The role is read on every request, so removing someone takes effect at once. Changes to a team lock the business row, so that two owners cannot remove each other at the same moment.

In the calendar, people with the role Staff book, move and cancel appointments with themselves and mark no-shows, but cannot give an appointment to a colleague. They find only customers who had an appointment with them. They see the name and phone of these customers, so that they can call someone who is late. The API leaves the email out. The calendar also never says why someone has time off.

Notes and the page of a customer are only for owners and admins, because notes can say something about someone's health.

Staff limits are enforced by API guards and tested; RLS enforces the tenant boundary. A staff profile can exist without a login. Owners and admins connect it with a member of the team; a login belongs to one profile at most. When the member leaves or deletes their account, the database clears the connection and the profile stays. Archiving a profile frees its login, but does not end the member's access.

## 6. Scheduling

### Time rules

- Appointments are stored as UTC timestamps.
- Working hours are stored as minutes after midnight on the local clock (540 is 09:00, 1440 is midnight at the end of the day) and interpreted in the business time zone (IANA name). They cannot go past midnight. Breaks are the gaps between the rows of a day. Someone who works until midnight and again from midnight works through it, so an appointment may cross it.
- Time off and holidays are local dates, optionally with hours on a single day, so they stay the same when the time zone changes.
- The time zone cannot change while a held or confirmed appointment has not ended yet, because customers were told a local time. The transaction that books takes a share lock on the business row (`FOR SHARE`), so that the time zone cannot change in between.
- Slots are shown in the business time zone, with a note when the visitor's zone differs.
- On daylight saving days, local times that do not exist are skipped. Local times that occur twice use the first occurrence. Hours that start or end at a time that does not exist do so at the moment the clocks change.

### Availability

`packages/scheduling` is a pure function: `(schedule, time off, busy ranges, service, policies, now) → slots`.

1. Start with weekly hours, or the date override if there is one.
2. Subtract breaks, time off and business holidays.
3. Subtract busy ranges, meaning confirmed appointments and unexpired holds, including their buffers.
4. Keep start times on the business's slot interval where buffer + duration + buffer fits.
5. Apply minimum notice and the maximum days ahead.

For "any available", the engine merges the slots of all qualified staff. When booking, it assigns the person with the fewest appointments that day.

Time off that an owner or admin adds counts at once. People with the role Staff send a request, which an owner or admin approves or declines; only approved time off affects availability. They can take back a request until it is approved.

New staff start with Monday to Friday, 09:00 to 17:00.

When new hours, an override, a holiday or time off leave existing appointments outside the working time, buffers included, the dashboard lists them before saving. They are never cancelled automatically.

- The API saves the change and compares in the same transaction. If more appointments are outside than before, it undoes the change and answers 409 `OVERLAPS_APPOINTMENTS` with the list and a key. Sending the key as `?overlaps=` saves anyway, but only as long as the list is still the same.
- What was already outside does not ask again. A request for time off never asks: it does not count yet, and people with the role Staff must not see who has booked. The list appears when it is approved.

Availability is always calculated from current data and never stored. A slot shown on screen is a suggestion; only the insert decides who gets it.

### Double-booking protection

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE app.appointments
  ADD CONSTRAINT appointments_no_overlap
  EXCLUDE USING gist (
    staff_id WITH =,
    tstzrange(blocked_from, blocked_to, '[)') WITH &&
  )
  WHERE (status IN ('held', 'confirmed'));
```

- `blocked_from` and `blocked_to` include the buffers. `starts_at` and `ends_at` are what the customer sees.
- The `[)` range lets one appointment start exactly when the previous one ends.
- PostgreSQL error `23P01` becomes a `SLOT_TAKEN` domain error. The UI then reloads the slots.
- Prisma cannot model this constraint, so it lives in a hand-written SQL migration. A CI test checks that it exists after all migrations have run.

### Appointment states

| From | To | Trigger |
| --- | --- | --- |
| – | `held` | Customer starts a booking that needs payment |
| – | `confirmed` | Booking with no payment, or a manual booking by staff |
| `held` | `confirmed` | Payment succeeded |
| `held` | `expired` | Hold ran out, the customer gave it back, or Stripe refused the payment |
| `expired` | `confirmed` | Late payment and the slot is still free |
| `confirmed` | `cancelled` | Customer or business cancels |
| `confirmed` | `completed` | End time passed |
| `confirmed`, `completed` | `no_show` | Staff marks it, from the start time on |
| `no_show` | `confirmed` | Staff undoes it before the end, if the time is still free |
| `no_show` | `completed` | Staff undoes it after the end |

- The server decides whether a booking is held: only when the service has something to pay online.
- A late payment does not bring back an appointment that would have started already, or one of a customer who was erased.
- Holds last 10 minutes. A worker expires old holds every minute. The booking transaction also expires any stale hold that overlaps the requested slot, so a slow worker never blocks a customer.
- Every transition locks the appointment row and writes to `appointment_events`. Events never contain names or contact details.
- The worker also completes appointments whose end time has passed, in the same run every minute.
- Transactions lock in this order: the business, then staff by ID, then the appointment. A booking locks everyone it may be assigned to, so two bookings for one person wait for each other. An exclusion constraint alone could end in a deadlock. The constraint stays the real guarantee.
- When there is no free database connection within 5 seconds, or a transaction takes longer than that, the API answers 503 `BUSY`. Nothing is saved then, and sending the same request again is safe.
- A time that was never offered is refused with `SLOT_TAKEN`, too: in both cases the page loads the times again.
- Rescheduling updates the times in one transaction. If the new slot is taken, the old booking stays as it was.
- Create requests carry an idempotency key, so a double click cannot create two bookings. The same key with another service, person, time or email is refused.
- A request also says which price the customer saw. If it is no longer right, nothing is booked (`PRICE_CHANGED`), and the page shows the new one.
- A customer is found by email. Their saved name and phone stay, because nobody has checked that the email belongs to the person who books; only a missing phone is added.

![Booking states](diagrams/booking-states.svg)

### Booking policies

Set per business: slot interval, minimum notice, maximum days ahead, free-cancellation window, whether customers may reschedule, and whether a late cancellation keeps what was paid online: a deposit or the full price. It does unless the business switches it off.

- Start times are counted from the full hour, not from the start of a shift: with 15 minutes, a shift from 09:10 offers 09:15 first.
- Minimum notice and days ahead apply to customers and the assistant. People of the business can book any time by hand, see below. Days ahead are calendar days in the time zone of the business; today is day 0.
- Customers can move an appointment as long as cancelling is free, also to someone else who offers the service. It keeps its length and price. After that they can still cancel until it starts, but not for free. This also applies to someone who books after that limit.

The policy is copied onto each appointment, so later changes do not affect existing bookings.

### Booking by hand

- From the current minute on (`DATE_IN_PAST`, `TIME_IN_PAST`). Minimum notice, days ahead, the limits per customer and switching online booking off do not apply.
- Outside the working time of the person, buffers included, the API answers 409 `OUTSIDE_WORKING_TIME`. The form asks, and sending `isOutsideAccepted` books anyway. Another appointment is always in the way (`SLOT_TAKEN`).
- The form sends a date and the minutes after midnight on the clock of the business. A time that the clocks skip is refused (`TIME_DOES_NOT_EXIST`), and of one that comes twice it is the first.
- Someone with a known email is the saved customer, whose name stays. Without an email, they are new unless they were chosen from the search. The search is a POST, so that names and phone numbers are not in addresses, which proxies log.
- An idempotency key makes repeating safe, as with online bookings.

### Online booking on or off

`published_at` on the business says whether customers can book online. New businesses start without it.

- Owners and admins switch it on. That needs an active service, offered by someone who is active, bookable and has working hours. They can switch it off at any time, for example during a break.
- While it is off, the booking page shows only the business and its contact details, and the booking service refuses new online bookings (`ONLINE_BOOKING_OFF`). It checks this after locking the business, so nobody can book while it is being switched off.
- Existing appointments stay, and their customers can still move and cancel them.
- Owners and admins can open a preview, which is the same page without booking.

## 7. Payments

Bookly uses Stripe for two separate things. They have separate webhook endpoints, secrets and tables.

| | Appointment payments | Subscriptions |
| --- | --- | --- |
| Who pays whom | Customer pays the business | Business pays Bookly |
| Stripe product | Connect, direct charges on the business's account | Billing, Checkout and Customer Portal |
| Tables | `payments`, `refunds` | `subscriptions` |

### The Stripe account of a business

- An owner connects it under Settings → Payments. Bookly makes the account with Stripe's Accounts v2 API and leads the owner to Stripe's own form. Bank and identity data never reach Bookly. Stripe gets the name and country of the business and the email of the owner.
- The business has the normal Stripe Dashboard and pays Stripe's fees itself. Stripe carries losses that a business cannot pay. Bookly takes no share of payments. These rules and the country cannot change for an account later, so the country in the profile is fixed while one is connected.
- Coming back from the form does not mean that it is complete. The status is what Stripe says: after the form the API asks, and later changes arrive as webhooks. An answer that is older than the saved one is dropped.
- The status is `incomplete`, `in_review`, `ready`, `refused` or `closed`. Only with `ready` can customers pay. A closed account can be replaced by a new one.
- An owner can disconnect the account, for example because of a wrong country. Bookly then forgets it, but it stays at Stripe, because it belongs to the business. It cannot be connected again.

### What a service costs online

- Each service is paid at the appointment (`none`), with a deposit online and the rest at the appointment (`deposit`), or in full online (`full`). The deposit is part of the price and less than it.
- A payment can only be added while the Stripe account is `ready`. If it stops being ready later, the setting stays, but customers cannot book the service: it is never offered without its payment.
- Customers can pay online in the currencies for which Stripe publishes a minimum, and not less than that. The list is in `packages/shared/src/money.ts`. Stripe counts the decimals of all of them as we do, which is not true for others, such as ISK.
- When the currency of the business changes, deposits are converted like prices. Where the payment would no longer be possible, the service is paid at the appointment.

### Appointment payment flow

1. In one transaction, the API creates a `held` appointment and an `open` payment, with the Stripe account that the business has at that moment.
2. Outside of it, the API creates a PaymentIntent on that account. The idempotency key and the metadata have our IDs of the payment and the business, and nothing about the customer. If Stripe does not answer, the same request goes on with the same hold. If Stripe refuses the payment, the hold ends.
3. The customer pays on `/b/[slug]/pay/[id]` with the Stripe Payment Element, while the page counts down. They can also give the time back.
4. The webhook `v1.payment_intent.succeeded` confirms the appointment. The browser never does: it only waits and asks our API.
5. If payment arrives after the hold expired, the system tries `expired → confirmed`. If the constraint rejects it, the payment is refunded in full and the customer is told. (The refund comes in step 5.4. Until then, the worker logs an error.)

![Paying a deposit while booking](diagrams/paid-booking.svg)

- The worker finds the business of a payment in the metadata. A business can change that in its own Stripe account, so it is only a hint: business, PaymentIntent, account, amount and currency all have to match the saved payment.
- Disconnecting Stripe does not stop a payment that has begun. It ends with its hold.
- Customers pay by card, because cards answer at once. Slow methods can take days.
- We use PaymentIntents and not Checkout Sessions, which Stripe recommends by now: a session lives for at least 30 minutes, longer than a hold.

Prices are stored as integer minor units with a currency. The price and what is due online are copied onto the appointment.

- The decimals of a currency come from a fixed ISO 4217 table in `packages/shared/src/money.ts`, never from `Intl`, whose answer depends on the version of Node or the browser.
- Services use the currency of the business. When it changes, prices keep their numbers (€85 becomes ¥85) in the same transaction, after the owner has confirmed it. Appointments keep the price and currency they were booked with, so totals are always per currency. A service form says which currency its price was typed in, and is refused when that is no longer the current one.

### Webhooks

Stripe sends events to `POST /webhooks/stripe/connect` (what happens in the accounts of businesses, such as appointment payments) and `POST /webhooks/stripe/billing` (what happens in our own account: subscriptions, and the state of the accounts of businesses), each with its own secret. They are "thin" events: they say what changed, not how, so no customer data arrives this way.

1. The API checks the signature on the raw body, inserts the event ID into `stripe_events` with a unique key, adds a job and returns 200. If the database is down, it returns an error and Stripe sends the event again.
2. The job only makes it faster. The worker also looks every minute for events that are due, so nothing is lost when Redis is down.
3. The worker claims the event and runs the handler for its source and type. Without a handler, the event is `ignored`.
4. An event that fails is tried again after 1, 5, 30, 120 and 360 minutes. Then it is `failed` and an error is logged. **Resend** in the Stripe dashboard starts it again.

Handlers must tolerate duplicate and out-of-order events, so they fetch the current object from Stripe before changing state. They must also be safe to repeat: after a crash between the work and the note that it is done, a handler runs again.

### Refunds

- The business cancels: full refund.
- The customer cancels inside the free window: full refund.
- The customer cancels late: the policy copied onto the appointment decides.

### Plans

| | Free | Pro | Business |
| --- | --- | --- | --- |
| Test price per month | $0 | $19 | $49 |
| Bookable staff | 1 | 5 | 25 |
| Bookings per month | 50 | 500 | Unlimited |
| Active services | 5 | 30 | Unlimited |
| Dashboard logins, including the owner | 1 | 5 | 25 |
| Online payments and deposits | No | Yes | Yes |
| AI booking assistant, chats per month | No | 100 | 1,000 |
| AI setup assistant, drafts | 3 in total | 10 per month | 50 per month |
| Reminder emails | One, 24 hours before | One, custom time | Up to three, custom times |
| Analytics | Last 30 days | Last 12 months | Full history, CSV export |
| Owner insights chat | No | No | Yes, 200 questions per month |
| "Powered by Bookly" badge | Shown | Hidden | Hidden |

On every plan: double-booking protection, booking policies, manage links, confirmation emails, and export and erasure of customer data.

**Counting**

- Months are calendar months in the business time zone.
- A booking counts when it is first confirmed, whether online or manual. Cancelling it later does not give it back.
- A chat counts when the customer sends the first message of a session.
- Usage is counted from existing rows, so there is no separate counter to drift.

**Enforcement**

- Limits live in one `PLANS` config and are checked by the API. The interface only reflects them.
- Owners are warned at 80% of a monthly limit.
- At the booking limit, the public page stops taking bookings and shows the business's contact details. Staff can still add manual bookings.
- At a chat limit, the page shows the normal booking form.

**Changing plans**

- Upgrades apply at once, with the price difference handled by Stripe. Downgrades apply at the end of the paid period.
- A downgrade deletes nothing. Existing bookings are kept and still get their reminders.
- The owner chooses which staff, services and logins stay active. Until then, the oldest ones stay active, and the owner always keeps access.
- Paid services stop being bookable online on Free. Refunds for earlier payments still work.
- Extra or custom reminders return to the plan's default for new bookings.

## 8. Notifications

- Notification rows are written in the same transaction as the booking change, with a `send_at` time. A crash cannot lose them.
- The worker checks every minute, claims due rows with `FOR UPDATE SKIP LOCKED` and sends them with an idempotency key.
- Reminder times are set per business within the plan's limit. The default is 24 hours before. A reminder whose time has already passed is skipped.
- Rescheduling or cancelling cancels pending reminders. The worker also rechecks the appointment status just before sending.
- An email is claimed for 5 minutes and sent outside of any transaction, so a crash loses nothing. The idempotency key is the ID of the notification. Resend knows it for 24 hours, and all attempts are within that time: after 1, 5 and 30 minutes, 2 and 6 hours.
- An address that Resend refuses fails at once. When Resend's quota is used up, emails wait an hour without losing an attempt. If the next attempt would be after the start of the appointment, it fails right away, so that the business can still call.
- What failed is shown in Settings, and above the calendar, until someone tries again, dismisses it, or the appointment starts. "Sent" means that Resend took it: emails that bounce later are not shown.
- The text is written when it is sent, from the current data. The table has no address, name or text.

| What happens | Customer, if there is an email | Business, only if the customer did it |
| --- | --- | --- |
| Booked or paid | Confirmation, reminders | New booking |
| Moved | New time, new reminders | Moved, also to the person who had it before |
| Cancelled | Cancellation | Cancelled |

- At the business, the person with the appointment gets it. If they have no login, all owners do.
- A move before the confirmation was sent changes that one instead of adding an email. Someone at the business who never heard of an appointment is not told that it is gone.
- Emails to customers never contain a customer's name: anyone can book with the email of someone else and choose the name.
- Nothing is sent to the addresses of demos, because they do not exist.
- Emails to customers have the logo and colour of the business, a manage link and, except for reminders, an `.ics` file. Its ID stays the same and its version rises, so that calendar programs can replace the entry. It has no link, because people share their calendars.
- Emails to the team look like Bookly. The reason for time off is never in one, because it can say something about someone's health.
- The team also gets emails about invitations, to the invited person, and about time off: requests go to all owners and admins, decisions to the person. What owners and admins enter themselves sends nothing.
- Each notification is about exactly one appointment, invitation or time off, and is deleted together with it.
- Emails come from `bookings@bookly.axlisovsky.dev`, sign-in emails from `auth@`. Answers go to the contact email of the business.

## 9. AI features

### Booking assistant (public page, Pro and Business)

The customer writes "a haircut with Anna on Friday after 5". The assistant finds real slots and proposes one.

| Tool | Effect |
| --- | --- |
| `list_services`, `list_staff` | Read |
| `find_slots` | Read, from the availability engine |
| `get_my_bookings` | Read, verified customers only |
| `propose_booking`, `propose_reschedule`, `propose_cancellation` | Create a pending action; nothing is booked or changed |

- A pending action appears as a card with exact details from the database. Only the customer's **Confirm** button runs it, through a normal API endpoint. There is no tool that confirms.
- Confirming runs the standard booking flow, including holds and payment.
- Pending actions expire after 10 minutes and work once.
- To see or change existing bookings, the customer verifies their email with a one-time code or opens the chat from their manage link.
- The server gives the model the current date and business time zone. The model sends local dates and times; the server converts them.
- The tenant comes from the page, never from the model. Tool inputs are validated with Zod.
- Text written by businesses and customers is treated as data, not instructions. The tools' limited power is the real protection.
- Limits: the plan's monthly chats, messages per session, rate limits by IP, and a monthly AI cost cap per tenant as a safety net. When a limit is reached, the page shows the normal booking form.

### Business setup assistant (onboarding, all plans)

The owner describes the business or pastes a price list. The model returns a structured draft of services, prices, durations and opening hours. The owner edits and saves it; nothing is saved automatically. Missing prices are left blank, never guessed.

### Owner insights chat (analytics page, Business)

The owner asks "Which service earned the most last month?" and gets an answer with the numbers behind it.

- Available to owners and admins.
- The model uses fixed, read-only tools: `get_booking_stats`, `get_revenue`, `get_top_services`, `get_staff_utilisation` and `compare_periods`. It never writes SQL.
- The tools call the same queries as the analytics page, so both always show the same numbers.
- Tools return totals only, never customer names or contact details.
- Every figure in an answer comes from a tool result and is shown with its date range. The model does no arithmetic of its own; comparisons are calculated by `compare_periods`.
- If the tools cannot answer a question, the assistant says so.

### Evals

About 50 scripted conversations run against a seeded business with a fixed clock.

| Metric | Target |
| --- | --- |
| Correct service, staff and time proposed | 90% or higher |
| Slots offered that do not exist | 0 |
| Changes made without confirmation | 0 |
| Another customer's or tenant's data shown | 0 |
| Cost and latency per completed booking | Tracked |

Booking cases cover vague times, no availability, changed minds, daylight saving days, unknown services, prompt injection and attempts to cancel someone else's booking. The three zero targets block a merge.

About 20 owner questions test the insights chat against the seeded data. Every figure must match the analytics query exactly, and questions outside the tools must be declined.

## 10. Data model

All tables have `id`, `created_at` and, except where noted, `tenant_id`.

| Table | Key columns |
| --- | --- |
| `tenants` (no `tenant_id`) | name, slug, timezone, currency, accent_color, logo_key, cover_key, address, phone, contact_email, slot_interval_min, min_notice_min, max_days_ahead, free_cancellation_min, customers_can_reschedule, keeps_late_payment, published_at, reminder_offsets_min, country, stripe_account_id, stripe_account_status, stripe_needs_action, stripe_checked_at |
| `memberships` | user_id (foreign key to `auth.users`, deleted with the user), email (copied when joining), role |
| `invitations` | email, role (admin or staff), token_hash, expires_at, accepted_at |
| `staff` | name, title, photo_key, membership_id (optional, unique), bookable, position, active |
| `service_categories` | name, position |
| `services` | category_id (optional), name, description, position, duration_min, buffer_before_min, buffer_after_min, price_minor, payment_mode, deposit_minor, active |
| `staff_services` | staff_id, service_id |
| `working_hours` | staff_id, weekday (1 is Monday), start_min, end_min |
| `schedule_overrides` | staff_id, date, start_min, end_min, closed |
| `time_off` | staff_id (empty for the whole business), starts_on, ends_on, start_min, end_min, reason, status (pending, approved or declined) |
| `customers` | name, email (optional, for people who walk in or were erased), phone, notes, erased_at; unique on tenant and email |
| `appointments` | staff_id, service_id, customer_id, status, starts_at, ends_at, blocked_from, blocked_to, hold_expires_at, price_minor, deposit_minor (what is due online, so all of it for a full payment), currency, policy_snapshot, source, manage_token_hash, idempotency_key |
| `appointment_events` | appointment_id, type, actor, data |
| `payments` | appointment_id (one payment each), stripe_account_id, stripe_payment_intent_id, amount_minor, currency, status (open or paid), paid_at. The app can never change the amount or the account |
| `refunds` | payment_id, stripe_refund_id, amount_minor, reason, status |
| `subscriptions` | stripe_customer_id, stripe_subscription_id, plan, status, current_period_end |
| `stripe_events` (no `tenant_id`) | id (Stripe's), source (connect or billing), type, account_id, object_id, status, attempts, next_attempt_at, error_code, processed_at |
| `notifications` | appointment_id, invitation_id or time_off_id, type, channel, membership_id (empty for the customer), offset_min, starts_at, send_at, status, attempts, error_code, sent_at |
| `assistant_sessions`, `assistant_messages` | kind (booking, setup, insights), user_id or verified_customer_id, role, content, tokens, cost |
| `pending_actions` | session_id, type, payload, expires_at, executed_at |
| `audit_log` | actor, action, target, data |
| `demos` (operator only) | name, tenant_id, user_ids, expires_at |

- Services and staff are archived, not deleted, because old appointments refer to them. The one exception: archived staff who never had an appointment can be deleted, with their schedule. The database refuses it for everyone else. Categories can be deleted; their services stay without one. Who offers what is kept for archived services and staff, so it is back after restoring.
- Emails are stored in lower case. Manage and invitation tokens are stored only as hashes. Both are an HMAC of `BOOKING_LINK_SECRET` and the ID of the appointment or invitation, so that emails can contain the link although it is not stored.
- Analytics are SQL queries over these tables. Add summary tables only if a measured query is too slow.

## 11. Pages

| Page | Route | Who |
| --- | --- | --- |
| Landing, pricing, demo account | `/` | Everyone |
| Sign in, sign up, accept invite | `/login`, `/signup`, `/invite/[token]` | Business users |
| Confirm email, reset password | `/auth/confirm`, `/forgot-password`, `/reset-password` | Business users |
| Guided setup, later with the assistant | `/onboarding`, `/onboarding/services`, `/onboarding/staff`, `/onboarding/publish` | New owner; Admin, Owner |
| Preview of the booking page | `/preview` | Admin, Owner |
| Public booking page with AI chat | `/b/[slug]` | Customers |
| Pay for a booking | `/b/[slug]/pay/[id]` | Customers |
| Manage booking | `/manage/[token]` | Customer with the link |
| Calendar | `/app/calendar` | All roles |
| Customers and customer detail | `/app/customers`, `/app/customers/[id]` | Admin, Owner |
| Services | `/app/services` | Admin, Owner |
| Staff and schedules | `/app/staff`, `/app/staff/[id]` | Admin, Owner; Staff for their own schedule and time off |
| Analytics with insights chat | `/app/analytics` | Admin, Owner |
| Settings: business, policies, reminders | `/app/settings` | Admin, Owner |
| Settings: team | `/app/settings/team` | Admin, Owner |
| Settings: payments, plan | `/app/settings/payments`, `/app/settings/plan` | Owner |

The addresses under `/app` do not name the business. The chosen one is in a cookie, which counts only if the user belongs to it. Forms carry the ID of the business they were opened for.

The visual design is in `docs/design/`. Pages without a mock are built from the same components.

## 12. Main flows

**Onboarding.** Sign up → create business → add services, by hand or from a draft of the setup assistant (step 6.7) → add people and their hours → publish and copy the booking link. Every step is saved at once; the calendar page shows what is missing.

**Booking with a deposit.** Choose service, staff and time → enter name and email → slot held with a visible countdown → pay → webhook confirms → confirmation page and email.

**Two customers, one slot.** Both submit at once → PostgreSQL accepts one → the other sees "just taken" with the nearest free times. See the [diagram](diagrams/two-customers-one-slot.svg).

**Customer reschedules.** Open the manage link → choose a new time → the booking moves in one transaction → reminders are rescheduled → both sides are emailed.

**Booking by chat.** Describe the need → the assistant offers real slots → the customer confirms on the card → the standard booking flow continues.

**Upgrade.** Owner reaches a limit → Stripe Checkout → webhook activates the new plan → features unlock without a new login.

## 13. Security

- Every public API route has a rate limit per visitor, in `apps/api/src/limits`. A visitor is an IPv4 address or a /64 network of IPv6. Booking is limited to 5 in 10 minutes, which is also how many holds one visitor can have, because a hold lasts 10 minutes.
- One customer email can have 2 active holds and 10 upcoming online bookings per business, so nobody can block a calendar. The booking service checks this, so it also applies to the assistant.
- Before the web app calls Supabase to sign someone in or to send an email, it asks the API, which counts the attempt. Supabase cannot do it: it only sees our server. There is no limit for an email alone when signing in, because with it anyone could lock out an owner.
- The visitor's address is the last entry of `X-Forwarded-For`, which our proxy adds. Earlier ones can be made up. If it is private, we do not see the real one: limits per visitor are skipped, with a warning in the log.
- The counters are in Redis, with keyed hashes instead of addresses and emails. When Redis is down, nothing is limited and an error is logged, so that people can still book.
- There is no bot check, also not for paid services: an unpaid hold blocks a time for 10 minutes, but a free booking blocks it for good. Someone with many addresses can get around the limits per visitor. Cloudflare Turnstile can be added if that happens.
- Public responses never include customer data or reasons for busy times. The public API routes are under `/public/businesses/:slug` and, for whoever has the link of an appointment, `/public/appointments/:token`. Like the rest of the API, except for Stripe's webhooks, they are not reachable from the internet: browsers only talk to the web app.
- Owners and admins can export everything about one customer as a JSON file. It says whether the customer, the business or the system did something, but not which person of the team.
- They can also erase a customer. The name becomes "Erased customer", and the email, phone and notes are deleted, which a check in the database keeps that way. The appointments stay with their price, for the calendar and the records of the business. Their manage links stop working and emails that wait are not sent.
- Erasing is refused while an appointment is held or not over, and for up to 5 minutes while the email about a cancellation waits. It locks the business row, which every booking shares, so nobody can book for someone who is being erased.
- Erasing does not reach emails that were already sent, exported files, the log of Resend or older backups.
- The audit log says which fields of a customer changed, who exported and who erased, but never what was in the fields.
- Realtime sends only a "calendar changed" signal on a private channel per tenant. The browser then reloads through the API, which applies role checks. Triggers on `appointments` and `time_off` add the signal in the same transaction as the change. If that fails, the change is still saved.
- To listen, a browser gets a pass from the API: a token for one business, valid for 10 minutes. It is signed with `REALTIME_JWT_SECRET`, which is not the secret of Supabase Auth, so a login does not work at Realtime and a pass works nowhere else. Someone who leaves a team can notice for up to 10 minutes more that something changed, but not what.
- Every API route needs a login unless it is marked public, and routes for one business only answer its members. The API documentation is switched off in production.
- Links in sign-in emails open a page with a button, so mail scanners cannot use them up, and they work on any device. A new password needs such a link, signs out all other devices and is confirmed by email.
- Signing in and resetting a password never tell whether an address has an account. Signing up does, on purpose: Supabase sends no email then, and people would wait for one. It does not say how the person signed up.
- Images are made smaller and drawn again in the browser, which removes hidden data such as the place of a photo. The API accepts only PNG and JPEG, checks the content and stores each under a new random name. SVG is never stored, because it can contain scripts.
- Whoever has the link of an appointment can see, move and cancel it. It never shows the name, email or phone of the customer: people can book with the email of someone else, and would see what is saved about that person. Opening the link changes nothing, so mail scanners cannot cancel anything. The token is not written to our logs.
- Whoever has `BOOKING_LINK_SECRET` can open every manage link and make the link of every open invitation, which still needs a login with the invited address. If it leaks, replace it and also rewrite `manage_token_hash` of all appointments: links are found by their hash, so the old ones work until then. Links in emails that were already sent stop working.
- An invitation works once, for 7 days, and only for the email address it was sent to.
- One person and one business can each send 20 invitations a day. Anyone can sign up and choose a business name, so without a limit they could send spam in our name.
- The database and the Dokploy panel are not open to the public internet. Of Supabase, only `/auth/v1/authorize` and `/auth/v1/callback` are public, for signing in with Google, and `/realtime/v1/websocket`, for live updates.
- Only owners see and connect the Stripe account of a business. A link to Stripe's form gives access to what they entered there, so it is neither logged nor stored. One person can get 20 a day.
- The API and the worker refuse to start with a Stripe key that is not for test mode.
- Of our API, only the two addresses for Stripe's webhooks are public. They have no rate limit: an event without Stripe's signature, or signed more than five minutes ago, is refused before anything is stored. `stripe_events` has only IDs, never names, emails or amounts.
- A Content Security Policy with a nonce per request: only our own scripts run. So every page is rendered per request.
- The payment page is the only exception: it may load Stripe's script and frames. A browser keeps the policy of the page it loaded first, so this page is always opened and left with a full load (`loadPage`).
- Stripe's script knows the address of the payment page, so it has the random ID of the payment and never the manage link. Whoever has that address sees what was booked and can pay or give the time back, but never who the customer is. The manage link waits in the `sessionStorage` of the tab.
- With the client secret of a PaymentIntent, a browser can pay. The API gets it from Stripe when the page opens, and it is neither stored nor logged.

## 14. Deployment

- One VPS with 8 GB RAM running Dokploy, shared with another app: Supabase, Redis, `web`, `api` and `worker`. Every container has a memory limit, and at least 2 GB stay free. Images are built on GitHub, not on the server.
- Supabase runs without Storage. Studio only runs locally. No other service waits for Realtime: without it, calendars only load again when someone returns to them.
- One Compose app (`infra/dokploy/`). Supabase's gateway, Studio, Edge Runtime and imgproxy are left out; a small Caddy puts Supabase Auth under `/auth/v1` and Realtime under `/realtime/v1`, and lets Stripe's webhooks through to the API.
- GitHub Actions runs checks, builds images, pushes them to GHCR and triggers Dokploy.
- Migrations run as a separate one-off container before the new versions start. If one fails, the site is down until it is fixed or `IMAGE_TAG` goes back; this is accepted for v1. They must work with the previous app version, so a rollback is safe.
- No backups in v1: if the server is lost, so is the database. Files are safe, because they are in R2.
- Health checks for the services that others wait for. No uptime alert in v1.
- The apps write one JSON object per line, without customer data. The web app gives each request an ID, which the API logs too, so one request can be followed through both.
- Known limit: a single server is a single point of failure. This is accepted for v1.

## 15. Critical tests

1. 100 simultaneous requests for one slot create exactly one booking.
2. Tenant A cannot read or write tenant B's data, including through foreign keys.
3. Availability is correct on both daylight saving changes, across midnight and in several time zones.
4. Late payment: confirmed if the slot is free, refunded if it is not.
5. Duplicate and out-of-order Stripe events change nothing twice.
6. A rescheduled appointment sends one reminder, at the new time.
7. The assistant cannot book, change or cancel without the confirm endpoint.
