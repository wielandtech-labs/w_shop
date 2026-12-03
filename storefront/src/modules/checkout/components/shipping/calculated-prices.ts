// Pure helpers for the calculated shipping prices in ./index.tsx. Kept free of
// path aliases and non-erasable TypeScript so `node --test` can run
// ./calculated-prices.test.mjs on this file directly (yarn test:unit).
import type { HttpTypes } from "@medusajs/types"

// A calculated option's price: a number, or null when the calculation failed.
export type CalculatedPrices = Record<string, number | null>

// The cart state a calculated price depends on, as a string. It deliberately
// leaves out the selected shipping method and the cart totals that include
// shipping, so selecting a method (which refreshes the cart) doesn't change
// it and doesn't trigger a recalculation.
export function calculatedPriceKey(
  cart: Pick<
    HttpTypes.StoreCart,
    "id" | "region_id" | "currency_code" | "item_total" | "items" | "promotions"
  > & {
    shipping_address?: Partial<HttpTypes.StoreCartAddress> | null
  },
  optionIds: string[]
): string {
  const a = cart.shipping_address
  return JSON.stringify([
    cart.id,
    cart.region_id,
    cart.currency_code,
    cart.item_total,
    // Sorted, so a refresh that lists the same items or promotions in
    // another order keeps the key.
    (cart.items ?? [])
      .map((i) => [i.id, i.variant_id, i.quantity])
      .sort((x, y) => String(x[0]).localeCompare(String(y[0]))),
    (cart.promotions ?? []).map((p) => p.code ?? p.id).sort(),
    a
      ? [
          a.country_code,
          a.province,
          a.city,
          a.postal_code,
          a.address_1,
          a.address_2,
          a.company,
        ]
      : null,
    optionIds,
  ])
}

// Maps each option id to its calculated amount, or to null when the call was
// rejected, resolved to nothing (calculatePriceForShippingOption returns null
// on failure) or resolved without a numeric amount. Keyed by the requested id,
// never by the response, so a failure can't land under "" or another key.
export function toCalculatedPrices(
  optionIds: string[],
  results: PromiseSettledResult<{ amount?: number | null } | null>[]
): CalculatedPrices {
  const prices: CalculatedPrices = {}
  optionIds.forEach((id, i) => {
    const r = results[i]
    const amount = r?.status === "fulfilled" ? r.value?.amount : undefined
    prices[id] = typeof amount === "number" ? amount : null
  })
  return prices
}
