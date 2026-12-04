"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { arrowNavigate } from "@/lib/arrow-nav";
import { dataURL } from "@/lib/env";
import { navigate } from "@/lib/navigate";
import type { Group, OS } from "@/lib/types";
import { DirectoryTabs } from "./directory-tabs";
import { GridView } from "./grid-view";
import { HeaderPortal } from "./header-portal";
import { HomeSkeleton } from "./home-skeleton";
import { PlatformTabs, usePlatformLine } from "./platform-tabs";
import { widestRow } from "./release-timeline";
import {
  TimeMachineLink,
  ViewControls,
  ViewToolbar,
  useRememberedView,
  viewOf,
} from "./view-toolbar";

function responseOK(r: Response) {
  if (!r.ok) {
    throw new Error(`Failed to fetch resource at ${r.url}`);
  }
  return r;
}

const PLATFORM_NAMES: Record<string, string> = {
  iOS: "iOS",
  mac: "macOS",
  osx: "OS X",
};

/** The home page's lines: iOS; the Mac (macOS, OS X running on into it). */
const LINE_IDS = ["iOS", "mac"];

export function getPlatformName(key: string): string {
  return PLATFORM_NAMES[key] || key;
}

export default function OSList() {
  const params = useSearchParams();
  // The timeline (the default), or the grid (?view=grid; all builds,
  // ?view=all); opened without one, the one last chosen here.
  const view = viewOf(params.get("view"));
  useRememberedView();
  const [loading, setLoading] = useState(true);
  const [groups, setGroups] = useState<Group[]>([]);
  // A search link from before /search (?q= on home): opened there.
  const router = useRouter();
  const legacyQuery = params.get("q");
  useEffect(() => {
    if (legacyQuery === null) return;
    const next = new URLSearchParams(window.location.search);
    next.delete("view");
    navigate(router, `/search?${next.toString()}`, { replace: true });
  }, [legacyQuery, router]);

  useEffect(() => {
    setLoading(true);

    fetch(`${dataURL}/groups.json`)
      .then(responseOK)
      .then((r) => r.json() as Promise<string[]>)
      .then(async (groupList: string[]) =>
        Promise.all(
          groupList.map(async (group) => {
            const response = await fetch(`${dataURL}/${group}/list.json`).then(
              responseOK,
            );

            const data = await response.json();

            return {
              name: group,
              list: data,
            };
          }),
        ),
      )
      .then((groups) => {
        setGroups(groups);
      })
      .finally(() => setLoading(false));
  }, []);

  // One timeline per line of releases. OS X and macOS are one line (a new
  // name, not a new platform): macOS, then OS X.
  const lines = useMemo(() => linesOf(groups), [groups]);
  // iOS or macOS, for the timeline (the grid shows all); 1, 2 choose
  // while it's on screen. The same choice as /search's.
  const [lineId, chooseLine] = usePlatformLine(LINE_IDS, view === "timeline");
  const platformTabs = (controls: (id: string) => string) => (
    <PlatformTabs
      lines={
        lines.length
          ? lines.map((l) => ({
              id: l.id,
              title: l.title,
              count: l.sources.reduce((sum, s) => sum + s.list.length, 0),
            }))
          : LINE_IDS.map((id) => ({ id, title: getPlatformName(id) }))
      }
      value={lineId}
      onChange={chooseLine}
      controls={controls}
    />
  );
  // The frame both views share (AGENTS.md: the view switch stays put): the
  // timeline's width, its widest row, plus the panel on very wide screens.
  // (9 before the lists load: the longest row iOS has had.)
  const widest = useMemo(
    () => (lines.length ? widestRow(lines.map((l) => l.sources)) : 9),
    [lines],
  );

  const searchHref = lineId === "mac" ? "/search?platform=mac" : "/search";
  // In the timeline, the platform tabs follow the view switch (the grid
  // puts All builds there).
  const timelineTabs =
    view === "timeline" ? platformTabs((id) => `timeline-${id}`) : undefined;

  return (
    // Arrow keys move between builds by position (the timeline's rows).
    <div onKeyDown={(event) => arrowNavigate(event, "[data-nav-item]", "grid")}>
      {/* The header (navtop.tsx): the box centred, the way to /search
          (looking like the box it opens, on the platform shown here); from
          2xl the view controls by the logo and the Time Machine by the
          icons (below, in the toolbar under the header). */}
      <HeaderPortal>
        <Link
          href={searchHref}
          data-search-link
          className="relative flex h-9 min-w-0 flex-1 items-center rounded-md border border-input bg-transparent pl-9 pr-3 text-sm text-muted-foreground shadow-xs sm:pr-9 transition-colors hover:border-foreground/30 hover:text-foreground dark:bg-input/30"
        >
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" />
          {/* A phone's box is too narrow for the whole hint. */}
          <span className="truncate sm:hidden">Search...</span>
          <span className="hidden truncate sm:inline">
            Search keys and paths...
          </span>
          <kbd
            className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border bg-muted px-1.5 font-mono text-[11px] text-muted-foreground sm:block"
            title="Press / to search"
          >
            /
          </kbd>
        </Link>
      </HeaderPortal>
      <HeaderPortal position="left">
        <div className="hidden items-center gap-2 2xl:flex">
          <ViewControls view={view} lead={timelineTabs} />
        </div>
      </HeaderPortal>
      <HeaderPortal position="end">
        <div className="hidden 2xl:flex">
          <TimeMachineLink />
        </div>
      </HeaderPortal>

      {/* Below 2xl: the same controls in a row of their own, from the left
          (as in the header), the Time Machine at the right. */}
      <ViewToolbar view={view} lead={timelineTabs} />

      {loading && (
        // Shaped like whichever layout the page becomes.
        <Frame widest={widest}>
          <HomeSkeleton grid={view !== "timeline"} />
        </Frame>
      )}

      {!loading && groups.length === 0 && (
        <div className="text-center py-12 text-muted-foreground">
          Failed to fetch OS list
        </div>
      )}

      {!loading && groups.length > 0 && (
        <Frame widest={widest}>
          {view === "timeline" ? (
            // One timeline at a time, under tabs (iOS; the Mac, OS X
            // running on into macOS); very wide screens add a panel with
            // the latest release. The toolbar heads it.
            <DirectoryTabs lines={lines} lineId={lineId} />
          ) : (
            // The earlier home page's grid, for whoever prefers it.
            <GridView groups={groups} all={view === "all"} />
          )}
        </Frame>
      )}
    </div>
  );
}

