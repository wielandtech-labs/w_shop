// Run with `yarn test:unit` (node --test). Needs Node 22.18+ or 23.6+, which
// strip the .ts types themselves; the storefront image builds on node:24.
import assert from "node:assert/strict"
import { test } from "node:test"
import { regionRoute } from "./region-route.ts"

const origin = "https://shop.example.com"

// Follow the middleware's redirects the way a client without a cookie jar
// does (curl, crawlers, blackbox probes): never send a cookie back.
function followWithoutCookies(pathname, search = "") {
  const visited = []
  let url = new URL(pathname + search, origin)
  for (let hop = 0; hop < 5; hop++) {
    visited.push(url.pathname + url.search)
    const action = regionRoute({
      pathname: url.pathname,
      search: url.search,
      origin,
      countryCode: "de",
      hasCacheIdCookie: false,
    })
    if (action.type !== "redirect") return { action, visited }
    url = new URL(action.url)
  }
  assert.fail(`redirect loop: ${visited.join(" -> ")}`)
}

test("cookieless client reaches the page from / (no redirect loop)", () => {
  const { action, visited } = followWithoutCookies("/")
  assert.deepEqual(visited, ["/", "/de"])
  assert.deepEqual(action, { type: "next", setCacheIdCookie: true })
})

test("cookieless client is served a country-code path directly", () => {
  assert.deepEqual(
    regionRoute({
      pathname: "/de/store",
      search: "",
      origin,
      countryCode: "de",
      hasCacheIdCookie: false,
    }),
    { type: "next", setCacheIdCookie: true }
  )
})

test("client with the cache-id cookie is served without a new cookie", () => {
  assert.deepEqual(
    regionRoute({
      pathname: "/de",
      search: "",
      origin,
      countryCode: "de",
      hasCacheIdCookie: true,
    }),
    { type: "next", setCacheIdCookie: false }
  )
})

test("path without a country code redirects and keeps the query string", () => {
  const { visited } = followWithoutCookies("/store", "?page=2")
  assert.deepEqual(visited, ["/store?page=2", "/de/store?page=2"])
})

test("a first segment that only contains the code is not the code", () => {
  assert.deepEqual(
    regionRoute({
      pathname: "/denim",
      search: "",
      origin,
      countryCode: "de",
      hasCacheIdCookie: false,
    }),
    { type: "redirect", url: `${origin}/de/denim` }
  )
})

test("static assets pass through", () => {
  assert.deepEqual(
    regionRoute({
      pathname: "/robots.txt",
      search: "",
      origin,
      countryCode: "de",
      hasCacheIdCookie: false,
    }),
    { type: "next", setCacheIdCookie: false }
  )
})

test("no region at all is an error, not a redirect", () => {
  assert.deepEqual(
    regionRoute({
      pathname: "/",
      search: "",
      origin,
      countryCode: undefined,
      hasCacheIdCookie: false,
    }),
    { type: "no-region" }
  )
})
