"use client";

import { MoreHorizontal } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { atomOf } from "@/lib/entitlement-value";
import { cn } from "@/lib/utils";

const TITLE_LIMIT = 4000;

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
  const hits = new Set(highlight);
  const isList = Array.isArray(value);
  const isDict = !isList && value !== null && typeof value === "object";

  let body: React.ReactNode;
  /** Every item, for the overflow menu. */
  let all: React.ReactNode = null;
  let count: number | null = null;
  const chips = useRef<HTMLSpanElement>(null);
  // Chips wrapped onto the hidden second line, counted after layout.
  const [hidden, setHidden] = useState(0);

  // Count the chips that wrapped out of sight, and end the box at the last
  // visible one so the … menu follows it instead of the box's full width
  // (a wrapped flex box keeps the width of all its chips on one line).
  // Re-measured when the chips change (value, or filter hits moving first),
  // when the menu appears (it takes room), and when the row resizes.
  const more = hidden > 0;
  // biome-ignore lint/correctness/useExhaustiveDependencies: triggers only
  useLayoutEffect(() => {
    const box = chips.current;
    const row = box?.parentElement?.parentElement;
    if (!box || !row) return;
    const measure = () => {
      box.style.width = "";
      const items = [...box.children] as HTMLElement[];
      const top = items[0]?.offsetTop ?? 0;
      const visible = items.filter((el) => el.offsetTop === top);
      const last = visible.at(-1);
      if (last && visible.length < items.length) {
        const width =
          last.getBoundingClientRect().right - box.getBoundingClientRect().left;
        box.style.width = `${Math.ceil(width)}px`;
      }
      setHidden(items.length - visible.length);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => observer.disconnect();
  }, [value, highlight, more]);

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
    const ordered = [
      ...items.filter((item) => hits.has(item.text)),
      ...items.filter((item) => !hits.has(item.text)),
    ];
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

  return (
    <span
      className={cn(
        "flex min-w-0 items-center gap-1 font-mono text-xs text-muted-foreground",
        className,
      )}
    >
      {/* Chips that don't fit wrap onto a hidden second line, so none is
          cut mid-word; the … menu right after the last one lists them all. */}
      <span
        ref={chips}
        className="flex h-5 min-w-0 flex-wrap items-center gap-1 overflow-hidden"
        title={titleFor(value)}
      >
        {body}
      </span>
      {count !== null && hidden > 0 && (
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="inline-flex h-5 shrink-0 items-center gap-0.5 rounded px-1 tabular-nums text-muted-foreground ring-1 ring-inset ring-border transition-colors hover:bg-accent hover:text-foreground"
              aria-label={`Show all ${count} ${noun}`}
              title={`${hidden} more of ${count} ${noun}`}
            >
              <MoreHorizontal className="h-3.5 w-3.5" />+{hidden}
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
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
