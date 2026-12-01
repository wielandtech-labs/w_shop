# syntax=docker/dockerfile:1
# Medusa v2 backend (shop-api). Build output is .medusa/server, which is a
# self-contained app with its own package.json (Medusa deployment convention).

FROM node:24-alpine AS build
WORKDIR /app
COPY package.json yarn.lock .yarnrc.yml ./
COPY .yarn ./.yarn
RUN node .yarn/releases/yarn-4.12.0.cjs install --immutable
COPY . .
RUN node .yarn/releases/yarn-4.12.0.cjs build
# Production deps for the built server (it has its own package.json, no lockfile)
# npm install leaves TypeScript 7 (an optional peer of @medusajs/ui's cva, a
# Go binary with its own CVEs) in the tree as "extraneous"; prune drops it.
# Only `medusa build` uses TypeScript.
WORKDIR /app/.medusa/server
RUN npm install --omit=dev && npm prune --omit=dev \
  && if [ -n "$(ls -A node_modules/@typescript 2>/dev/null)" ]; then \
       echo "TypeScript 7 binary still in the runtime deps" >&2; exit 1; fi

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/.medusa/server ./

# npm is only needed to install dependencies. Its bundled brace-expansion and
# undici carry High CVEs, and the start command calls the
# medusa CLI from node_modules/.bin directly (not npx), so drop it.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
EXPOSE 9000
# db:migrate is idempotent; fine as a pre-start step while we run one replica.
# --execute-safe-*: without a TTY, a pending link-table or search-index change
# otherwise waits forever at an interactive prompt (2.15 -> 2.23 has one).
# Changes that need a decision (column changes, drops) are skipped silently;
# see AGENTS.md for checking them after a Medusa upgrade.
# Only review apps set REVIEW_SEED_PUBLISHABLE_KEY: their fresh database gets
# the demo seed and a known publishable key (src/scripts/review-seed.ts).
CMD ["sh", "-c", "./node_modules/.bin/medusa db:migrate --execute-safe-links --execute-safe-search && if [ -n \"$REVIEW_SEED_PUBLISHABLE_KEY\" ]; then ./node_modules/.bin/medusa exec ./src/scripts/review-seed.js; fi && ./node_modules/.bin/medusa start --host 0.0.0.0 --port 9000"]
