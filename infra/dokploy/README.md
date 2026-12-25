# Production on Dokploy

One Compose app with everything Bookly needs. After CI passes on `main`, `.github/workflows/release.yml` builds the images and asks Dokploy to deploy them.

## First setup

1. **Images.** Push to `main` and wait for the Release workflow. Then make the five `bookly-*` packages public on GitHub (package → Package settings → Change visibility), or let Dokploy sign in to `ghcr.io`.
2. **DNS.** Add an `A` record `bookly` in Cloudflare with the server's address, set to _DNS only_. If you use Cloudflare's proxy instead, switch off _Email Address Obfuscation_ for this address: it rewrites the emails on our pages.
3. **Google.** Add the redirect URI `https://bookly.axlisovsky.dev/auth/v1/callback` to the client, and publish the consent screen. Otherwise only test users can sign in.
4. **Resend.** Create a key that may only send, for `bookly.axlisovsky.dev`. Leave click tracking off: it rewrites our links.
5. **Dokploy.** Create a Compose app from this repository, branch `main`, compose path `infra/dokploy/docker-compose.yml`.
6. **Environment.** Run `pnpm env:production` and copy the file with `pbcopy < infra/dokploy/.env`. Paste it into the Environment tab and fill in the Resend and Google values there. Keep the file in a password manager, then delete it.
7. **Domains.** Add three, all with the host `bookly.axlisovsky.dev`, HTTPS and Let's Encrypt:

   | Service             | Path                 | Port |
   | ------------------- | -------------------- | ---- |
   | `bookly-web`        | `/`                  | 3000 |
   | `bookly-auth-proxy` | `/auth/v1/authorize` | 8001 |
   | `bookly-auth-proxy` | `/auth/v1/callback`  | 8001 |

   Never use port 8000 here: it opens all of Supabase Auth. Port 8001 only knows these two addresses, for signing in with Google.

8. **Deploy** once by hand.
9. **Automatic deployments.** Add these secrets to the repository on GitHub: `DOKPLOY_DEPLOY_URL` (the webhook address of this app), `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET` (the service token that passes Cloudflare Access).

## Going back to an older version

Add `IMAGE_TAG=sha-<first 7 characters of the commit>` to the Environment tab and deploy. Migrations always work with the previous version, so the database stays as it is. Remove the line afterwards: while it is there, new pushes do not change the apps.

## Looking into the database

The database only listens on the server itself. Open a tunnel and connect with any database tool to `localhost:5433`, as `postgres` with `POSTGRES_PASSWORD`:

```sh
ssh -L 5433:localhost:5433 <user>@<server>
```

## Old images

Dokploy's own Docker cleanup, in the settings of the web server, deletes images that nothing uses. Older versions stay on GHCR.