type Line = {
  id: string;
  title: string;
  sources: { group: string; list: OS[] }[];
};

/** The lines of releases: iOS; the Mac (macOS, then OS X); any other. */
function linesOf(groups: Group[]): Line[] {
  const byName = new Map(groups.map((g) => [g.name, g]));
  const result: Line[] = [];
  const ios = byName.get("iOS");
  if (ios)
    result.push({
      id: "iOS",
      title: "iOS",
      sources: [{ group: "iOS", list: ios.list }],
    });
  const mac = ["mac", "osx"]
    .map((name) => byName.get(name))
    .filter((g): g is Group => Boolean(g))
    .map((g) => ({ group: g.name, list: g.list }));
  if (mac.length)
    result.push({
      id: "mac",
      // macOS, the successor's name, for the whole line, whichever of its
      // groups a filter leaves (the tab's label doesn't change as you type).
      title: getPlatformName("mac"),
      sources: mac,
    });
  for (const g of groups)
    if (!["iOS", "mac", "osx"].includes(g.name))
      result.push({
        id: g.name,
        title: getPlatformName(g.name),
        sources: [{ group: g.name, list: g.list }],
      });
  return result;
}

/**
 * The frame both views sit in, centred: the timeline's width (its widest
 * row: a build 6.5rem + 0.25rem gap; the axis 6.5rem + 1.5rem gap; a size
 * up from 2400px), plus, on very wide screens, the panel and its gap; at
 * most the window. Its variables are the timeline's too (--tw).
 */
export function Frame({
  widest,
  children,
}: {
  widest: number;
  children: React.ReactNode;
}) {
  return (
    <div
      className="mx-auto w-[var(--frame)] max-w-full [--axis:8rem] [--frame:var(--tw)] [--leaf:6.75rem] min-[1800px]:[--frame:calc(var(--tw)+28.5rem)] min-[2400px]:[--axis:9.5rem] min-[2400px]:[--frame:calc(var(--tw)+44rem)] min-[2400px]:[--leaf:8.875rem]"
      style={
        {
          "--tw": `calc(${widest} * var(--leaf) + var(--axis))`,
        } as React.CSSProperties
      }
    >
      {children}
    </div>
  );
}
