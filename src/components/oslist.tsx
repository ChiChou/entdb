"use client";

import { ArrowRight, History, Search, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { useQueryFilter } from "@/hooks/use-query-filter";
import { arrowNavigate } from "@/lib/arrow-nav";
import { dataURL } from "@/lib/env";
import type { Group, OS } from "@/lib/types";
import { cn } from "@/lib/utils";
import { BetaBadge } from "./beta-badge";
import { HeaderPortal } from "./header-portal";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Skeleton } from "./ui/skeleton";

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

/** Loading placeholders: iOS first (no codename line), then macOS, OS X. */
const SKELETON_SECTIONS = [
  { cards: 12, codenames: false },
  { cards: 8, codenames: true },
  { cards: 4, codenames: true },
];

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

  return (
    // Arrow keys move between the build cards by position (a grid).
    <div onKeyDown={(event) => arrowNavigate(event, "[data-nav-item]", "grid")}>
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
        <div aria-busy="true" aria-label="Loading builds">
          {SKELETON_SECTIONS.map(({ cards, codenames }, section) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder sections
            <section key={section} className="mb-6">
              {/* Matches the centered text-2xl heading. */}
              <Skeleton className="mx-auto mb-4 h-8 w-24" />
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {Array.from({ length: cards }, (_, i) => (
                  <div
                    // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder cards
                    key={i}
                    className="rounded-lg border border-border/50 p-3"
                  >
                    {/* Only cards with a codename ("macOS Tahoe") have the
                        small label line; iOS cards are just version + build. */}
                    {codenames && <Skeleton className="mb-1 h-4 w-24" />}
                    <div className="flex items-center justify-between gap-2">
                      <Skeleton className="h-6 w-14" />
                      <Skeleton className="h-4 w-16" />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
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
            <div className="flex items-center gap-1">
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
            // The way into the Time Machine (a full-screen journey through
            // every release), in its starfield.
            <Link
              href="/time-machine"
              className="depth-banner group relative mb-6 flex items-center gap-4 overflow-hidden rounded-xl border px-5 py-4 transition-colors hover:border-primary/50"
            >
              <span className="depth-stars" aria-hidden="true" />
              <History className="relative h-6 w-6 shrink-0 text-primary" />
              <span className="relative flex-1">
                <span className="block font-semibold">Time Machine</span>
                <span className="block text-sm text-muted-foreground">
                  Travel through every release in 3D: what each one added
                  and removed, and how the platforms grew.
                </span>
              </span>
              <ArrowRight className="relative h-5 w-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1 group-hover:text-foreground" />
            </Link>
          )}

          {filteredGroups.map((group) => {
            const majorGroups = groupByMajor(group.list);

            return (
              <section key={group.name} id={group.name} className="mb-6">
                <h2 className="text-2xl font-semibold text-center mb-4">
                  {getPlatformName(group.name)}
                </h2>

                {!showAll ? (
                  <ul className="grid grid-cols-2 lg:grid-cols-4 gap-3">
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
                            <div className="flex justify-between items-center gap-2">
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
                        <ul className="grid grid-cols-2 lg:grid-cols-4 gap-3">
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
                                <div className="flex justify-between items-center gap-2">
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
        </>
      )}
    </div>
  );
}
