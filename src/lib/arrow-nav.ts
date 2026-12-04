/**
 * Arrow-key focus movement over a container's items (elements matching
 * `selector`), for lists laid out three ways:
 *
 * - "list":    ↑/↓ step through the items in document order.
 * - "columns": ↑/↓ in document order (down a column, then on to the top of
 *              the next); ←/→ to the nearest item in the column beside.
 * - "grid":    all four arrows by position (the nearest item that way); ↑/↓
 *              fall back to document order at the edges (the next section).
 *
 * Home/End go to the first/last item. Typing in a field and modified keys are
 * left alone. Returns the item focused, or undefined if the key wasn't one.
 */

export type ArrowLayout = "list" | "columns" | "grid";

type Direction = "up" | "down" | "left" | "right";

const DIRECTIONS: Record<string, Direction> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
};

/**
 * Rendered and visible. Not just "has boxes": a closed <details> keeps its
 * content laid out under content-visibility: hidden, so its buttons have
 * positions (overlapping the next group) but can't take focus.
 */
function shown(el: HTMLElement) {
  if (typeof el.checkVisibility === "function") {
    return el.checkVisibility({ contentVisibilityAuto: true });
  }
  return el.getClientRects().length > 0;
}

/** The nearest item from `current` in `direction`, overlapping across it. */
function nearest(
  items: HTMLElement[],
  current: HTMLElement,
  direction: Direction,
) {
  const from = current.getBoundingClientRect();
  let best: HTMLElement | undefined;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const item of items) {
    if (item === current) continue;
    const r = item.getBoundingClientRect();
    const vertical = direction === "up" || direction === "down";
    // Must lie that way, and share some extent on the other axis.
    const ahead =
      direction === "down"
        ? r.top >= from.bottom - 1
        : direction === "up"
          ? r.bottom <= from.top + 1
          : direction === "right"
            ? r.left >= from.right - 1
            : r.right <= from.left + 1;
    const overlaps = vertical
      ? r.left < from.right && r.right > from.left
      : r.top < from.bottom && r.bottom > from.top;
    if (!ahead || !overlaps) continue;
    // In 8 px steps: items a pixel or two apart (a row's icon button and its
    // label) count as level, so the one most in line wins.
    const gap = Math.round(
      (vertical ? Math.abs(r.top - from.top) : Math.abs(r.left - from.left)) /
        8,
    );
    const drift = vertical
      ? Math.abs(r.left - from.left)
      : Math.abs(r.top - from.top);
    const score = gap * 1000 + drift;
    if (score < bestScore) {
      bestScore = score;
      best = item;
    }
  }
  return best;
}

/** Focusable rows of a list of <details> groups: headers and enabled buttons. */
export const DISCLOSURE_ITEMS = "summary, button:not(:disabled)";

/**
 * Keys for a list of collapsible groups (<details>, e.g. version history):
 * on a group header ← closes it and → opens it, as in the trees; otherwise
 * arrows move by position among headers and buttons.
 */
export function disclosureListKeyDown(event: React.KeyboardEvent<HTMLElement>) {
  const target = event.target as HTMLElement;
  if (
    target.tagName === "SUMMARY" &&
    (event.key === "ArrowLeft" || event.key === "ArrowRight") &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.altKey
  ) {
    const details = target.parentElement as HTMLDetailsElement | null;
    if (details && details.open !== (event.key === "ArrowRight")) {
      event.preventDefault();
      details.open = event.key === "ArrowRight";
      return;
    }
  }
  arrowNavigate(event, DISCLOSURE_ITEMS, "grid");
}

export function arrowNavigate(
  event: React.KeyboardEvent<HTMLElement>,
  selector: string,
  layout: ArrowLayout,
): HTMLElement | undefined {
  // A widget inside that handled the key itself wins.
  if (event.defaultPrevented) return;
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  const target = event.target as HTMLElement;
  if (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
  const current = target.closest<HTMLElement>(selector);
  if (!current || !event.currentTarget.contains(current)) return;
  const items = [
    ...event.currentTarget.querySelectorAll<HTMLElement>(selector),
  ].filter(shown);
  const index = items.indexOf(current);

  let next: HTMLElement | undefined;
  if (event.key === "Home") next = items[0];
  else if (event.key === "End") next = items.at(-1);
  else {
    const direction = DIRECTIONS[event.key];
    if (!direction) return;
    const vertical = direction === "up" || direction === "down";
    const step = direction === "down" || direction === "right" ? 1 : -1;
    if (layout === "list") {
      if (!vertical) return;
      next = items[index + step];
    } else if (layout === "columns") {
      next = vertical
        ? items[index + step]
        : nearest(items, current, direction);
    } else {
      next =
        nearest(items, current, direction) ??
        (vertical ? items[index + step] : undefined);
    }
  }
  if (!next) return;
  event.preventDefault();
  next.focus();
  next.scrollIntoView({ block: "nearest", inline: "nearest" });
  return next;
}
