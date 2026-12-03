"use client";

import { MoreHorizontal } from "lucide-react";
import { useState } from "react";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { atomOf } from "@/lib/entitlement-value";
import { cn } from "@/lib/utils";

const TITLE_LIMIT = 4000;

const collator = new Intl.Collator(undefined, { sensitivity: "base" });

function titleFor(value: unknown) {
  const json = JSON.stringify(value, null, 2);
  return json.length > TITLE_LIMIT ? `${json.slice(0, TITLE_LIMIT)}\n…` : json;
}

/**
 * One value item as a chip, so values never read as part of the path.
 * With `onPick` it's a button that toggles the item in the value filter.
 */
function Atom({
  atom,
  hit,
  onPick,
}: {
  atom: string;
  hit: boolean;
  onPick?: (atom: string) => void;
}) {
  const className = cn(
    // A lone chip too long for the row ends in an ellipsis.
    "max-w-full truncate rounded px-1.5 leading-5",
    hit
      ? "bg-value font-medium text-background"
      : "bg-value/8 text-value ring-1 ring-inset ring-value/15",
  );
  if (!onPick) return <span className={className}>{atom}</span>;
  return (
    <button
      type="button"
      onClick={() => onPick(atom)}
      className={cn(
        className,
        "cursor-pointer transition-colors",
        hit ? "hover:bg-value/85" : "hover:bg-value/15",
      )}
      title={hit ? `Remove ${atom} from the filter` : `Filter by ${atom}`}
    >
      {atom}
    </button>
  );
}

/**
 * One-line summary of an entitlement value, for a tree row. Array items and
 * dict keys that match the active value filter come first and are marked, so
 * the reason a binary matched is visible even when the list is truncated.
 */
export function ValuePreview({
  value,
  highlight,
  onPick,
  className,
}: {
  value: unknown;
  highlight: readonly string[];
  /** Toggles an item in the value filter; chips are buttons when set. */
  onPick?: (atom: string) => void;
  className?: string;
}) {
  const [menu, setMenu] = useState(false);
  const hits = new Set(highlight);
  const isList = Array.isArray(value);
  const isDict = !isList && value !== null && typeof value === "object";

  let body: React.ReactNode;
  /** Every item, for the overflow menu. */
  let all: React.ReactNode = null;
  let count = 1;
  if (isList || isDict) {
    // Nested arrays/dicts show as JSON and aren't atoms, so not pickable.
    const items = isList
      ? (value as unknown[]).map((item) =>
          item !== null && typeof item === "object"
            ? { text: JSON.stringify(item), atom: false }
            : { text: atomOf(item), atom: true },
        )
      : Object.keys(value as object).map((key) => ({ text: key, atom: true }));
    count = items.length;
    // Filter hits first, then alphabetical, so rows with the same items
    // read the same.
    const ordered = items.toSorted(
      (a, b) =>
        Number(hits.has(b.text)) - Number(hits.has(a.text)) ||
        collator.compare(a.text, b.text),
    );
    body = ordered.map((item, i) => (
      <Atom
        // biome-ignore lint/suspicious/noArrayIndexKey: items may repeat
        key={i}
        atom={item.text}
        hit={hits.has(item.text)}
        onPick={item.atom ? onPick : undefined}
      />
    ));
    all = <span className="flex flex-wrap gap-1">{body}</span>;
  } else {
    const atom = atomOf(value);
    body = (
      // The chip already sets it apart, so strings need no quotes.
      <Atom atom={atom} hit={hits.has(atom)} onPick={onPick} />
    );
  }

  const noun = isDict ? "keys" : "items";

  // The menu's Popover mounts on the first click (opened), then stays: one
  // per row up front cost ~25% of an expanded tree's render, for menus
  // that are rarely opened.
  const more = (
    <button
      type="button"
      onClick={menu ? undefined : () => setMenu(true)}
      className="value-more inline-flex h-5 shrink-0 items-center rounded px-1 text-muted-foreground ring-1 ring-inset ring-border transition-colors hover:bg-accent hover:text-foreground"
      aria-label={`Show all ${count} ${noun}`}
      title={`Show all ${count} ${noun}`}
    >
      <MoreHorizontal className="h-3.5 w-3.5" />
    </button>
  );

  return (
    <span
      className={cn(
        "value-row flex min-w-0 items-center gap-1 font-mono text-xs text-muted-foreground",
        className,
      )}
    >
      {/* Chips that don't fit wrap onto a hidden second line, so none is
          cut mid-word. The … button lists them all; CSS shows it only when
          some are hidden (see .value-more in globals.css). */}
      <span
        className="value-chips flex h-5 min-w-0 flex-wrap items-center gap-1 overflow-hidden"
        title={titleFor(value)}
      >
        {body}
      </span>
      {count > 1 && !menu && more}
      {count > 1 && menu && (
        <Popover defaultOpen>
          <PopoverTrigger asChild>{more}</PopoverTrigger>
          <PopoverContent
            align="end"
            className="max-h-80 w-auto max-w-[min(36rem,90vw)] overflow-y-auto p-2 font-mono text-xs"
          >
            <p className="mb-1.5 px-0.5 font-sans text-muted-foreground">
              {count} {noun}
              {onPick && " · click one to filter by it"}
            </p>
            {all}
          </PopoverContent>
        </Popover>
      )}
    </span>
  );
}
