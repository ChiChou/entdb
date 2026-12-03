import { withBase } from "@/lib/env";

/**
 * Client navigation that also works when only the query changes.
 *
 * In this static export every page is prerendered without a query, and the
 * App Router keys its client cache by route. Once a route is cached (the
 * header's links prefetch /os/keys and /os/files), router.push/replace to
 * that same route with a different query finds nothing to fetch and commits
 * the old URL: the click does nothing. history.pushState/replaceState are
 * synced into the router instead (useSearchParams updates, pages re-render),
 * so same-route changes go through them. Other routes use the router.
 *
 * `href` is without the basePath, as router.push expects.
 */
interface Router {
  push(href: string, options?: { scroll?: boolean }): void;
  replace(href: string, options?: { scroll?: boolean }): void;
}

function trimSlash(path: string) {
  return path.length > 1 ? path.replace(/\/+$/, "") : path;
}

/** Whether `href` (without basePath) is the current page's route. */
export function isSameRoute(href: string) {
  const target = new URL(withBase(href), window.location.href);
  return trimSlash(target.pathname) === trimSlash(window.location.pathname);
}

export function navigate(
  router: Router,
  href: string,
  {
    replace = false,
    scroll = true,
  }: { replace?: boolean; scroll?: boolean } = {},
) {
  if (!isSameRoute(href)) {
    if (replace) router.replace(href, { scroll });
    else router.push(href, { scroll });
    return;
  }
  const url = withBase(href);
  if (replace) window.history.replaceState(null, "", url);
  else window.history.pushState(null, "", url);
  if (scroll) window.scrollTo(0, 0);
}

/**
 * Navigate to the plain home page ("/") from a home URL with a query
 * (?view=all): the same-route case above, for a <Link href="/">.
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
