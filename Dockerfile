# ─── Stage 1: Dependencies ────────────────────────────────────────────────────
# Base image pinned by digest (M11); Dependabot (docker ecosystem) proposes digest bumps.
FROM node:22-alpine@sha256:4e5e4d771c83a7427bf92fa7706b43a3bb0e0374ff2583319a4af2e46e05e694 AS deps
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app

COPY package.json package-lock.json ./
COPY prisma ./prisma/

RUN npm ci

# ─── Stage 2: Builder ─────────────────────────────────────────────────────────
FROM node:22-alpine@sha256:4e5e4d771c83a7427bf92fa7706b43a3bb0e0374ff2583319a4af2e46e05e694 AS builder
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Generate Prisma client
RUN npx prisma generate

# Build the Next.js app
ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production
ENV NODE_OPTIONS="--max-old-space-size=4096"

RUN npm run build

# ─── Stage 2b: Migrator (docker compose --profile ops run --rm migrate) ────────
# Runs `prisma migrate deploy` with the Prisma CLI pinned by package-lock.json. The runner
# image below has no CLI, so `npx prisma` there would download an unpinned one at deploy
# time. Not the final stage: a plain `docker build` still produces the runner.
FROM node:22-alpine@sha256:4e5e4d771c83a7427bf92fa7706b43a3bb0e0374ff2583319a4af2e46e05e694 AS migrator
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json prisma.config.ts ./
COPY prisma ./prisma
# Data-layer ops tools run from here too (internal network, lockfile-pinned tsx):
# encryption backfill and key rotation / crypto-shredding (docs/KEY_MANAGEMENT_RUNBOOK.md).
COPY tsconfig.json ./
COPY src/lib ./src/lib
COPY scripts/encrypt-backfill-v2.ts scripts/key-ops.ts scripts/enforce-encryption-constraints.sql ./scripts/
COPY scripts/lib ./scripts/lib
USER node
CMD ["node_modules/.bin/prisma", "migrate", "deploy"]

# ─── Stage 3: Runner ──────────────────────────────────────────────────────────
FROM node:22-alpine@sha256:4e5e4d771c83a7427bf92fa7706b43a3bb0e0374ff2583319a4af2e46e05e694 AS runner
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# Create non-root user for security
RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

# Copy necessary files
COPY --from=builder /app/public ./public
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/package.json ./package.json

# Copy standalone build
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

# Copy custom generated prisma client containing the query engines
COPY --from=builder /app/src/generated/prisma ./src/generated/prisma

USER nextjs

EXPOSE 3000

ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

CMD ["node", "server.js"]
