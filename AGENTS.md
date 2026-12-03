# AGENTS.md — w_shop conventions

Ecommerce store (shirts, stickers, 3D prints): Medusa v2 backend + Next.js
storefront, deployed to the K3s homelab via GitOps. Deployment manifests do
NOT live here — they live in `wielandtech-labs/w_homelab` under
`clusters/{dev,prod}/apps/{shop-api,shop-web}/`.

## Layout

- `backend/` — Medusa v2 (image `ghcr.io/wielandtech-labs/shop-api`, port 9000).
  Health endpoint: `/health`. Config via env: `DATABASE_URL`, `REDIS_URL`,
  `STORE_CORS`, `ADMIN_CORS`, `AUTH_CORS`, `JWT_SECRET`, `COOKIE_SECRET`.
  The container runs `medusa db:migrate --execute-safe-links
  --execute-safe-search` before `medusa start` (single replica assumption —
  revisit if scaling out). Without those flags, a pending link-table change
  waits forever at an interactive prompt. Link changes that need a decision
  (column type changes, table drops) are skipped **without a log line**, so
  after every Medusa upgrade run `./node_modules/.bin/medusa db:migrate`
  interactively in the pod (`kubectl exec -it`; the runtime image has no
  npm/npx) and pick the changes; don't use
  `--execute-all-links`, which also drops removed links' tables unasked.
- `storefront/` — Next.js 15 storefront (image
  `ghcr.io/wielandtech-labs/shop-web`, port 8000). Server-side env:
  `MEDUSA_BACKEND_URL`, `NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY`,
  `NEXT_PUBLIC_BASE_URL`, `NEXT_PUBLIC_DEFAULT_REGION`.
  `package.json` `resolutions` forces `next/postcss` to `^8.5.34`: Next 15.5
  pins postcss 8.4.31 (High CVEs). Drop the resolution once a Next bump pins
  a fixed postcss itself (`yarn why postcss` shows only one version).

## Image tags drive deployments

`.github/workflows/docker.yaml` tags both images with one shared tag per
event (a matrix build off a single tag-compute job), but builds only the
image whose directory changed (`.github/scripts/image-mode.sh`; a change to
the workflow or that script builds both):

| Event | Tag | Effect |
|---|---|---|
| Push to `main` | `YYYYMMDD-HHMMSS-<shortsha>` | Flux deploys to **prod** |
| Push to any other branch | `dev-YYYYMMDD-HHMMSS-<shortsha>` | Flux deploys to **dev** |
| Same-repo pull request | `pr-<number>-<shortsha>` | Review apps `pr-N-shop-api` / `pr-N-shop-web` |

Never change these tag formats — Flux ImagePolicies and the review-app
automation in w_homelab parse them. **A push to `main` is a production
deploy.** Merge only after validating on a review app or dev.

An unchanged image gets no new tag on a push, so Flux keeps the one it runs.
On a pull request it is retagged from `main` to `pr-<n>-<sha>` (no build) when
its sources equal those `main` was built from, else built, so both review
apps still deploy. A prod or dev tag can therefore exist for only one of the
two images: pin and roll back each app's tag on its own. `main` is a floating tag every main build also
pushes, labelled with the commit it was built from. Pull requests and main
pushes compare their tree with that commit's for the image's paths, so a
cancelled or failed main run, or a stacked PR, builds instead of reusing a
stale image. Other branch pushes compare with their merge base with main, so
dev can run shop-api and shop-web from different branches.
No Flux ImagePolicy matches `main`; don't deploy it.
A main run whose commit is no longer main's head fails before it publishes
anything (`.github/scripts/main-head-guard.sh`): the prod stamp is the run
time, so re-running an old run would deploy old code as the newest tag. Roll
back by pinning a tag in w_homelab, never by re-running a run (runs of commits
older than the guard would still publish).

## Known sharp edges

- **The storefront image build is the lint and type gate.** `next build`
  fails on ESLint errors and TypeScript errors (`next.config.js` no longer
  ignores them). Check before pushing, in `storefront/`: `yarn lint` and
  `yarn typecheck`. ESLint 9 with flat config (`eslint.config.mjs`), which
  loads `eslint-config-next` 15 through `FlatCompat`; a `.eslintrc*` file is
  ignored. Drop the compat layer when moving to `eslint-config-next` 16,
  which exports flat configs.
- **NEXT_PUBLIC_* inlining**: Next.js inlines `NEXT_PUBLIC_*` values into
  ALL bundles (including middleware) at build time — runtime env CANNOT
  override them. The image is built with a placeholder key, so server-side
  code (`src/lib/config.ts`, `src/middleware.ts`) reads the un-prefixed
  `MEDUSA_PUBLISHABLE_KEY` at runtime (HelmRelease env), falling back to the
  `NEXT_PUBLIC_` var for local dev. Anything referenced in CLIENT components
  still gets the build-time value — Stripe checkout
  (`NEXT_PUBLIC_STRIPE_KEY`) will need the same treatment in Phase 2.
- The product, category and collection pages are `force-dynamic`, with no
  `generateStaticParams`: CI builds have no backend, and an on-demand ISR
  render of a page that reads cookies fails with `DYNAMIC_SERVER_USAGE` (500).
- **Review apps seed themselves.** When `REVIEW_SEED_PUBLISHABLE_KEY` is set
  (only the w_homelab review-app registry sets it), the shop-api CMD runs
  `src/scripts/review-seed.ts` after migrations: on a database with no
  regions it runs the demo seed and gives the publishable key that known
  value, which the review storefront is configured with. Never set it in
  dev or prod. The script also refuses (logs why, starts unseeded) unless
  the database host is `postgres.<app>-pr-<n>.svc.cluster.local` and
  `ADMIN_CORS` is `https://pr-<n>-<app>.review.wielandtech.com` with the
  same `<n>` (`src/lib/review-app.ts`); keep those in step with w_homelab's
  `.github/review-apps/shop-api.yaml`.
- **Unit tests gate both image builds.** `yarn test:unit` in `backend/` and
  in `storefront/` (plain `node --test` over `src/**/*.test.mjs`, Node
  22.18+ for the `.ts` imports); the `Unit tests (backend|storefront)` matrix
  job in `docker.yaml` runs both on every event, and a failure in either skips
  both builds (and so the review-app deploy).
- Builds run on the shared org runner pool (`homelab-dind`) against the
  in-cluster buildkitd (`driver: remote`); no local Docker daemon, so
  `docker run`/service containers do NOT work in CI.

## Promotion ladder

1. PR → review apps deploy (merge the generated `chore(review)` PR in w_homelab).
2. Branch push → dev tracks the newest `dev-*` tag.
3. Merge to `main` → prod tag → Flux deploys; post-merge verification gates it.

Rollback = revert the environment's HelmRelease image tag in w_homelab via PR.

## Project roadmap

Phased plan lives with the homelab planning docs: POD-first (Printful API for
shirts/stickers, Slant 3D for 3D prints), Stripe Checkout payments, local bulk
runs (Thread West, Muskegon) for proven designs. Custom Medusa v2 fulfillment
modules for Printful/Slant 3D are the Phase 2/3 work.
