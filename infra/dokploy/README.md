# Production on Dokploy

One Compose app with everything Bookly needs. After CI passes on `main`, `.github/workflows/release.yml` builds the images and asks Dokploy to deploy them.

## First setup

1. **Images.** Push to `main` and wait for the Release workflow. Then make the five `bookly-*` packages public on GitHub (package → Package settings → Change visibility), or let Dokploy sign in to `ghcr.io`.
2. **DNS.** Add an `A` record `bookly` in Cloudflare with the server's address, set to _DNS only_. If you use Cloudflare's proxy instead, switch off _Email Address Obfuscation_ for this address: it rewrites the emails on our pages.
3. **Google.** Add the redirect URI `https://bookly.axlisovsky.dev/auth/v1/callback` to the client, and publish the consent screen. Otherwise only test users can sign in.
4. **Resend.** Create a key that may only send, for `bookly.axlisovsky.dev`. Leave click tracking off: it rewrites our links. Sign-in emails come from `EMAIL_FROM`, all others from `NOTIFICATIONS_FROM`, by default `bookings@bookly.axlisovsky.dev`. Both need this domain.
5. **Images.** Set up Cloudflare R2, see below.
6. **Dokploy.** Create a Compose app from this repository, branch `main`, compose path `infra/dokploy/docker-compose.yml`.
7. **Environment.** Run `pnpm env:production` and copy the file with `pbcopy < infra/dokploy/.env`. Paste it into the Environment tab and fill in the Resend, Google, Stripe and R2 values there. Keep the file in a password manager, then delete it.
8. **Domains.** Add five, all with the host `bookly.axlisovsky.dev`, HTTPS and Let's Encrypt:

   | Service             | Path                     | Port |
   | ------------------- | ------------------------ | ---- |
   | `bookly-web`        | `/`                      | 3000 |
   | `bookly-auth-proxy` | `/auth/v1/authorize`     | 8001 |
   | `bookly-auth-proxy` | `/auth/v1/callback`      | 8001 |
   | `bookly-auth-proxy` | `/realtime/v1/websocket` | 8001 |
   | `bookly-auth-proxy` | `/webhooks/stripe`       | 8001 |

   Never use port 8000 here: it opens all of Supabase Auth. Port 8001 only knows the addresses for signing in with Google, for live updates and for Stripe's two webhooks.

9. **Deploy** once by hand.
10. **Automatic deployments.** Add these secrets to the repository on GitHub: `DOKPLOY_DEPLOY_URL` (the webhook address of this app), `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET` (the service token that passes Cloudflare Access).

## Images in Cloudflare R2

1. In the Cloudflare dashboard, open **R2** and create the bucket `bookly`, with the location _Automatic_ and the storage class _Standard_.
2. In the bucket, open **Settings → Custom Domains → Add** and connect `bookly-files.axlisovsky.dev`. Cloudflare adds the DNS record itself. Not `files.bookly.axlisovsky.dev`: the free certificate covers only one level. Leave the public `r2.dev` address off.
3. Back on the R2 overview, open **Manage API tokens** and create a token with the permission **Object Read & Write**, only for the bucket `bookly`. Save the Access Key ID, the Secret Access Key and the S3 endpoint, `https://<account ID>.r2.cloudflarestorage.com`, in a password manager. Cloudflare shows the secret once.
4. Check it from your computer. Create the file `infra/dokploy/.env.r2`, which Git ignores:

   ```sh
   S3_ENDPOINT=https://<account ID>.r2.cloudflarestorage.com
   S3_REGION=auto
   S3_BUCKET=bookly
   S3_ACCESS_KEY_ID=
   S3_SECRET_ACCESS_KEY=
   FILES_URL=https://bookly-files.axlisovsky.dev
   ```

   Then run `pnpm files:check infra/dokploy/.env.r2`. All four lines have to say `ok`. Delete the file afterwards.

5. Add the same values, without `S3_REGION`, to the Environment tab in Dokploy.

## Demos

A demo is a sample business with an account for the owner, an admin and a staff member. Run the commands in a terminal of the server:

```sh
docker exec -it $(docker ps -qf name=bookly-demos) node dist/demos/cli.js issue "Jane Doe"
docker exec -it $(docker ps -qf name=bookly-demos) node dist/demos/cli.js list
docker exec -it $(docker ps -qf name=bookly-demos) node dist/demos/cli.js revoke "Jane Doe"
```

- `issue` prints the address, emails and passwords once. They are not stored, so copy them right away. If they are lost, revoke the demo and issue a new one.
- A demo ends after 7 days, or after `--days 30`, up to 90. It is then deleted within an hour, with its business, images and accounts. `revoke` does the same at once.
- The addresses of the accounts do not exist, so no email reaches them.

## Going back to an older version

Add `IMAGE_TAG=sha-<first 7 characters of the commit>` to the Environment tab and deploy. Migrations always work with the previous version, so the database stays as it is. Remove the line afterwards: while it is there, new pushes do not change the apps.

## Looking into the database

The database only listens on the server itself. Open a tunnel and connect with any database tool to `localhost:5433`, as `postgres` with `POSTGRES_PASSWORD`:

```sh
ssh -L 5433:localhost:5433 <user>@<server>
```

## Old images

Dokploy's own Docker cleanup, in the settings of the web server, deletes images that nothing uses. Older versions stay on GHCR.

