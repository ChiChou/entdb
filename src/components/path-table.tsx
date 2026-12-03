"use client";

/**
 * The binaries as a flat, sortable table: full path and value, one row
 * each. An alternative to the file tree for scanning or ordering by value.
 * Virtualized like the tree (window scrolling, fixed row height).
 */

import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { ArrowDown, ArrowUp, ArrowUpDown, Minus, Plus } from "lucide-react";
import Link from "next/link";
import {
  memo,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import type { PathStatus } from "@/components/filesystem";
import { ValuePreview } from "@/components/value-preview";
import { atomOf } from "@/lib/entitlement-value";
import { cn } from "@/lib/utils";

const ROW = 30;
/** px covered at the top by the site header and the sticky column header. */
const HEADERS = 100;
const NO_HIGHLIGHT: readonly string[] = [];

export type TableSort = "path" | "-path" | "value" | "-value";

const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

/** What a value sorts by: its items in order (as the chips show them). */
function sortKey(value: unknown): string {
  if (Array.isArray(value)) {
    return value
      .map((item) =>
        item !== null && typeof item === "object"
          ? JSON.stringify(item)
          : atomOf(item),
      )
      .sort(collator.compare)
      .join("\u0000");
  }
  if (value !== null && typeof value === "object") {
    return Object.keys(value).sort(collator.compare).join("\u0000");
  }
  return atomOf(value);
}

function SortButton({
  label,
  column,
  sort,
  onSort,
}: {
  label: string;
  column: "path" | "value";
  sort: TableSort;
  onSort: (sort: TableSort) => void;
}) {
  const active = sort.replace("-", "") === column;
  const descending = sort.startsWith("-");
  const Icon = !active ? ArrowUpDown : descending ? ArrowDown : ArrowUp;
  return (
    <button
      type="button"
      onClick={() => onSort(active && !descending ? `-${column}` : column)}
      className={cn(
        "inline-flex items-center gap-1 rounded px-1 py-0.5 transition-colors hover:bg-accent hover:text-foreground",
        active ? "text-foreground" : "text-muted-foreground",
      )}
      aria-pressed={active}
      title={
        active
          ? `Sorted by ${label.toLowerCase()}, ${descending ? "descending" : "ascending"}; click to reverse`
          : `Sort by ${label.toLowerCase()}`
      }
    >
      {label}
      <Icon className={cn("h-3.5 w-3.5", !active && "opacity-50")} />
    </button>
  );
}

const PathTable = memo(function PathTable({
  list,
  os,
  sort,
  onSort,
  status,
  osFor,
  valueFor,
  highlight = NO_HIGHLIGHT,
  onPickValue,
}: {
  list: string[];
  os: string;
  sort: TableSort;
  onSort: (sort: TableSort) => void;
  status?: (path: string) => PathStatus | undefined;
  osFor?: (path: string) => string | undefined;
  valueFor?: (path: string) => unknown;
  highlight?: readonly string[];
  onPickValue?: (atom: string) => void;
}) {
  const rows = useMemo(() => {
    const byPath = (a: string, b: string) => collator.compare(a, b);
    if (sort.endsWith("path") || !valueFor) {
      const sorted = list.toSorted(byPath);
      return sort === "-path" ? sorted.reverse() : sorted;
    }
    const keys = new Map(list.map((path) => [path, sortKey(valueFor(path))]));
    const direction = sort === "-value" ? -1 : 1;
    return list.toSorted(
      (a, b) =>
        direction * collator.compare(keys.get(a) ?? "", keys.get(b) ?? "") ||
        byPath(a, b),
    );
  }, [list, sort, valueFor]);

  const listRef = useRef<HTMLDivElement>(null);
  const [charWidth, setCharWidth] = useState(8.4);
  const [scrollMargin, setScrollMargin] = useState(0);
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const probe = document.createElement("span");
    probe.className = "font-mono text-sm";
    probe.style.cssText = "position:absolute;visibility:hidden;white-space:pre";
    probe.textContent = "0".repeat(100);
    el.append(probe);
    setCharWidth(probe.getBoundingClientRect().width / 100);
    probe.remove();
    const measure = () =>
      setScrollMargin(el.getBoundingClientRect().top + window.scrollY);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    return () => observer.disconnect();
  }, []);

  // The path column fits the longest path (monospace), capped at 60%.
  const pathColumn = useMemo(() => {
    let longest = 0;
    for (const path of list) longest = Math.max(longest, path.length);
    return Math.ceil(longest * charWidth + 24 + 16);
  }, [list, charWidth]);

  const virtualizer = useWindowVirtualizer({
    count: rows.length,
    estimateSize: () => ROW,
    overscan: 12,
    scrollMargin,
    // Rows scrolled to by the keyboard land below the site header and the
    // sticky column header (row scroll-mt matches).
    scrollPaddingStart: HEADERS,
  });

  // Keyboard, as in the tree: ↑/↓ move, Home/End jump, PageUp/PageDown move
  // a screenful; Enter follows the row's link. A rendered row takes focus at
  // once (so quick presses each move one row), else it is scrolled in first.
  const pending = useRef<number | null>(null);
  const focusRow = useCallback(
    (index: number) => {
      const target = Math.max(0, Math.min(rows.length - 1, index));
      const find = () =>
        listRef.current?.querySelector<HTMLElement>(
          `[data-index="${target}"] [data-table-row]`,
        );
      const rendered = find();
      if (rendered) {
        rendered.focus();
        rendered.closest("[data-index]")?.scrollIntoView({ block: "nearest" });
        return;
      }
      // Keys pressed before it renders count from here, not the old row.
      pending.current = target;
      virtualizer.scrollToIndex(target, { align: "auto" });
      requestAnimationFrame(() => {
        find()?.focus();
        pending.current = null;
      });
    },
    [rows.length, virtualizer],
  );
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const row = (event.target as HTMLElement).closest<HTMLElement>(
      "[data-index]",
    );
    if (!row) return;
    const index = pending.current ?? Number(row.dataset.index);
    const page = Math.max(1, Math.floor((window.innerHeight - HEADERS) / ROW));
    const next = {
      ArrowDown: index + 1,
      ArrowUp: index - 1,
      Home: 0,
      End: rows.length - 1,
      PageDown: index + page,
      PageUp: index - page,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    focusRow(next);
  };

  const columns = valueFor
    ? "grid-cols-1 sm:grid-cols-[min(var(--path-col),60%)_minmax(0,1fr)]"
    : "grid-cols-1";

  return (
    <div style={{ ["--path-col" as string]: `${pathColumn}px` }}>
      {/* Header, held under the site header while the rows scroll. It
          sticks a little above the site header's bottom edge (tucked under
          it, with padding to match), so no scrolling row shows in a gap. */}
      <div
        className={cn(
          "sticky top-14 z-10 grid items-center border-b bg-background -mt-2 px-1 pt-3 pb-1 text-xs font-medium",
          columns,
        )}
      >
        <div>
          <SortButton label="Path" column="path" sort={sort} onSort={onSort} />
        </div>
        {valueFor && (
          <div className="ml-3 hidden sm:block">
            <SortButton
              label="Value"
              column="value"
              sort={sort}
              onSort={onSort}
            />
          </div>
        )}
      </div>

      <div
        ref={listRef}
        onKeyDown={onKeyDown}
        className="relative mt-2"
        style={{ height: virtualizer.getTotalSize() }}
      >
        {virtualizer.getVirtualItems().map((item) => {
          const path = rows[item.index];
          const mark = status?.(path);
          const slash = path.lastIndexOf("/");
          return (
            <div
              key={path}
              data-index={item.index}
              className={cn(
                "absolute inset-x-0 grid scroll-mt-[100px] items-center rounded px-1 transition-colors",
                columns,
                mark === "added"
                  ? "bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/30 dark:text-emerald-200 dark:hover:bg-emerald-950/50"
                  : mark === "removed"
                    ? "bg-red-50 text-red-800 hover:bg-red-100 dark:bg-red-950/30 dark:text-red-200 dark:hover:bg-red-950/50"
                    : "hover:bg-accent focus-within:bg-accent",
              )}
              style={{ top: item.start - scrollMargin, height: ROW - 2 }}
            >
              <div className="flex min-w-0 items-center gap-2">
                {mark && (
                  <span
                    className={cn(
                      "flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
                      mark === "removed"
                        ? "border-red-300/70 dark:border-red-700"
                        : "border-emerald-300/70 dark:border-emerald-700",
                    )}
                    title={mark === "removed" ? "Lost" : "Gained"}
                    aria-label={mark === "removed" ? "Lost" : "Gained"}
                  >
                    {mark === "removed" ? (
                      <Minus className="h-3 w-3" />
                    ) : (
                      <Plus className="h-3 w-3" />
                    )}
                  </span>
                )}
                <Link
                  data-nav-item
                  data-table-row
                  href={`/os/bin?path=${encodeURIComponent(path)}&os=${osFor?.(path) ?? os}`}
                  className="scroll-mt-[100px] truncate font-mono text-sm hover:underline"
                  title={path}
                >
                  <span className={mark ? "opacity-70" : "text-key-prefix"}>
                    {path.slice(0, slash + 1)}
                  </span>
                  {path.slice(slash + 1)}
                </Link>
              </div>
              {valueFor && (
                <ValuePreview
                  value={valueFor(path)}
                  highlight={highlight}
                  onPick={onPickValue}
                  className="ml-3 hidden sm:flex"
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
});

export default PathTable;
