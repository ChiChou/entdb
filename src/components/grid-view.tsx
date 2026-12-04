"use client";

/**
 * The directory as a grid, the home page's earlier view, kept for whoever
 * prefers it (?view=grid): a section per platform (iOS, macOS, OS X), each
 * its major releases (the latest of each major; every build of the newest
 * two), or with All builds (?view=all) every build, by major.
 */

import Link from "next/link";
import { useMemo } from "react";

import { BetaBadge } from "@/components/beta-badge";
import { getPlatformName } from "@/components/oslist";
import type { Group, OS } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Up to four cards a row: a row is read, a long one isn't. */
const GRID = "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4";

function byVersionDesc(a: OS, b: OS) {
  const x = a.version.split(".").map(Number);
  const y = b.version.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (y[i] ?? 0) - (x[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/** Builds by major version, newest first. */
function byMajor(list: OS[]) {
  const bucket = new Map<string, OS[]>();
  for (const os of [...list].sort(byVersionDesc)) {
    const major = os.version.split(".")[0];
    bucket.set(major, [...(bucket.get(major) ?? []), os]);
  }
  return [...bucket];
}

/**
 * The major releases: every OS X release; for iOS and macOS, every build of
 * the newest two majors, the latest build of each older one.
 */
function majorReleases(group: Group) {
  if (group.name === "osx") return [...group.list].sort(byVersionDesc);
  const majors = byMajor(group.list);
  return majors.flatMap(([, builds], i) =>
    i < 2 ? builds : builds.slice(0, 1),
  );
}

export function GridView({
  groups,
  all,
}: {
  groups: Group[];
  /** Every build (All builds), else the major releases. */
  all: boolean;
}) {
  return (
    // In the home page's frame (oslist.tsx), as wide as the timeline.
    <div>
      {groups.map((group) => (
        <PlatformSection key={group.name} group={group} all={all} />
      ))}
    </div>
  );
}

function PlatformSection({ group, all }: { group: Group; all: boolean }) {
  const releases = useMemo(() => majorReleases(group), [group]);
  const majors = useMemo(() => byMajor(group.list), [group]);
  return (
    <section id={group.name} className="mt-10 scroll-mt-20 first:mt-0">
      <h2 className="mb-3 flex items-baseline gap-2 text-xl font-semibold">
        {getPlatformName(group.name)}
        <span className="text-sm font-normal text-muted-foreground tabular-nums">
          {all ? `${group.list.length} builds` : `${releases.length} releases`}
        </span>
      </h2>
      {all ? (
        <div className="space-y-4">
          {majors.map(([major, builds]) => (
            <div key={major}>
              <h3 className="mb-2 text-xs font-medium text-muted-foreground">
                {getPlatformName(group.name)} {major}
              </h3>
              <ul className={GRID}>
                {builds.map((os) => (
                  <Card key={os.build} group={group.name} os={os} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : (
        <ul className={GRID}>
          {releases.map((os) => (
            <Card key={os.build} group={group.name} os={os} />
          ))}
        </ul>
      )}
    </section>
  );
}

function Card({ group, os }: { group: string; os: OS }) {
  const codename = !os.name.endsWith(os.version);
  return (
    <li className="list-none">
      <Link
        data-nav-item
        href={`/os/keys?os=${group}/${os.version}_${os.build}`}
        className={cn(
          "block rounded-lg border p-3 transition-colors hover:bg-accent/50",
          os.beta
            ? "border-amber-400/50 hover:border-amber-500/70 dark:border-amber-500/40"
            : "border-border hover:border-foreground/20",
        )}
      >
        {codename && (
          <div className="mb-1 truncate text-xs text-muted-foreground">
            {os.name}
          </div>
        )}
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-medium">
            {os.version}
            {os.beta && <BetaBadge />}
          </span>
          <span className="font-mono text-xs text-muted-foreground">
            {os.build}
          </span>
        </div>
      </Link>
    </li>
  );
}
