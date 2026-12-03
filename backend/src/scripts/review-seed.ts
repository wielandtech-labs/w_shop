import { ExecArgs } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import seedDemoData from "./seed";
import { reviewAppCheck } from "../lib/review-app";

// Seeds a fresh review-app database so the paired storefront works
// (w_homelab#1945). The container CMD runs this only when
// REVIEW_SEED_PUBLISHABLE_KEY is set, which only the review-app registry in
// w_homelab does; prod and dev never set it. The script then also checks the
// database host and admin URL are a review app's (src/lib/review-app.ts) and
// otherwise logs why and returns, so the server still starts unseeded. Even
// when it runs, it only seeds a database with no regions, so it can't touch a
// real store.
export default async function reviewSeed({ container, args }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER);
  const check = reviewAppCheck(process.env);
  if (!check.ok) {
    logger.warn(`Review seed: not a review app, not seeding: ${check.reason}`);
    return;
  }
  logger.info(`Review seed: review app for PR ${check.pr}.`);
  const token = process.env.REVIEW_SEED_PUBLISHABLE_KEY;
  if (!token?.startsWith("pk_")) {
    throw new Error("REVIEW_SEED_PUBLISHABLE_KEY must be set to a pk_ value");
  }

  const regions = await container
    .resolve(Modules.REGION)
    .listRegions({}, { take: 1 });
  // Regions are also the "already seeded" marker. A seed that dies halfway
  // is not retried (that would touch a non-empty DB); recreate the review
  // app's database instead.
  if (regions.length) {
    logger.info("Review seed: database already has regions, not seeding.");
    return;
  }

  await seedDemoData({ container, args });

  // Publishable keys are stored in plain text and looked up by token, so the
  // generated key can be swapped for the known value the storefront's
  // review env carries. The module API has no way to set a token.
  // A fresh DB gets exactly one publishable key from the seed.
  const keys = await container
    .resolve(Modules.API_KEY)
    .listApiKeys({ type: "publishable" });
  if (keys.length !== 1) {
    throw new Error(`Review seed: expected 1 publishable key, found ${keys.length}`);
  }
  const [apiKey] = keys;
  const knex = container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  await knex("api_key")
    .where({ id: apiKey.id })
    .update({
      token,
      redacted: `${token.slice(0, 6)}***${token.slice(-3)}`,
    });
  logger.info(`Review seed: publishable key ${apiKey.id} set to the review key.`);
}
