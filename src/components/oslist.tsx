"use client";

import { Search, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { useQueryFilter } from "@/hooks/use-query-filter";
import { arrowNavigate } from "@/lib/arrow-nav";
import { dataURL } from "@/lib/env";
import type { Group, OS } from "@/lib/types";
import { cn } from "@/lib/utils";
import { BetaBadge } from "./beta-badge";
import { DirectoryTabs } from "./directory-tabs";
import { HeaderPortal } from "./header-portal";
import { HomeSkeleton } from "./home-skeleton";
import { LatestReleases } from "./latest-releases";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

function responseOK(r: Response) {
  if (!r.ok) {
    throw new Error(`Failed to fetch resource at ${r.url}`);
  }
  return r;
}

function compareVersion(a: string, b: string) {
  const l1 = a.split(".").map(Number);
  const l2 = b.split(".").map(Number);
  const len = Math.max(l1.length, l2.length);

  for (let i = 0; i < len; i++) {
    const v1 = l1[i] || 0;
    const v2 = l2[i] || 0;
    if (v1 !== v2) return v1 - v2;
  }

  return 0;
}

interface MajorGroup {
  major: string;
  versions: OS[];
}

const PLATFORM_NAMES: Record<string, string> = {
  iOS: "iOS",
  mac: "macOS",
  osx: "OS X",
};

export function getPlatformName(key: string): string {
  return PLATFORM_NAMES[key] || key;
}

/**
 * Whether the product name adds anything beyond the version: "macOS Tahoe"
 * does, "iOS 27.3" (shown right below as "27.3") doesn't.
 */
function hasCodename(os: OS) {
  return !os.name.endsWith(os.version);
}

/**
 * The directory grid: two columns on phones up to four, never more: a row
 * is read left to right, newest first, and a long one isn't read at all.
 * Past that the page stops widening (below), so cards stay about as wide as
 * on a mid-size screen.
 */
const GRID = "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4";

/** Section spacing: well clear of the grid above, close to its own. */
const SECTION = "mt-10 first:mt-0";
const SECTION_TITLE = "mb-3 flex items-baseline gap-2 text-xl font-semibold";

function groupByMajor(list: OS[]): MajorGroup[] {
  const bucket = new Map<string, OS[]>();

  for (const os of list) {
    const major = os.version.split(".")[0];
    if (!bucket.has(major)) {
      bucket.set(major, []);
    }
    bucket.get(major)!.push(os);
  }

  return Array.from(bucket.entries())
    .map(([major, versions]) => {
      versions.sort((a, b) => compareVersion(b.version, a.version));
      return { major, versions };
    })
    .sort((a, b) => Number(b.major) - Number(a.major));
}

export default function OSList() {
  const searchParams = useSearchParams();
  const showAll = searchParams.get("view") === "all";

  const [loading, setLoading] = useState(true);
  const [groups, setGroups] = useState<Group[]>([]);
  const [highlights, setHighlights] = useState<Set<string>>(new Set());
  const [selectedPlatform, setSelectedPlatform] = useState<string | null>(null);
  const { keyword, setKeyword, debouncedKeyword } = useQueryFilter("q", 200);

  useEffect(() => {
    const set: Set<string> = new Set();
    for (const group of groups) {
      group.list.sort((a, b) => compareVersion(b.version, a.version));

      if (group.name === "osx") {
        for (const item of group.list) {
          set.add(item.build);
        }
      } else {
        const bucket: Map<string, OS[]> = new Map();
        for (const item of group.list) {
          const [major] = item.version.split(".", 1);
          const key = major.toString();
          if (!bucket.has(key)) {
            bucket.set(key, [item]);
          } else {
            bucket.get(key)!.push(item);
          }
        }
        const isIOSOrMac = group.name === "iOS" || group.name === "mac";
        let latestTwoMajors = new Set<string>();
        if (isIOSOrMac) {
          const sortedMajors = Array.from(bucket.keys())
            .map(Number)
            .sort((a, b) => b - a)
            .slice(0, 2)
            .map(String);
          latestTwoMajors = new Set(sortedMajors);
        }

        for (const [major, items] of bucket) {
          items.sort((a, b) => compareVersion(b.version, a.version));

          if (isIOSOrMac && latestTwoMajors.has(major)) {
            for (const item of items) {
              set.add(item.build);
            }
          } else {
            const [first] = items;
            if (first) {
              set.add(first.build);
            }
          }
        }
      }
    }
    setHighlights(set);
  }, [groups]);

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

  const togglePlatform = (name: string) => {
    setSelectedPlatform((prev) => (prev === name ? null : name));
  };

  const filteredGroups = useMemo(() => {
    const kw = debouncedKeyword.toLowerCase();
    return groups
      .filter((g) => selectedPlatform === null || g.name === selectedPlatform)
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
  }, [groups, selectedPlatform, debouncedKeyword]);

  const totalCount = useMemo(() => {
    return groups.reduce((sum, g) => sum + g.list.length, 0);
  }, [groups]);

  const filteredCount = useMemo(() => {
    return filteredGroups.reduce((sum, g) => sum + g.list.length, 0);
  }, [filteredGroups]);

  const isFiltering = debouncedKeyword.length > 0 || selectedPlatform !== null;

  // Very wide screens: one timeline per line of releases. OS X and macOS
  // are one line (a new name, not a new platform): macOS, then OS X.
  const lines = useMemo(() => {
    const byName = new Map(filteredGroups.map((g) => [g.name, g]));
    const result: {
      id: string;
      title: string;
      sources: { group: string; list: OS[] }[];
    }[] = [];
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
        // macOS: the successor's name for the whole line.
        title: getPlatformName(mac[0].group),
        sources: mac,
      });
    // Any other platform, on its own line.
    for (const g of filteredGroups)
      if (!["iOS", "mac", "osx"].includes(g.name))
        result.push({
          id: g.name,
          title: getPlatformName(g.name),
          sources: [{ group: g.name, list: g.list }],
        });
    return result;
  }, [filteredGroups]);

  return (
    // Arrow keys move between the build cards by position (a grid).
    <div
      // Centred, at most four cards across (GRID): wider screens get
      // margins, not longer rows. Very wide screens: a timeline, as wide as
      // the screen (and its header and footer).
      className="mx-auto max-w-[80rem] min-[1800px]:max-w-none"
      onKeyDown={(event) => arrowNavigate(event, "[data-nav-item]", "grid")}
    >
      {/* The filter is usable before the list loads (no header shift). */}
      <HeaderPortal>
        <div className="relative min-w-0 flex-1 sm:max-w-80">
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
        <HomeSkeleton
          grid={GRID}
          section={SECTION}
          sectionTitle={SECTION_TITLE}
        />
      )}

      {!loading && groups.length === 0 && (
        <div className="text-center py-12 text-muted-foreground">
          Failed to fetch OS list
        </div>
      )}

      {!loading && groups.length > 0 && (
        <>
          {/* Platform buttons - in header on desktop, inline on mobile */}
          <HeaderPortal position="left">
            {/* Very wide screens: the directory's tabs choose instead. */}
            <div className="flex items-center gap-1 min-[1800px]:hidden">
              {groups.map((group) => (
                <button
                  type="button"
                  key={group.name}
                  onClick={() => togglePlatform(group.name)}
                  aria-pressed={selectedPlatform === group.name}
                  className={`px-2 py-1 text-sm rounded-md transition-colors ${
                    selectedPlatform === group.name
                      ? "bg-foreground text-background font-medium"
                      : "text-muted-foreground hover:text-foreground hover:bg-accent/50"
                  }`}
                >
                  {getPlatformName(group.name)}
                </button>
              ))}
            </div>
          </HeaderPortal>

          {/* Mobile platform buttons - shown inline in content */}
          <div className="flex sm:hidden items-center gap-1 mb-4">
            {groups.map((group) => (
              <button
                type="button"
                key={group.name}
                onClick={() => togglePlatform(group.name)}
                aria-pressed={selectedPlatform === group.name}
                className={`px-2 py-1 text-sm rounded-md transition-colors ${
                  selectedPlatform === group.name
                    ? "bg-foreground text-background font-medium"
                    : "text-muted-foreground hover:text-foreground hover:bg-accent/50"
                }`}
              >
                {getPlatformName(group.name)}
              </button>
            ))}
          </div>

          {isFiltering ? (
            <div className="mb-3 text-sm text-muted-foreground">
              {filteredCount} of {totalCount} builds
            </div>
          ) : (
            // Each platform's latest release (where most visits go) and
            // the Time Machine.
            // (Very wide screens: under the directory's tabs instead.)
            <div className="min-[1800px]:hidden">
              <LatestReleases groups={groups} />
            </div>
          )}

          {/* Very wide screens: one timeline at a time, under tabs (with
              its latest release); iOS, and the Mac (OS X running on into
              macOS). */}
          <div className="hidden min-[1800px]:block">
            <DirectoryTabs lines={lines} />
          </div>

          {/* Smaller screens: a grid per platform. */}
          <div className="min-[1800px]:hidden">
            {filteredGroups.map((group) => {
              const majorGroups = groupByMajor(group.list);

              return (
                <section
                  key={group.name}
                  id={group.name}
                  className={cn(SECTION, "scroll-mt-20")}
                >
                  <h2 className={SECTION_TITLE}>
                    {getPlatformName(group.name)}
                    <span className="text-sm font-normal text-muted-foreground tabular-nums">
                      {showAll
                        ? `${group.list.length} builds`
                        : `${group.list.filter((os) => highlights.has(os.build)).length} releases`}
                    </span>
                  </h2>

                  {!showAll ? (
                    <ul className={GRID}>
                      {group.list
                        .filter((os) => highlights.has(os.build))
                        .map((os) => (
                          <li
                            key={`${group.name}-${os.version}-${os.build}`}
                            className="list-none"
                          >
                            <Link
                              data-nav-item
                              href={`/os/keys?os=${group.name}/${os.version}_${os.build}`}
                              className={cn(
                                "block p-3 border rounded-lg transition-colors hover:bg-accent/50",
                                os.beta
                                  ? "border-amber-400/50 hover:border-amber-500/70 dark:border-amber-500/40"
                                  : "border-border hover:border-foreground/20",
                              )}
                            >
                              {hasCodename(os) && (
                                <div className="text-xs text-muted-foreground mb-1 truncate">
                                  {os.name}
                                </div>
                              )}
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-medium flex items-center gap-1.5">
                                  {os.version}
                                  {os.beta && <BetaBadge />}
                                </span>
                                <span className="text-xs text-muted-foreground font-mono">
                                  {os.build}
                                </span>
                              </div>
                            </Link>
                          </li>
                        ))}
                    </ul>
                  ) : (
                    <div className="space-y-4">
                      {majorGroups.map((majorGroup) => (
                        <div key={majorGroup.major}>
                          <h3 className="text-xs font-medium text-muted-foreground mb-2">
                            {getPlatformName(group.name)} {majorGroup.major}
                          </h3>
                          <ul className={GRID}>
                            {majorGroup.versions.map((os) => (
                              <li
                                key={`${group.name}-${os.version}-${os.build}`}
                                className="list-none"
                              >
                                <Link
                                  data-nav-item
                                  href={`/os/keys?os=${group.name}/${os.version}_${os.build}`}
                                  className={cn(
                                    "block p-3 border rounded-lg transition-colors hover:bg-accent/50",
                                    os.beta
                                      ? "border-amber-400/50 hover:border-amber-500/70 dark:border-amber-500/40"
                                      : "border-border hover:border-foreground/20",
                                  )}
                                >
                                  {hasCodename(os) && (
                                    <div className="text-xs text-muted-foreground mb-1 truncate">
                                      {os.name}
                                    </div>
                                  )}
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-medium flex items-center gap-1.5">
                                      {os.version}
                                      {os.beta && <BetaBadge />}
                                    </span>
                                    <span className="text-xs text-muted-foreground font-mono">
                                      {os.build}
                                    </span>
                                  </div>
                                </Link>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
