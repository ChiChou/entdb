"use client";

import { Search, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { useQueryFilter } from "@/hooks/use-query-filter";
import { arrowNavigate } from "@/lib/arrow-nav";
import { dataURL } from "@/lib/env";
import type { Group, OS } from "@/lib/types";
import { DirectoryTabs } from "./directory-tabs";
import { GridView } from "./grid-view";
import { HeaderPortal } from "./header-portal";
import { HomeSkeleton } from "./home-skeleton";
import { widestRow } from "./release-timeline";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { ViewToolbar, useRememberedView, viewOf } from "./view-toolbar";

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
  const { keyword, setKeyword, debouncedKeyword } = useQueryFilter("q", 200);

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

  const filteredGroups = useMemo(() => {
    const kw = debouncedKeyword.toLowerCase();
    return groups
      .map((g) => {
        if (!kw) return g;
        // Filter OS entries by product name, version or build
        const filteredList = g.list.filter(
          (os) =>
            os.name.toLowerCase().includes(kw) ||
            os.version.toLowerCase().includes(kw) ||
            os.build.toLowerCase().includes(kw),
        );
        return { ...g, list: filteredList };
      })
      .filter((g) => g.list.length > 0);
  }, [groups, debouncedKeyword]);

  const totalCount = useMemo(() => {
    return groups.reduce((sum, g) => sum + g.list.length, 0);
  }, [groups]);

  const filteredCount = useMemo(() => {
    return filteredGroups.reduce((sum, g) => sum + g.list.length, 0);
  }, [filteredGroups]);

  const isFiltering = debouncedKeyword.length > 0;

  // One timeline per line of releases. OS X and macOS are one line (a new
  // name, not a new platform): macOS, then OS X.
  const lines = useMemo(() => linesOf(filteredGroups), [filteredGroups]);
  // The frame both views share (AGENTS.md: the view switch stays put): the
  // timeline's width, its widest row of all builds (unfiltered, so typing
  // doesn't resize it), plus the panel on very wide screens.
  const widest = useMemo(
    () => widestRow(linesOf(groups).map((l) => l.sources)),
    [groups],
  );

  // While filtering, how many builds match; under the toolbar.
  const status = isFiltering
    ? `${filteredCount} of ${totalCount} builds`
    : undefined;

  return (
    // Arrow keys move between builds by position (the timeline's rows).
    <div onKeyDown={(event) => arrowNavigate(event, "[data-nav-item]", "grid")}>
      {/* The filter is usable before the list loads (no header shift). */}
      <HeaderPortal>
        <div className="relative min-w-0 flex-1 2xl:w-80 2xl:flex-none">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            type="text"
            placeholder="Filter..."
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            className="pl-9 pr-9"
          />
          {!keyword && (
            <kbd
              className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border bg-muted px-1.5 font-mono text-[11px] text-muted-foreground sm:block"
              title="Press / to filter"
            >
              /
            </kbd>
          )}
          {keyword && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setKeyword("")}
              className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7 p-0"
            >
              <X className="h-4 w-4" />
            </Button>
          )}
        </div>
      </HeaderPortal>

      {loading && (
        // Shaped like whichever layout the page becomes.
        // In the frame, sized for the longest row iOS has had (9 builds).
        <Frame widest={9}>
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
            <DirectoryTabs
              lines={lines}
              toolbar={(tabs) => (
                <ViewToolbar view="timeline" lead={tabs} status={status} />
              )}
            />
          ) : (
            // The earlier home page's grid, for whoever prefers it.
            <>
              <ViewToolbar view={view} status={status} />
              <GridView groups={filteredGroups} all={view === "all"} />
            </>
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
