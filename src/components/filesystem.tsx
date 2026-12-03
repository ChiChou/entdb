import {
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  Minus,
  Plus,
} from "lucide-react";
import {
  createContext,
  memo,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
} from "react";

import { ValuePreview } from "@/components/value-preview";
import filesToTree, { type TreeWithFullPath } from "@/lib/tree";
import Link from "next/link";

import { cn } from "@/lib/utils";

export type PathStatus = "added" | "removed";

/**
 * Optional diff marks: which paths were gained/lost, and which OS a lost path
 * should link to (it no longer exists in the current one).
 */
interface Marks {
  status?: (path: string) => PathStatus | undefined;
  osFor?: (path: string) => string | undefined;
  /** Shows each binary's entitlement value next to its name. */
  valueFor?: (path: string) => unknown;
  /** Atoms to mark in the values (the active value filter). */
  highlight?: readonly string[];
  /** Clicking a value item toggles it in the value filter. */
  onPickValue?: (atom: string) => void;
}

const MarksContext = createContext<Marks>({});
const NO_HIGHLIGHT: readonly string[] = [];

/**
 * With values, the tree is one grid of two columns (name, values) that every
 * level shares through subgrid, so values line up at any depth: an indented
 * level's margin, padding and border come out of the name column only.
 */
const COLUMNS =
  "grid grid-cols-1 sm:grid-cols-[fit-content(50%)_minmax(0,1fr)]";
const SUBGRID = "col-span-full grid grid-cols-subgrid";

/** SUBGRID when the tree shows values, else nothing. */
function useSubgrid() {
  return useContext(MarksContext).valueFor ? SUBGRID : "";
}

function countMarks(item: TreeWithFullPath, status: Marks["status"]) {
  let added = 0;
  let removed = 0;
  if (!status) return { added, removed };
  for (const value of Object.values(item)) {
    if (typeof value === "string") {
      const mark = status(value);
      if (mark === "added") added++;
      else if (mark === "removed") removed++;
    } else {
      const sub = countMarks(value, status);
      added += sub.added;
      removed += sub.removed;
    }
  }
  return { added, removed };
}

function countItems(item: TreeWithFullPath): number {
  let count = 0;
  for (const value of Object.values(item)) {
    if (typeof value === "string") {
      count++;
    } else {
      count += countItems(value);
    }
  }
  return count;
}

function getMaxDepth(item: TreeWithFullPath, current = 0): number {
  let max = current;
  for (const value of Object.values(item)) {
    if (typeof value !== "string") {
      max = Math.max(max, getMaxDepth(value, current + 1));
    }
  }
  return max;
}

const FileItem = memo(function FileItem({
  name,
  fullPath,
  os,
}: {
  name: string;
  fullPath: string;
  os: string;
}) {
  const marks = useContext(MarksContext);
  const mark = marks.status?.(fullPath);
  const linkOs = marks.osFor?.(fullPath) ?? os;
  const columns = !!marks.valueFor;
  return (
    <div
      className={cn(
        "items-center py-1 px-1 rounded transition-colors",
        columns ? SUBGRID : "flex gap-2",
        mark === "added"
          ? "bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/30 dark:text-emerald-200 dark:hover:bg-emerald-950/50"
          : mark === "removed"
            ? "bg-red-50 text-red-800 hover:bg-red-100 dark:bg-red-950/30 dark:text-red-200 dark:hover:bg-red-950/50"
            : "hover:bg-accent",
      )}
    >
      {/* Icon and name: the first column. */}
      <span className="flex min-w-0 items-center gap-2">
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
          href={`/os/bin?path=${encodeURIComponent(fullPath)}&os=${linkOs}`}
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
      {marks.valueFor && (
        <ValuePreview
          value={marks.valueFor(fullPath)}
          highlight={marks.highlight ?? NO_HIGHLIGHT}
          onPick={marks.onPickValue}
          className="ml-3 hidden sm:flex"
        />
      )}
    </div>
  );
});

function Tree({
  item,
  os,
  depth,
  expandAll,
}: {
  item: TreeWithFullPath;
  os: string;
  depth: number;
  expandAll: boolean | null;
}) {
  const entries = Object.entries(item);
  const files = entries.filter(([, v]) => typeof v === "string");
  const folders = entries.filter(([, v]) => typeof v !== "string");
  const subgrid = useSubgrid();

  return (
    <ul className={cn("space-y-0.5", subgrid)}>
      {folders.map(([key, value]) => (
        <TreeFolder
          key={key}
          name={key}
          item={value as TreeWithFullPath}
          os={os}
          depth={depth}
          expandAll={expandAll}
        />
      ))}
      {files.map(([key, value]) => (
        <li key={value as string} className={subgrid}>
          <FileItem name={key} fullPath={value as string} os={os} />
        </li>
      ))}
    </ul>
  );
}