## Rate limits

The limits count visitors by the address that Traefik passes on. After the first deployment, open a booking page and look into the log of `bookly-api`. The line _The address of a visitor is missing or private_ means that the limits per visitor do not work: Traefik does not see the real address either, for example because Docker replaces it.

With Cloudflare's proxy instead of _DNS only_, Traefik sees Cloudflare as the visitor, and many people would share one limit. Then `apps/web/src/lib/visitor-address.ts` has to use `CF-Connecting-IP`, and the server must accept requests only from Cloudflare.

## Live updates

Supabase Realtime tells open calendars that something changed. An environment from before step 4.3 needs this before the next deployment, or Docker Compose refuses to start:

1. Add to the Environment tab, and keep the secrets in the password manager:

   ```sh
   REALTIME_URL=wss://bookly.axlisovsky.dev/realtime/v1
   REALTIME_JWT_SECRET=<openssl rand -hex 32>
   REALTIME_SECRET_KEY_BASE=<openssl rand -hex 32>
   REALTIME_DB_ENC_KEY=<openssl rand -hex 8>
   ```

2. Add the domain `/realtime/v1/websocket` of the table above.
3. Check with `free -m` that at least 2.5 GB are available: Realtime may use up to 512 MB.

After the deployment, `bookly-realtime-access` has to end with code 0. Without it nobody may listen. If live updates do not work, everything else still does. To try again, deploy again.

These three secrets can be changed at any time.

## Stripe

Bookly only uses Stripe's test mode, a sandbox. Never use a key with `live` in it. An environment from before step 5.1 needs this before the next deployment, or Docker Compose refuses to start:

1. Sign up at https://dashboard.stripe.com/register. For testing, the account does not have to be activated.
2. In the account picker, choose **Switch to sandbox → Create sandbox** and name it `Bookly`. Everything below happens in it.
3. Open https://dashboard.stripe.com/webhooks and create two event destinations:

   |                | Billing                                                    | Connect                                                 |
   | -------------- | ---------------------------------------------------------- | ------------------------------------------------------- |
   | Events from    | Your account                                               | Connected accounts                                      |
   | Payload format | **Thin**                                                   | **Thin**                                                |
   | Events         | `v1.customer.subscription.created`, `.updated`, `.deleted` | `v1.payment_intent.succeeded`                           |
   | Endpoint URL   | `https://bookly.axlisovsky.dev/webhooks/stripe/billing`    | `https://bookly.axlisovsky.dev/webhooks/stripe/connect` |

4. Each one shows a signing secret under **Reveal secret**. Add both to the Environment tab, and do not mix them up:

   ```sh
   STRIPE_BILLING_WEBHOOK_SECRET=whsec_...
   STRIPE_CONNECT_WEBHOOK_SECRET=whsec_...
   ```

5. Add the domain `/webhooks/stripe` of the table above.

To check it, create a test subscription in the sandbox. Stripe shows the answer to each delivery, which has to be 200, and the log of `bookly-worker` says what became of the event. If all answers are 400, the log of `bookly-api` says why: usually the two secrets are swapped, or the payload format is not _Thin_.

In a sandbox, Stripe repeats a failed delivery only three times within a few hours. After that, use **Resend**.

### Accounts of businesses

An environment from before step 5.2 also needs this:

1. In the sandbox, open https://dashboard.stripe.com/connect and set it up: sellers collect payments directly, onboarding hosted by Stripe, and the Stripe Dashboard to manage accounts. Under Settings → Connect → Onboarding interface, set the name, icon and colour, which Stripe's form requires.
2. Copy the secret key from https://dashboard.stripe.com/apikeys to the Environment tab. Bookly only starts with a key for test mode:

   ```sh
   STRIPE_SECRET_KEY=sk_test_...
   ```

3. Add these events to the destination **Billing**. They are about the accounts of businesses, but Stripe sends them to our own account:
   - `v2.core.account[configuration.merchant].capability_status_updated`
   - `v2.core.account[requirements].updated`
   - `v2.core.account.closed`
   - `v2.core.account.disconnected`

To fill in Stripe's form in a sandbox, use Stripe's test data: https://docs.stripe.com/connect/testing. The code for text messages is `000-000`.

### Payments of customers

An environment from before step 5.3 also needs this before the next deployment:

1. Copy the publishable key from https://dashboard.stripe.com/apikeys to the Environment tab. Everyone may see it:

   ```sh
   STRIPE_PUBLISHABLE_KEY=pk_test_...
   ```

2. In the destination **Connect**, add the event `v1.payment_intent.succeeded`. Without it, customers pay and nothing is ever booked. `v1.account.updated` is not needed any more.

To check it, book a service with a deposit and pay with the card `4242 4242 4242 4242`, any date in the future and any security code. More cards are on https://docs.stripe.com/testing.

## Links to manage a booking

`BOOKING_LINK_SECRET` makes these links and those of invitations. The API, the worker and the demos need it. An environment from before step 3.3 does not have it yet: create a value with `openssl rand -hex 32` and add it to the Environment tab before the next deployment, or Docker Compose refuses to start. Keep it in the password manager.

If it leaks, a new value is not enough, because the old links are found by their stored hash. See section 13 of `docs/ARCHITECTURE.md`.
