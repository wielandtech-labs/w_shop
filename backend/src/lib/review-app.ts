// Decides whether this process is a w_homelab review app, for the review seed
// (src/scripts/review-seed.ts). REVIEW_SEED_PUBLISHABLE_KEY alone is not
// enough: a variable set by hand or by a chart default would seed a fresh or
// restored-empty dev or prod database (w_shop#23). So two more signals that
// the review-app registry (w_homelab .github/review-apps/shop-api.yaml) renders
// and dev/prod lack must agree on the PR number:
//   - the database host Medusa connects to is the review namespace's own
//     Postgres, postgres.<app>-pr-<n>.svc.cluster.local;
//   - ADMIN_CORS is exactly https://pr-<n>-<app>.review.wielandtech.com,
//     with the same <app> and <n>.

type Env = Record<string, string | undefined>;

export type ReviewAppCheck =
  | { ok: true; pr: number }
  | { ok: false; reason: string };

const DB_HOST = /^postgres\.([a-z0-9-]+)-pr-(\d+)\.svc\.cluster\.local$/;
const ADMIN_HOST = /^https:\/\/pr-(\d+)-([a-z0-9-]+)\.review\.wielandtech\.com$/;

// Same precedence as medusa-config.ts: DATABASE_URL, else DATABASE_HOST.
function databaseHost(env: Env): string {
  if (!env.DATABASE_URL) return env.DATABASE_HOST ?? "(unset)";
  try {
    return new URL(env.DATABASE_URL).hostname;
  } catch {
    return "(DATABASE_URL does not parse)";
  }
}

export function reviewAppCheck(env: Env): ReviewAppCheck {
  if (!env.REVIEW_SEED_PUBLISHABLE_KEY) {
    return { ok: false, reason: "REVIEW_SEED_PUBLISHABLE_KEY is not set" };
  }
  const host = databaseHost(env);
  const db = host.match(DB_HOST);
  if (!db) {
    return {
      ok: false,
      reason: `database host ${host} is not a review app's postgres.<app>-pr-<n>.svc.cluster.local`,
    };
  }
  const admin = env.ADMIN_CORS?.match(ADMIN_HOST);
  if (!admin) {
    return {
      ok: false,
      reason: `ADMIN_CORS ${env.ADMIN_CORS ?? "(unset)"} is not a review app's https://pr-<n>-<app>.review.wielandtech.com`,
    };
  }
  const [, dbApp, dbPr] = db;
  const [, adminPr, adminApp] = admin;
  if (dbApp !== adminApp || dbPr !== adminPr) {
    return {
      ok: false,
      reason: `database host is ${dbApp} PR ${dbPr} but ADMIN_CORS is ${adminApp} PR ${adminPr}`,
    };
  }
  return { ok: true, pr: Number(dbPr) };
}
