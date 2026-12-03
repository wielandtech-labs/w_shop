import { reviewAppCheck } from "../review-app";

// What w_homelab's review-app registry (.github/review-apps/shop-api.yaml)
// renders for PR 23.
const review = {
  REVIEW_SEED_PUBLISHABLE_KEY: "pk_review_shop",
  DATABASE_URL:
    "postgres://app:review-db-shop-api-23@postgres.shop-api-pr-23.svc.cluster.local:5432/app?sslmode=disable",
  DATABASE_HOST: "postgres.shop-api-pr-23.svc.cluster.local",
  ADMIN_CORS: "https://pr-23-shop-api.review.wielandtech.com",
};

// clusters/prod/apps/shop-api: no DATABASE_URL, the shared CNPG cluster.
const prod = {
  DATABASE_HOST: "postgres-cluster-rw.database.svc.cluster.local",
  DATABASE_NAME: "shop_api",
  ADMIN_CORS: "https://shop-api.wielandtech.com",
};

const dev = {
  DATABASE_HOST: "postgres-cluster-rw.database.svc.cluster.local",
  DATABASE_NAME: "shop_api_dev",
  ADMIN_CORS: "https://shop-api.dev.wielandtech.com",
};

describe("reviewAppCheck", () => {
  it("accepts a review app", () => {
    expect(reviewAppCheck(review)).toEqual({ ok: true, pr: 24 });
  });

  it("accepts a review app that only has the DATABASE_* parts", () => {
    const { DATABASE_URL, ...env } = review;
    expect(reviewAppCheck(env)).toEqual({ ok: true, pr: 23 });
  });

  it.each([
    ["prod", prod],
    ["dev", dev],
  ])("refuses %s even with the seed key set", (_, env) => {
    const result = reviewAppCheck({
      ...env,
      REVIEW_SEED_PUBLISHABLE_KEY: "pk_review_shop",
    });
    expect(result.ok).toBe(false);
  });

  it("refuses without the seed key", () => {
    const { REVIEW_SEED_PUBLISHABLE_KEY, ...env } = review;
    expect(reviewAppCheck(env).ok).toBe(false);
  });

  it("refuses a review admin host on the prod database", () => {
    const result = reviewAppCheck({
      ...prod,
      REVIEW_SEED_PUBLISHABLE_KEY: "pk_review_shop",
      ADMIN_CORS: review.ADMIN_CORS,
    });
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.reason).toMatch(/database host/);
  });

  it("uses DATABASE_URL over DATABASE_HOST, as medusa-config does", () => {
    const result = reviewAppCheck({
      ...review,
      DATABASE_URL:
        "postgres://shop_api:x@postgres-cluster-rw.database.svc.cluster.local:5432/shop_api",
    });
    expect(result.ok).toBe(false);
  });

  it("refuses a review database without a review admin host", () => {
    const result = reviewAppCheck({ ...review, ADMIN_CORS: prod.ADMIN_CORS });
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.reason).toMatch(/ADMIN_CORS/);
  });

  it("refuses when the database and admin host name different PRs", () => {
    const result = reviewAppCheck({
      ...review,
      ADMIN_CORS: "https://pr-24-shop-api.review.wielandtech.com",
    });
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.reason).toMatch(/23.*24|24.*23/);
  });

  it("refuses when the database and admin host name different apps", () => {
    const result = reviewAppCheck({
      ...review,
      DATABASE_URL: review.DATABASE_URL.replace("shop-api-pr", "shop-pr"),
    });
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.reason).toMatch(/shop PR 23.*shop-api PR 23/);
  });

  it.each([
    "https://pr-23-shop-api.review.wielandtech.com.evil.example",
    "https://pr-23-shop-api.review.wielandtech.com,https://shop-api.wielandtech.com",
    "http://pr-23-shop-api.review.wielandtech.com",
  ])("refuses ADMIN_CORS %s", (adminCors) => {
    expect(reviewAppCheck({ ...review, ADMIN_CORS: adminCors }).ok).toBe(false);
  });

  it("refuses an unparseable DATABASE_URL", () => {
    const result = reviewAppCheck({ ...review, DATABASE_URL: "not a url" });
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.reason).toMatch(/does not parse/);
  });
});
