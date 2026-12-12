# syntax=docker/dockerfile:1
# Medusa v2 backend (shop-api). Build output is .medusa/server, which is a
# self-contained app with its own package.json (Medusa deployment convention).

FROM node:24-alpine AS build
WORKDIR /app
COPY package.json yarn.lock .yarnrc.yml ./
COPY .yarn ./.yarn
RUN node .yarn/releases/yarn-*.cjs install --immutable
COPY . .
RUN node .yarn/releases/yarn-*.cjs build
# Production deps for the built server, from yarn.lock. `medusa build` copies
# package.json unchanged into .medusa/server, so prune this install to its
# production deps and move it there (npm can't read Yarn Berry's lockfile, so
# `npm install` there floated with the registry). The cmp checks fail the
# build if the copied package.json ever diverges or the prune re-resolves
# anything (`focus` ignores YARN_ENABLE_IMMUTABLE_INSTALLS).
# Yarn adds node-gyp to any package whose scripts mention it (msgpackr-extract,
# which ships prebuilt binaries), but nothing compiles native code at runtime,
# and node-gyp's tar 7 has High CVEs fixed only in tar 8, which node-gyp can't
# use. So drop node-gyp and tar, after checking (in the whole lockfile, dev
# deps included) that nothing else needs tar.
# Medusa 2.23.2 adds a second tar user: @medusajs/medusa -> @medusajs/bundler
# -> @vercel/nft -> @mapbox/node-pre-gyp -> tar. Only `medusa build --bundle`
# imports @medusajs/bundler (commands/build.js), never start, db:migrate or
# exec, so that chain is dropped too. Each link is checked to have no other
# user, and Medusa's own code to import the bundler nowhere but build.js:
# anything else that needs one of them fails the build here.
# TypeScript 7 (an optional peer of @medusajs/ui's cva, a Go binary with its
# own CVEs) must not ship; only `medusa build` uses TypeScript.
RUN cp yarn.lock /tmp/yarn.lock.orig \
  && cmp package.json .medusa/server/package.json \
  && node .yarn/releases/yarn-*.cjs workspaces focus --production \
  && cmp yarn.lock /tmp/yarn.lock.orig \
  && for only in 'tar=node-gyp|@mapbox/node-pre-gyp' \
       '@mapbox/node-pre-gyp=@vercel/nft' '@vercel/nft=@medusajs/bundler' \
       '@medusajs/bundler=@medusajs/medusa'; do \
       users="$(node .yarn/releases/yarn-*.cjs why "${only%%=*}" --json)" || exit 1; \
       if printf '%s' "$users" | grep -Ev "\"value\":\"(${only#*=})@"; then \
         echo "something unexpected needs ${only%%=*}" >&2; exit 1; fi; \
     done \
  && rm -rf node_modules/node-gyp node_modules/.bin/node-gyp node_modules/tar \
       node_modules/@medusajs/bundler node_modules/@vercel/nft \
       node_modules/@mapbox/node-pre-gyp node_modules/.bin/node-pre-gyp \
       node_modules/.bin/nft \
  && if grep -rlF '@medusajs/bundler' node_modules/@medusajs/*/dist \
       | grep -Ev '(\.map|\.d\.ts|/medusa/dist/commands/build\.js)$'; then \
       echo "something besides medusa build imports @medusajs/bundler" >&2; exit 1; fi \
  && mv node_modules .medusa/server/ \
  && if [ -n "$(ls -A .medusa/server/node_modules/@typescript 2>/dev/null)" ] \
       || [ -n "$(find .medusa/server/node_modules -type d -path '*/node_modules/tar')" ]; then \
       echo "TypeScript 7 or tar still in the runtime deps" >&2; exit 1; fi

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/.medusa/server ./

# npm is only needed to install dependencies. Its bundled brace-expansion and
# undici carry High CVEs, and the start command calls the
# medusa CLI from node_modules/.bin directly (not npx), so drop it.
# apk upgrade: pick up Alpine security fixes (busybox, openssl) before the
# node:24-alpine tag is rebuilt with them.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx \
  && apk upgrade --no-cache
EXPOSE 9000
# db:migrate is idempotent; fine as a pre-start step while we run one replica.
# --execute-safe-*: without a TTY, a pending link-table or search-index change
# otherwise waits forever at an interactive prompt (2.15 -> 2.23 has one).
# Changes that need a decision (column changes, drops) are skipped silently;
# see AGENTS.md for checking them after a Medusa upgrade.
# Only review apps set REVIEW_SEED_PUBLISHABLE_KEY: their fresh database gets
# the demo seed and a known publishable key (src/scripts/review-seed.ts).
CMD ["sh", "-c", "./node_modules/.bin/medusa db:migrate --execute-safe-links --execute-safe-search && if [ -n \"$REVIEW_SEED_PUBLISHABLE_KEY\" ]; then ./node_modules/.bin/medusa exec ./src/scripts/review-seed.js; fi && ./node_modules/.bin/medusa start --host 0.0.0.0 --port 9000"]
