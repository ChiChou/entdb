"use client";

/**
 * The file tree as a virtualized flat list.
 *
 * Open folders flatten into rows with a depth; only rows near the viewport
 * are rendered (@tanstack/react-virtual, window scrolling, fixed row
 * height), so expanding everything or changing a filter costs the same
 * however large the tree is. Values still line up: every row is the same
 * two-column grid, the indent sits inside the first cell, and the first
 * column's width is computed from the longest visible name (names are
 * monospace), capped at half the width. Indent guides are drawn per row.
 *
 * Trade-off: the browser's find-in-page only sees rendered rows; the page's
 * filter searches all of them.
 */

import { useWindowVirtualizer } from "@tanstack/react-virtual";
import {
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  Minus,
  Plus,
} from "lucide-react";
import Link from "next/link";
import {
  memo,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { ValuePreview } from "@/components/value-preview";
import filesToTree, { type TreeWithFullPath } from "@/lib/tree";
import { cn } from "@/lib/utils";

export type PathStatus = "added" | "removed";

const ROW = 30; // px: a 28 px row and a 2 px gap
const HEADER = 72; // px covered at the top by the site header (rows' scroll-mt)
const INDENT = 25; // px per level: 24 px and the guide line's 1 px
const GUIDE_X = 16; // px: a folder's guide line, from its own left edge
const NO_HIGHLIGHT: readonly string[] = [];

interface FolderRow {
  kind: "folder";
  id: string;
  name: string;
  depth: number;
  count: number;
  added: number;
  removed: number;
  open: boolean;
}
interface FileRow {
  kind: "file";
  id: string;
  name: string;
  depth: number;
}
type Row = FolderRow | FileRow;

interface FolderInfo {
  count: number;
  added: number;
  removed: number;
}

/** Counts per folder id (its path), in one pass. */
function folderInfo(
  tree: TreeWithFullPath,
  status: ((path: string) => PathStatus | undefined) | undefined,
) {
  const info = new Map<string, FolderInfo>();
  const walk = (node: TreeWithFullPath, id: string): FolderInfo => {
    const total = { count: 0, added: 0, removed: 0 };
    for (const [name, child] of Object.entries(node)) {
      if (typeof child === "string") {
        total.count++;
        const mark = status?.(child);
        if (mark === "added") total.added++;
        else if (mark === "removed") total.removed++;
      } else {
        const sub = walk(child, `${id}/${name}`);
        total.count += sub.count;
        total.added += sub.added;
        total.removed += sub.removed;
      }
    }
    info.set(id, total);
    return total;
  };
  walk(tree, "");
  return info;
}

function allFolders(tree: TreeWithFullPath, id = "", out: string[] = []) {
  for (const [name, child] of Object.entries(tree)) {
    if (typeof child !== "string") {
      out.push(`${id}/${name}`);
      allFolders(child, `${id}/${name}`, out);
    }
  }
  return out;
}

/** Visible rows: folders then files per level, children of open folders. */
function flatten(
  tree: TreeWithFullPath,
  open: Set<string>,
  info: Map<string, FolderInfo>,
) {
  const rows: Row[] = [];
  const walk = (node: TreeWithFullPath, id: string, depth: number) => {
    const entries = Object.entries(node);
    for (const [name, child] of entries) {
      if (typeof child === "string") continue;
      const folderId = `${id}/${name}`;
      const isOpen = open.has(folderId);
      const counts = info.get(folderId) ?? { count: 0, added: 0, removed: 0 };
      rows.push({
        kind: "folder",
        id: folderId,
        name,
        depth,
        open: isOpen,
        ...counts,
      });
      if (isOpen) walk(child, folderId, depth + 1);
    }
    for (const [name, child] of entries) {
      if (typeof child === "string")
        rows.push({ kind: "file", id: child, name, depth });
    }
  };
  walk(tree, "", 0);
  return rows;
}

function defaultOpen(tree: TreeWithFullPath, expandAll: boolean | null) {
  if (expandAll === true) return new Set(allFolders(tree));
  if (expandAll === false) return new Set<string>();
  // Top-level folders open, as in the nested tree.
  return new Set(
    Object.entries(tree)
      .filter(([, child]) => typeof child !== "string")
      .map(([name]) => `/${name}`),
  );
}

function Guides({ depth }: { depth: number }) {
  return (
    <>
      {Array.from({ length: depth }, (_, d) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: one per level
          key={d}
          aria-hidden
          className="absolute inset-y-0 w-px bg-border"
          style={{ left: d * INDENT + GUIDE_X }}
        />
      ))}
    </>
  );
}

