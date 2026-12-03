"use client";

import { useLayoutEffect, useRef, useState } from "react";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { atomOf } from "@/lib/entitlement-value";
import { cn } from "@/lib/utils";

const TITLE_LIMIT = 4000;

const collator = new Intl.Collator(undefined, { sensitivity: "base" });

/**
 * Overflow counting (+N), batched across every row. A row's chips wrap onto
 * a hidden second line; after layout we count those and end the chip box at
 * the last visible chip so +N follows it. Done per row, each measure (reset
 * width, read, set width) forced its own layout: ~900 layouts per resize or
 * filter change. Here all rows reset, then all read, then all write, in one
 * frame: one forced layout for the whole tree.
 */
interface Target {
  box: HTMLElement;
  setHidden: (hidden: number) => void;
}

/** Room kept after the last visible chip for the +N button. */
const MORE_RESERVE = 48;

const targets = new Map<Element, Target>();
let pending: Set<Target> | null = null;
let observer: ResizeObserver | null = null;

function measureAll() {
  const batch = pending ? [...pending] : [];
  pending = null;
  for (const { box } of batch) box.style.width = "";
  const results = batch.map(({ box }) => {
    const items = [...box.children];
    if (items.length < 2) return null;
    const rects = items.map((el) => el.getBoundingClientRect());
    const top = rects[0].top;
    if (rects.every((r) => r.top === top)) return null;
    // Some chips wrapped: keep those that fit with room for +N.
    const limit = box.getBoundingClientRect().right - MORE_RESERVE;
    const visible = Math.max(
      1,
      rects.findIndex((r) => r.top !== top || r.right > limit),
    );
    const left = box.getBoundingClientRect().left;
    return {
      hidden: items.length - visible,
      width: Math.ceil(rects[visible - 1].right - left),
    };
  });
  batch.forEach(({ box, setHidden }, i) => {
    const result = results[i];
    box.style.width = result ? `${result.width}px` : "";
    setHidden(result?.hidden ?? 0);
  });
}

function schedule(target: Target) {
  if (!pending) {
    pending = new Set();
    requestAnimationFrame(measureAll);
  }
  pending.add(target);
}

/** One observer for every row; its callback batches all resized rows. */
function sharedObserver() {
  observer ??= new ResizeObserver((entries) => {
    for (const entry of entries) {
      const target = targets.get(entry.target);
      if (target) schedule(target);
    }
  });
  return observer;
}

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
  const outer = useRef<HTMLSpanElement>(null);
  const chips = useRef<HTMLSpanElement>(null);
  // Chips wrapped onto the hidden second line, counted after layout.
  const [hidden, setHidden] = useState(0);

  useLayoutEffect(() => {
    const el = outer.current;
    const box = chips.current;
    if (!el || !box) return;
    const target: Target = { box, setHidden };
    targets.set(el, target);
    sharedObserver().observe(el);
    return () => {
      targets.delete(el);
      observer?.unobserve(el);
      pending?.delete(target);
    };
  }, []);
  // The chips changed (value, or filter hits moving first): re-measure.
  // biome-ignore lint/correctness/useExhaustiveDependencies: triggers only
  useLayoutEffect(() => {
    const target = outer.current && targets.get(outer.current);
    if (target) schedule(target);
  }, [value, highlight]);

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

  return (
    <span
      ref={outer}
      className={cn(
        "flex min-w-0 items-center gap-1 font-mono text-xs text-muted-foreground",
        className,
      )}
    >
      {/* Chips that don't fit wrap onto a hidden second line, so none is
          cut mid-word; the +N menu right after the last one lists them all. */}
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
              className="inline-flex h-5 shrink-0 items-center rounded px-1.5 tabular-nums text-muted-foreground ring-1 ring-inset ring-border transition-colors hover:bg-accent hover:text-foreground"
              aria-label={`Show all ${count} ${noun}`}
              title={`${hidden} more of ${count} ${noun}`}
            >
              +{hidden}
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
