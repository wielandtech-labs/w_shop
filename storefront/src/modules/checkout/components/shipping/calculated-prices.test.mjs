// Run with `yarn test:unit` (node --test). Needs Node 22.18+ or 23.6+, which
// strip the .ts types themselves; the storefront image builds on node:24.
import assert from "node:assert/strict"
import { test } from "node:test"
import { calculatedPriceKey, toCalculatedPrices } from "./calculated-prices.ts"

const cart = {
  id: "cart_1",
  region_id: "reg_1",
  currency_code: "eur",
  item_total: 2000,
  items: [{ id: "item_1", variant_id: "var_1", quantity: 2 }],
  shipping_address: {
    country_code: "de",
    postal_code: "10115",
    city: "Berlin",
  },
  total: 2500,
  shipping_methods: [{ id: "sm_1", shipping_option_id: "so_flat" }],
}

test("THROWAWAY: deliberately failing test (revert me)", () => { assert.equal(1, 2) })

test("key ignores what selecting a shipping method changes", () => {
  const refreshed = {
    ...cart,
    total: 3100,
    shipping_methods: [{ id: "sm_2", shipping_option_id: "so_calc" }],
    items: cart.items.map((i) => ({ ...i })),
    shipping_address: { ...cart.shipping_address },
  }
  assert.equal(
    calculatedPriceKey(refreshed, ["so_calc"]),
    calculatedPriceKey(cart, ["so_calc"])
  )
})

test("key ignores the order of items and promotions", () => {
  const two = {
    ...cart,
    items: [...cart.items, { id: "item_0", variant_id: "var_2", quantity: 1 }],
    promotions: [
      { id: "promo_1", code: "A" },
      { id: "promo_2", code: "B" },
    ],
  }
  const reordered = {
    ...two,
    items: [...two.items].reverse(),
    promotions: [...two.promotions].reverse(),
  }
  assert.equal(
    calculatedPriceKey(reordered, ["so_calc"]),
    calculatedPriceKey(two, ["so_calc"])
  )
})

test("key changes with the price inputs", () => {
  const base = calculatedPriceKey(cart, ["so_calc"])
  const changed = [
    {
      ...cart,
      shipping_address: { ...cart.shipping_address, postal_code: "80331" },
    },
    { ...cart, shipping_address: null },
    { ...cart, items: [{ ...cart.items[0], quantity: 3 }] },
    { ...cart, item_total: 1800 },
    { ...cart, region_id: "reg_2" },
    { ...cart, id: "cart_2" },
    { ...cart, promotions: [{ id: "promo_1", code: "FREESHIP" }] },
  ]
  for (const c of changed) {
    assert.notEqual(calculatedPriceKey(c, ["so_calc"]), base)
  }
  assert.notEqual(calculatedPriceKey(cart, ["so_calc", "so_other"]), base)
})

test("prices keep a 0 amount and key every option by its own id", () => {
  const prices = toCalculatedPrices(
    ["so_free", "so_paid", "so_failed", "so_rejected", "so_no_amount"],
    [
      { status: "fulfilled", value: { id: "so_free", amount: 0 } },
      { status: "fulfilled", value: { id: "so_paid", amount: 495 } },
      // calculatePriceForShippingOption returns null when the call fails
      { status: "fulfilled", value: null },
      { status: "rejected", reason: new Error("boom") },
      { status: "fulfilled", value: { id: "so_no_amount" } },
    ]
  )
  assert.deepEqual(prices, {
    so_free: 0,
    so_paid: 495,
    so_failed: null,
    so_rejected: null,
    so_no_amount: null,
  })
  assert.equal("" in prices, false)
})