const FileLine = memo(function FileLine({
  row,
  os,
  mark,
  linkOs,
  value,
  showValue,
  highlight,
  onPickValue,
}: {
  row: FileRow;
  os: string;
  mark: PathStatus | undefined;
  linkOs: string | undefined;
  value: unknown;
  showValue: boolean;
  highlight: readonly string[];
  onPickValue?: (atom: string) => void;
}) {
  const { name, id: fullPath } = row;
  return (
    <>
      <span
        className="flex min-w-0 items-center gap-2"
        // The row's own px-1 adds the 4 px a folder row has as pl-1.
        style={{ paddingLeft: row.depth * INDENT }}
      >
        {mark ? (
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
        ) : (
          <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
        )}
        <Link
          data-nav-item
          data-tree-row
          href={`/os/bin?path=${encodeURIComponent(fullPath)}&os=${linkOs ?? os}`}
          className="font-mono text-sm hover:underline truncate"
          title={fullPath}
        >
          {name.includes("/") && (
            <span className={mark ? "opacity-70" : "text-key-prefix"}>
              {name.slice(0, name.lastIndexOf("/") + 1)}
            </span>
          )}
          {name.slice(name.lastIndexOf("/") + 1)}
        </Link>
      </span>
      {showValue && (
        <ValuePreview
          value={value}
          highlight={highlight}
          onPick={onPickValue}
          className="ml-3 hidden sm:flex"
        />
      )}
    </>
  );
});