function TreeFolder({
  name,
  item,
  os,
  depth,
  expandAll,
}: {
  name: string;
  item: TreeWithFullPath;
  os: string;
  depth: number;
  expandAll: boolean | null;
}) {
  const [open, setOpen] = useState(
    expandAll === true || (expandAll === null && depth < 1),
  );
  const itemCount = countItems(item);
  const marks = useContext(MarksContext);
  const changed = useMemo(
    () => countMarks(item, marks.status),
    [item, marks.status],
  );
  const maxDepth = getMaxDepth(item);
  const isShallow = maxDepth === 0;
  const subgrid = useSubgrid();
  const contentId = useId();

  useEffect(() => {
    if (expandAll !== null) {
      setOpen(expandAll);
    }
  }, [expandAll]);

  return (
    <li className={subgrid}>
      {/* A plain disclosure, not Radix Collapsible: its content measures
          itself on every open (for animations this tree doesn't use), which
          forced one synchronous layout per folder on Expand all. */}
      <div className={subgrid} data-state={open ? "open" : "closed"}>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-controls={contentId}
          data-state={open ? "open" : "closed"}
          data-nav-item
          data-tree-row
          data-tree-folder
          className="col-span-full flex items-center gap-2 py-1 pl-1 w-full hover:bg-accent rounded transition-colors text-left group outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {open ? (
            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
          ) : (
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          )}
          <Folder className="h-4 w-4 shrink-0 text-folder" />
          <span className="font-mono text-sm truncate">{name}</span>
          <span className="ml-2 text-xs tabular-nums text-muted-foreground">
            {itemCount}
          </span>
          {changed.added > 0 && (
            <span className="text-xs tabular-nums text-emerald-700 dark:text-emerald-300">
              +{changed.added}
            </span>
          )}
          {changed.removed > 0 && (
            <span className="text-xs tabular-nums text-red-700 dark:text-red-300">
              −{changed.removed}
            </span>
          )}
        </button>
        {open && (
          <div
            id={contentId}
            data-tree-content
            data-state="open"
            className={subgrid}
          >
            <div
              className={cn(
                isShallow
                  ? "ml-6 mt-1 space-y-0.5"
                  : "ml-4 pl-2 border-l border-border",
                subgrid,
              )}
            >
              {isShallow ? (
                Object.entries(item).map(([key, value]) => (
                  <FileItem
                    key={value as string}
                    name={key}
                    fullPath={value as string}
                    os={os}
                  />
                ))
              ) : (
                <Tree
                  item={item}
                  os={os}
                  depth={depth + 1}
                  expandAll={expandAll}
                />
              )}
            </div>
          </div>
        )}
      </div>
    </li>
  );
}

/**
 * Arrow keys over the tree's focusable rows (folder toggles and file links):
 * ↑/↓ move, → opens a folder or steps into it, ← closes it or goes to the
 * parent folder, Home/End jump. Same model as the keys page's namespace tree.
 */
function onTreeKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const current = (event.target as HTMLElement).closest<HTMLElement>(
    "[data-tree-row]",
  );
  if (!current) return;
  const rows = [
    ...event.currentTarget.querySelectorAll<HTMLElement>("[data-tree-row]"),
  ].filter((row) => row.getClientRects().length > 0);
  const index = rows.indexOf(current);
  const isFolder = current.hasAttribute("data-tree-folder");
  const isOpen = current.getAttribute("data-state") === "open";
  const parentFolder = () =>
    current
      .closest("[data-tree-content]")
      ?.parentElement?.querySelector<HTMLElement>(
        ":scope > [data-tree-folder]",
      );

  let next: HTMLElement | null | undefined;
  switch (event.key) {
    case "ArrowDown":
      next = rows[index + 1];
      break;
    case "ArrowUp":
      next = rows[index - 1];
      break;
    case "Home":
      next = rows[0];
      break;
    case "End":
      next = rows.at(-1);
      break;
    case "ArrowRight":
      if (isFolder && !isOpen) current.click();
      else if (isFolder) next = rows[index + 1];
      else return;
      break;
    case "ArrowLeft":
      if (isFolder && isOpen) current.click();
      else next = parentFolder();
      break;
    default:
      return;
  }
  event.preventDefault();
  next?.focus();
  next?.scrollIntoView({ block: "nearest" });
}

const FileSystem = memo(function FileSystem({
  list,
  os,
  expandAll = null,
  status,
  osFor,
  valueFor,
  highlight,
  onPickValue,
}: {
  list: string[];
  os: string;
  expandAll?: boolean | null;
} & Marks) {
  const tree = useMemo(() => filesToTree(list), [list]);
  const marks = useMemo(
    () => ({ status, osFor, valueFor, highlight, onPickValue }),
    [status, osFor, valueFor, highlight, onPickValue],
  );
  return (
    <MarksContext.Provider value={marks}>
      <div onKeyDown={onTreeKeyDown} className={valueFor ? COLUMNS : undefined}>
        <Tree item={tree} os={os} depth={0} expandAll={expandAll} />
      </div>
    </MarksContext.Provider>
  );
});

export default FileSystem;
