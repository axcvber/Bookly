# All images of our apps: docker build --target web|api|worker|migrate|auth-proxy .
FROM node:24.24.0-trixie-slim AS node
ENV NEXT_TELEMETRY_DISABLED=1 PRISMA_HIDE_UPDATE_MESSAGE=1

FROM node AS source
# Prisma looks for OpenSSL to choose the right files.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl \
  && rm -rf /var/lib/apt/lists/*
RUN corepack enable
WORKDIR /repo
# The packages are downloaded again only when the lockfile changes.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN corepack install && pnpm fetch
COPY . .
RUN pnpm install --frozen-lockfile --offline

FROM source AS build-web
RUN pnpm exec turbo run build --filter=@bookly/web^...
RUN STANDALONE=1 pnpm --filter @bookly/web build

FROM source AS build-server
RUN pnpm exec turbo run build --filter=@bookly/api --filter=@bookly/worker
RUN pnpm --filter @bookly/api --prod deploy /out/api \
  && pnpm --filter @bookly/worker --prod deploy /out/worker \
  && pnpm --filter @bookly/db deploy /out/db

FROM node AS app
ENV NODE_ENV=production
WORKDIR /app
USER node

FROM app AS api
COPY --from=build-server /out/api .
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3001/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "dist/main.js"]

FROM app AS worker
COPY --from=build-server /out/worker .
CMD ["node", "dist/main.js"]

FROM app AS web
COPY --from=build-web /repo/apps/web/.next/standalone .
COPY --from=build-web /repo/apps/web/.next/static apps/web/.next/static
COPY --from=build-web /repo/apps/web/public apps/web/public
# Docker sets HOSTNAME to the container's name, and Next.js would only listen there.
ENV HOSTNAME=0.0.0.0 PORT=3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "apps/web/server.js"]

# Runs before a new version starts, and never stays running.
FROM app AS migrate
USER root
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl postgresql-client \
  && rm -rf /var/lib/apt/lists/*
USER node
COPY infra/dokploy/auth-role.sql infra/dokploy/realtime-access.sh infra/database/roles.sql \
  infra/database/realtime.sql sql/
COPY --from=build-server /repo/scripts/migrate.ts scripts/migrate.ts
COPY --from=build-server /out/db packages/db
CMD ["sh", "-c", "psql -qX -h bookly-db -U supabase_admin -d postgres -f sql/auth-role.sql -f sql/roles.sql && node scripts/migrate.ts"]

FROM caddy:2.11.9-alpine AS auth-proxy
COPY infra/dokploy/Caddyfile /etc/caddy/Caddyfile
COPY infra/local/email-templates /srv
