// Pure routing decision for src/middleware.ts, kept free of Next imports so
// node --test can run it (region-route.test.mjs).

export type RegionRouteInput = {
  pathname: string
  search: string
  origin: string
  countryCode: string | undefined
  hasCacheIdCookie: boolean
}

export type RegionRouteAction =
  | { type: "next"; setCacheIdCookie: boolean }
  | { type: "redirect"; url: string }
  | { type: "no-region" }

export function regionRoute({
  pathname,
  search,
  origin,
  countryCode,
  hasCacheIdCookie,
}: RegionRouteInput): RegionRouteAction {
  const urlHasCountryCode =
    !!countryCode && pathname.split("/")[1] === countryCode

  // Serve the page and set the cookie on that response. Redirecting to the
  // same URL to set it looped forever for clients that drop cookies (curl,
  // crawlers, blackbox probes): w_homelab#1387.
  if (urlHasCountryCode) {
    return { type: "next", setCacheIdCookie: !hasCacheIdCookie }
  }

  if (pathname.includes(".")) {
    return { type: "next", setCacheIdCookie: false }
  }

  if (!countryCode) {
    return { type: "no-region" }
  }

  const redirectPath = pathname === "/" ? "" : pathname
  return { type: "redirect", url: `${origin}/${countryCode}${redirectPath}${search}` }
}
