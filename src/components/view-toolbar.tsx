"use client";

/**
 * Above the directory: how to see it (Timeline | Grid; in the grid, All
 * builds), and the way into the Time Machine. Links, keeping the rest of
 * the query (the filter), so a view can be opened anew or shared.
 *
 * The view is in the URL: none, the timeline; ?view=grid, the grid of major
 * releases; ?view=all, the grid of every build (the address the earlier
 * home page used for it). The last choice is remembered (useRememberedView).
 */

import {
  ArrowRight,
  GitCommitVertical,
  History,
  Layers,
  LayoutGrid,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";

import { basePath } from "@/lib/env";
import { navigate } from "@/lib/navigate";
import { cn } from "@/lib/utils";

export type HomeView = "timeline" | "grid" | "all";

const STORAGE_KEY = "entdb:home-view";

export function viewOf(param: string | null): HomeView {
  return param === "grid" || param === "all" ? param : "timeline";
}

function remember(view: HomeView) {
  try {
    localStorage.setItem(STORAGE_KEY, view);
  } catch {}
}

/** The home page's address with `view` (and the rest of the query). */
function useViewHref() {
  const params = useSearchParams();
  return (view: HomeView) => {
    const next = new URLSearchParams(params.toString());
    if (view === "timeline") next.delete("view");
    else next.set("view", view);
    const query = next.toString();
    return query ? `/?${query}` : "/";
  };
}

/**
 * Opened without a view, open the one last chosen here (someone who went
 * back to the grid finds it again), replacing the address.
 */
export function useRememberedView() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const hasView = params.has("view");
  useEffect(() => {
    if (hasView) return;
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(STORAGE_KEY);
    } catch {}
    if (stored !== "grid" && stored !== "all") return;
    const next = new URLSearchParams(window.location.search);
    next.set("view", stored);
    const path =
      basePath && pathname.startsWith(basePath)
        ? pathname.slice(basePath.length)
        : pathname;
    navigate(router, `${path}?${next.toString()}`, {
      replace: true,
      scroll: false,
    });
  }, [hasView, pathname, router]);
}

/** Equal, fixed widths: the group never resizes with its state (AGENTS.md). */
const SEGMENT =
  "flex w-9 items-center justify-center gap-1.5 rounded-md text-sm transition-colors sm:w-[6.5rem]";

export function ViewToolbar({
  view,
  lead,
}: {
  view: HomeView;
  /**
   * After the view switch, in place of the grid's All builds: the
   * timeline's platform tabs.
   */
  lead?: React.ReactNode;
}) {
  return (
    // Below 2xl (from 2xl it's all in the header, navtop.tsx): the view
    // switch and the view's own control from the left, as they are in the
    // header; the Time Machine at the right, under the header's icons. On a
    // phone the switch and the Time Machine are icons (named on hover), so
    // it all stays one row; it wraps rather than overflow. Set apart from the list
    // below (more on tall screens).
    <div className="mb-10 flex flex-wrap items-center gap-2 2xl:hidden [@media(min-height:900px)]:mb-14">
      <ViewControls view={view} lead={lead} />

      <div className="ml-auto">
        <TimeMachineLink />
      </div>
    </div>
  );
}

/**
 * The view switch, then what only this view has (the timeline's platform
 * tabs; the grid's All builds) in a slot of one width in every view, so the
 * switch stays put and nothing after it moves (AGENTS.md). In the toolbar
 * below lg; in the home header from lg (oslist.tsx).
 */
export function ViewControls({
  view,
  lead,
}: {
  view: HomeView;
  /** In place of the grid's All builds: the platform tabs. */
  lead?: React.ReactNode;
}) {
  const href = useViewHref();
  const grid = view !== "timeline";
  return (
    <>
      <nav
        aria-label="View"
        className="inline-flex h-9 shrink-0 items-stretch rounded-lg border border-border bg-muted/30 p-[3px]"
      >
        {(
          [
            ["timeline", "Timeline", GitCommitVertical],
            ["grid", "Grid", LayoutGrid],
          ] as const
        ).map(([id, label, Icon]) => {
          const active = id === "timeline" ? !grid : grid;
          return (
            <Link
              key={id}
              href={href(id)}
              onClick={() => remember(id)}
              aria-current={active ? "page" : undefined}
              aria-label={label}
              title={label}
              className={cn(
                SEGMENT,
                active
                  ? "bg-background font-medium text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="flex w-[9.5rem] shrink-0 justify-center">
        {lead}
        {!lead && grid && (
          // The grid's one option: every build, or only the major releases.
          <Link
            href={href(view === "all" ? "grid" : "all")}
            onClick={() => remember(view === "all" ? "grid" : "all")}
            aria-current={view === "all" ? "page" : undefined}
            title={view === "all" ? "Showing every build" : "Show every build"}
            className={cn(
              "inline-flex h-9 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border text-sm transition-colors",
              view === "all"
                ? "border-primary/40 bg-primary/15 font-medium text-foreground"
                : "border-border text-muted-foreground hover:bg-accent/50 hover:text-foreground",
            )}
          >
            <Layers className="h-3.5 w-3.5" />
            All builds
          </Link>
        )}
      </div>
    </>
  );
}

/** The way into the Time Machine: in the toolbar, or (from lg) the header. */
export function TimeMachineLink() {
  return (
    // On a phone, the icon (named for screen readers and on hover): the
    // toolbar's one row has no room for the words.
    <Link
      href="/time-machine"
      aria-label="Time Machine"
      title="Time Machine"
      className="depth-banner group relative inline-flex h-9 shrink-0 items-center gap-2 overflow-hidden rounded-lg border px-2.5 text-sm font-medium transition-colors hover:border-primary/50 sm:px-3"
    >
      <span className="depth-stars" aria-hidden="true" />
      <History className="relative h-4 w-4 text-primary" />
      <span className="relative hidden sm:inline">Time Machine</span>
      <ArrowRight className="relative hidden h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 sm:block" />
    </Link>
  );
}
