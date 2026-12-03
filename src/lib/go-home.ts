import { withBase } from "@/lib/env";

/**
 * Navigate to the plain home page ("/", the major releases list) from a
 * home URL with a query (?view=all, ?view=3d).
 *
 * A static export prerenders "/" without a query, so after loading e.g.
 * /?view=all directly, the router believes it is already at "/" and a
 * <Link href="/"> does nothing. history.pushState is synced into the App
 * Router (useSearchParams updates), so the list re-renders.
 *
 * Use as a link's onClick: returns true when it handled the navigation
 * (the caller should preventDefault).
 */
export function goHome(): boolean {
  if (!window.location.search) return false;
  window.history.pushState(null, "", withBase("/"));
  window.scrollTo(0, 0);
  return true;
}
