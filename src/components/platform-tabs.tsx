"use client";

/**
 * The home page's platform: iOS or macOS (OS X running on into it). Both
 * the timeline and the search show one at a time; the grid shows them all.
 *
 * In the URL (?platform=mac; nothing for the first, the default), so a
 * shared link shows what was shared, and remembered here for the next visit
 * without one. Keys 1, 2 pick one, as in the Time Machine.
 */

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { basePath } from "@/lib/env";
import { navigate } from "@/lib/navigate";
import { cn } from "@/lib/utils";

/** The home page's lines: iOS; the Mac (macOS, OS X running on into it). */
export const HOME_LINES = [
  { id: "iOS", title: "iOS" },
  { id: "mac", title: "macOS" },
];

const STORAGE_KEY = "entdb:directory-line";
/** The URL's record of the chosen line: ?platform=mac. */
const PARAM = "platform";

function isTyping(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  return Boolean(
    el &&
      (el.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)),
  );
}

/**
 * The chosen line of `ids` (the first by default), and how to choose one.
 * `keys`: whether 1, 2 … choose (only while the choice is on screen).
 */
export function usePlatformLine(ids: string[], keys: boolean) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [chosen, setChosen] = useState<string | null>(null);
  // Once mounted (the page is static): the URL's choice, else the last one
  // made here.
  const fromUrl = params.get(PARAM);
  const known = ids.join(" ");
  useEffect(() => {
    const valid = known.split(" ");
    if (fromUrl && valid.includes(fromUrl)) {
      setChosen(fromUrl);
      return;
    }
    try {
      setChosen(localStorage.getItem(STORAGE_KEY));
    } catch {}
  }, [fromUrl, known]);

  const choose = (id: string) => {
    setChosen(id);
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch {}
    // Replacing: switching isn't worth a history entry each.
    const next = new URLSearchParams(window.location.search);
    if (id === ids[0]) next.delete(PARAM);
    else next.set(PARAM, id);
    const query = next.toString();
    if (query === params.toString()) return;
    // usePathname() may include the basePath, which the router re-applies.
    const path =
      basePath && pathname.startsWith(basePath)
        ? pathname.slice(basePath.length)
        : pathname;
    navigate(router, query ? `${path}?${query}` : path, {
      replace: true,
      scroll: false,
    });
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: choose only reads stable values
  useEffect(() => {
    if (!keys) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTyping(event.target)) return;
      const next = ids[Number(event.key) - 1];
      if (!next) return;
      event.preventDefault();
      choose(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [keys, known]);

  const line = chosen && ids.includes(chosen) ? chosen : ids[0];
  return [line, choose] as const;
}

/** iOS | macOS: equal widths, so the group never resizes (AGENTS.md). */
export function PlatformTabs({
  lines,
  value,
  onChange,
  controls,
  size = "default",
}: {
  lines: { id: string; title: string; count?: number }[];
  /** sm: compact, to sit inside a field (the search box's scope). */
  size?: "default" | "sm";
  value: string;
  onChange: (id: string) => void;
  /** The id of what a tab shows, by line id (the timeline; the results). */
  controls?: (id: string) => string;
}) {
  return (
    <div
      role="tablist"
      aria-label="Platform"
      className={cn(
        "inline-flex shrink-0 items-stretch border border-border bg-muted/30",
        size === "sm" ? "h-7 rounded-md p-0.5" : "h-9 rounded-lg p-[3px]",
      )}
    >
      {lines.map((l, n) => {
        const active = l.id === value;
        return (
          <button
            key={l.id}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={controls?.(l.id)}
            aria-keyshortcuts={String(n + 1)}
            title={
              l.count === undefined
                ? `${l.title} (${n + 1})`
                : `${l.count} builds (${n + 1})`
            }
            onClick={() => onChange(l.id)}
            className={cn(
              "flex items-center justify-center transition-colors",
              size === "sm"
                ? "w-14 rounded-[5px] text-xs"
                : "w-[4.5rem] rounded-md text-sm",
              active
                ? "bg-background font-medium text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {l.title}
          </button>
        );
      })}
    </div>
  );
}