const FileSystem = memo(function FileSystem({
  list,
  os,
  expandAll = null,
  status,
  osFor,
  valueFor,
  highlight = NO_HIGHLIGHT,
  onPickValue,
}: {
  list: string[];
  os: string;
  expandAll?: boolean | null;
  status?: (path: string) => PathStatus | undefined;
  osFor?: (path: string) => string | undefined;
  valueFor?: (path: string) => unknown;
  highlight?: readonly string[];
  onPickValue?: (atom: string) => void;
}) {
  const tree = useMemo(() => filesToTree(list), [list]);
  const info = useMemo(() => folderInfo(tree, status), [tree, status]);

  // Open folders: reset when the tree or Expand/Collapse all changes.
  const [open, setOpen] = useState(() => defaultOpen(tree, expandAll));
  const [openFor, setOpenFor] = useState({ tree, expandAll });
  if (openFor.tree !== tree || openFor.expandAll !== expandAll) {
    setOpenFor({ tree, expandAll });
    setOpen(defaultOpen(tree, expandAll));
  }
  const toggle = useCallback((id: string) => {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const rows = useMemo(() => flatten(tree, open, info), [tree, open, info]);

  // Width of a monospace character, measured once.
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

  // The name column: the widest visible file name with its indent.
  const nameColumn = useMemo(() => {
    let widest = 0;
    for (const row of rows) {
      if (row.kind !== "file") continue;
      const width =
        row.depth * INDENT + 4 + 16 + 8 + row.name.length * charWidth;
      if (width > widest) widest = width;
    }
    return Math.ceil(widest + 4);
  }, [rows, charWidth]);

  const virtualizer = useWindowVirtualizer({
    count: rows.length,
    estimateSize: () => ROW,
    overscan: 12,
    scrollMargin,
    // Rows scrolled to by the keyboard land below the site header.
    scrollPaddingStart: HEADER,
  });

  // Keyboard: same model as the nested tree, by row index. A rendered row
  // (nearly always: overscan) takes focus at once, so quick or repeated
  // presses each move one row; otherwise scroll it in and focus next frame.
  const pending = useRef<number | null>(null);
  const focusRow = useCallback(
    (index: number) => {
      if (index < 0 || index >= rows.length) return;
      const find = () =>
        listRef.current?.querySelector<HTMLElement>(
          `[data-index="${index}"] [data-tree-row]`,
        );
      const rendered = find();
      if (rendered) {
        rendered.focus();
        // The row (with its scroll margin), not the control inside it.
        rendered.closest("[data-index]")?.scrollIntoView({ block: "nearest" });
        return;
      }
      // Keys pressed before it renders count from here, not the old row.
      pending.current = index;
      virtualizer.scrollToIndex(index, { align: "auto" });
      requestAnimationFrame(() => {
        find()?.focus();
        pending.current = null;
      });
    },
    [rows.length, virtualizer],
  );
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const el = (event.target as HTMLElement).closest<HTMLElement>(
      "[data-index]",
    );
    if (!el) return;
    const index = pending.current ?? Number(el.dataset.index);
    const row = rows[index];
    switch (event.key) {
      case "ArrowDown":
        focusRow(index + 1);
        break;
      case "ArrowUp":
        focusRow(index - 1);
        break;
      case "Home":
        focusRow(0);
        break;
      case "End":
        focusRow(rows.length - 1);
        break;
      case "ArrowRight":
        if (row.kind !== "folder") return;
        if (!row.open) toggle(row.id);
        else focusRow(index + 1);
        break;
      case "ArrowLeft":
        if (row.kind === "folder" && row.open) toggle(row.id);
        else {
          for (let i = index - 1; i >= 0; i--) {
            if (rows[i].kind === "folder" && rows[i].depth < row.depth) {
              focusRow(i);
              break;
            }
          }
        }
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  const showValue = !!valueFor;
  return (
    <div
      ref={listRef}
      onKeyDown={onKeyDown}
      className="relative"
      style={{
        height: virtualizer.getTotalSize(),
        ["--name-col" as string]: `${nameColumn}px`,
      }}
    >
      {virtualizer.getVirtualItems().map((item) => {
        const row = rows[item.index];
        const top = item.start - scrollMargin;
        if (row.kind === "folder") {
          return (
            <div
              key={row.id}
              data-index={item.index}
              className="absolute inset-x-0 scroll-mt-[72px]"
              style={{ top, height: ROW - 2 }}
            >
              <Guides depth={row.depth} />
              <button
                type="button"
                onClick={() => toggle(row.id)}
                aria-expanded={row.open}
                data-nav-item
                data-tree-row
                data-tree-folder
                data-state={row.open ? "open" : "closed"}
                className="flex h-full w-full items-center gap-2 rounded text-left transition-colors hover:bg-accent outline-none focus-visible:ring-2 focus-visible:ring-ring"
                style={{ paddingLeft: row.depth * INDENT + 4 }}
              >
                {row.open ? (
                  <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                ) : (
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                )}
                <Folder className="h-4 w-4 shrink-0 text-folder" />
                <span className="truncate font-mono text-sm">{row.name}</span>
                <span className="ml-2 text-xs tabular-nums text-muted-foreground">
                  {row.count}
                </span>
                {row.added > 0 && (
                  <span className="text-xs tabular-nums text-emerald-700 dark:text-emerald-300">
                    +{row.added}
                  </span>
                )}
                {row.removed > 0 && (
                  <span className="text-xs tabular-nums text-red-700 dark:text-red-300">
                    −{row.removed}
                  </span>
                )}
              </button>
            </div>
          );
        }
        const mark = status?.(row.id);
        return (
          <div
            key={row.id}
            data-index={item.index}
            className={cn(
              "absolute inset-x-0 grid scroll-mt-[72px] items-center rounded px-1 transition-colors",
              showValue
                ? "grid-cols-1 sm:grid-cols-[min(var(--name-col),50%)_minmax(0,1fr)]"
                : "grid-cols-1",
              mark === "added"
                ? "bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/30 dark:text-emerald-200 dark:hover:bg-emerald-950/50"
                : mark === "removed"
                  ? "bg-red-50 text-red-800 hover:bg-red-100 dark:bg-red-950/30 dark:text-red-200 dark:hover:bg-red-950/50"
                  : "hover:bg-accent",
            )}
            style={{ top, height: ROW - 2 }}
          >
            <Guides depth={row.depth} />
            <FileLine
              row={row}
              os={os}
              mark={mark}
              linkOs={osFor?.(row.id)}
              value={showValue ? valueFor?.(row.id) : undefined}
              showValue={showValue}
              highlight={highlight}
              onPickValue={onPickValue}
            />
          </div>
        );
      })}
    </div>
  );
});

export default FileSystem;
