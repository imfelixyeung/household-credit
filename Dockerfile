# syntax=docker/dockerfile:1

FROM oven/bun:1.5.0 AS deps
WORKDIR /app

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

FROM oven/bun:1.5.0 AS builder
WORKDIR /app
ENV NODE_ENV=production

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Build-time dummy env for modules that validate env at import time (e.g. drizzle config).
# Real runtime values are provided by container environment / compose.
RUN TURSO_DATABASE_URL=http://localhost:8080 \
    TURSO_AUTH_TOKEN=dummy \
    CLERK_SECRET_KEY=dummy \
    CLERK_PUBLISHABLE_KEY=dummy \
    bun build ./src/web/index.html --outdir ./dist --target browser --minify

FROM oven/bun:1.5.0-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

# Runtime deps only
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

# App source (server uses Bun + TS at runtime) and built SPA assets
COPY --from=builder /app/src ./src
COPY --from=builder /app/.migrations ./.migrations
COPY --from=builder /app/drizzle.config.ts ./drizzle.config.ts
COPY --from=builder /app/tsconfig.json ./tsconfig.json
COPY --from=builder /app/dist ./dist

EXPOSE 3000

CMD ["sh", "-lc", "bun run db:migrate && bun run start"]
