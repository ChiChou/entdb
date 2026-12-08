"use client";

/**
 * Suggestions while a find query is typed into the search box: keys for
 * the word at the caret, and a key's values after `=`, with counts, from
 * the platform's latest build. Accepting one completes the word in the
 * box (it never navigates), so a query is built term by term.
 */

import { useEffect, useMemo, useState } from "react";

import { type Index, loadIndex } from "@/components/home-search";
import { createEngine } from "@/lib/engine";
import { countAtoms } from "@/lib/entitlement-value";
import { versionTag } from "@/lib/os-version";
import { type Completion, completionAt } from "@/lib/query-complete";
import { cn } from "@/lib/utils";

export interface Suggestion {
  word: string;
  count?: number;
}

const LIMIT = 8;

/** A key's values in the latest build; kept for the page's life. */
const valueCache = new Map<string, Promise<unknown[]>>();
function loadValues(index: Index, key: string) {
  const id = `${index.group}\n${key}`;
  let pending = valueCache.get(id);
  if (!pending) {
    pending = createEngine(index.group)
      .then((engine) => engine.getValuesForKey(versionTag(index.os), key))
      .then((values) => [...values.values()]);
    valueCache.set(id, pending);
    pending.catch(() => valueCache.delete(id));
  }
  return pending;
}

/** Prefix matches, then the rest that contain `partial`; each by count. */
function rank<T>(
  items: T[],
  partial: string,
  name: (item: T) => string,
  count: (item: T) => number,
) {
  const q = partial.toLowerCase();
  const prefix: T[] = [];
  const inner: T[] = [];
  for (const item of items) {
    const at = name(item).toLowerCase().indexOf(q);
    if (at === 0) prefix.push(item);
    else if (at > 0) inner.push(item);
  }
  const byCount = (a: T, b: T) => count(b) - count(a);
  return [...prefix.sort(byCount), ...inner.sort(byCount)].slice(0, LIMIT);
}

export function useQuerySuggestions(
  text: string,
  caret: number,
  group: string,
) {
  const [index, setIndex] = useState<Index | null>(null);
  useEffect(() => {
    let live = true;
    loadIndex(group)
      .then((loaded) => live && setIndex(loaded))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [group]);
  const current = index?.group === group ? index : null;

  const completion = useMemo(() => completionAt(text, caret), [text, caret]);

  // The values of the key being given a value.
  const valueKey =
    completion?.kind === "value" &&
    current?.keys.some((k) => k.name === completion.key)
      ? completion.key
      : null;
  const [values, setValues] = useState<{
    key: string;
    values: unknown[];
  } | null>(null);
  useEffect(() => {
    if (!current || !valueKey) return;
    let live = true;
    loadValues(current, valueKey)
      .then((loaded) => live && setValues({ key: valueKey, values: loaded }))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [current, valueKey]);

  const items = useMemo<Suggestion[]>(() => {
    if (!completion || !current) return [];
    let found: Suggestion[];
    if (completion.kind === "key") {
      // Two letters for a first word (as the search itself needs); one
      // once a query is under way.
      const min = completion.afterTerms || completion.negated ? 1 : 2;
      if (completion.partial.length < min) return [];
      found = rank(
        current.keys,
        completion.partial,
        (k) => k.name,
        (k) => k.count ?? 0,
      ).map((k) => ({ word: k.name, count: k.count }));
    } else {
      if (values?.key !== completion.key) return [];
      const given = new Set(completion.given);
      found = rank(
        countAtoms(values.values).filter(({ atom }) => !given.has(atom)),
        completion.partial,
        (a) => a.atom,
        (a) => a.count,
      ).map((a) => ({ word: a.atom, count: a.count }));
    }
    // Not what's already typed (nor the same with stray spaces, as some
    // keys are stored): nothing to complete there.
    const typed = completion.partial.trim();
    return found.filter((item) => item.word.trim() !== typed);
  }, [completion, current, values]);

  return { completion, items };
}

export const SUGGESTIONS_ID = "query-suggestions";

export function QuerySuggestions({
  completion,
  items,
  active,
  onPick,
  onActive,
}: {
  completion: Completion | null;
  items: Suggestion[];
  active: number;
  onPick: (item: Suggestion) => void;
  onActive: (index: number) => void;
}) {
  if (!completion || items.length === 0) return null;
  return (
    // Under the box; on a phone, where the box is narrow, the screen's
    // width under the header.
    <div className="absolute inset-x-0 top-full z-50 mt-1 overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-md max-sm:fixed max-sm:inset-x-3 max-sm:top-14">
      <p className="truncate px-3 pt-2 pb-1 text-xs text-muted-foreground">
        {completion.kind === "key" ? (
          "Keys"
        ) : (
          <>
            Values of <span className="font-mono">{completion.key}</span>
          </>
        )}
      </p>
      <div id={SUGGESTIONS_ID} role="listbox" className="pb-1">
        {items.map((item, i) => (
          // The keyboard stays in the search box (aria-activedescendant):
          // ↑↓ and Tab there move and pick.
          // biome-ignore lint/a11y/useKeyWithClickEvents: keys handled by the box
          <div
            key={item.word}
            id={`${SUGGESTIONS_ID}-${i}`}
            role="option"
            tabIndex={-1}
            aria-selected={i === active}
            // Keep the focus (and the caret) in the box.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onPick(item)}
            onMouseMove={() => onActive(i)}
            className={cn(
              "flex cursor-pointer items-center gap-3 px-3 py-1.5 text-sm",
              i === active && "bg-accent",
            )}
          >
            <span className="min-w-0 flex-1 truncate font-mono text-xs sm:text-sm">
              {item.word}
            </span>
            {item.count !== undefined && (
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                {item.count}
              </span>
            )}
          </div>
        ))}
      </div>
      {/* Keyboard hints: not on a phone. */}
      <p className="flex gap-4 border-t px-3 py-1.5 text-xs text-muted-foreground max-sm:hidden">
        <span>
          <kbd className="font-sans">↑↓</kbd> choose
        </span>
        <span>
          <kbd className="font-sans">Tab</kbd> complete
        </span>
        <span>
          <kbd className="font-sans">Esc</kbd> close
        </span>
      </p>
    </div>
  );
}
