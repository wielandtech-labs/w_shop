import { ExecArgs } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import seedDemoData from "./seed";

// Seeds a fresh review-app database so the paired storefront works
// (w_homelab#1945). The container CMD runs this only when
// REVIEW_SEED_PUBLISHABLE_KEY is set, which only the review-app registry in
// w_homelab does; prod and dev never set it. Even when it runs, it only seeds
// a database with no regions, so it can't touch a real store.
export default async function reviewSeed({ container, args }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER);
  const token = process.env.REVIEW_SEED_PUBLISHABLE_KEY;
  if (!token?.startsWith("pk_")) {
    throw new Error("REVIEW_SEED_PUBLISHABLE_KEY must be set to a pk_ value");
  }

  const regions = await container
    .resolve(Modules.REGION)
    .listRegions({}, { take: 1 });
  if (regions.length) {
    logger.info("Review seed: database already has regions, not seeding.");
    return;
  }

  await seedDemoData({ container, args });

  // Publishable keys are stored in plain text and looked up by token, so the
  // generated key can be swapped for the known value the storefront's
  // review env carries. The module API has no way to set a token.
  const [apiKey] = await container
    .resolve(Modules.API_KEY)
    .listApiKeys({ type: "publishable" });
  const knex = container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  await knex("api_key")
    .where({ id: apiKey.id })
    .update({
      token,
      redacted: `${token.slice(0, 6)}***${token.slice(-3)}`,
    });
  logger.info(`Review seed: publishable key ${apiKey.id} set to the review key.`);
}
