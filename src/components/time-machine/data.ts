import { useEffect, useState } from "react";

import { createEngine } from "@/lib/engine";
import type { BuildStats } from "@/lib/engine/types";
import { versionTag } from "@/lib/os-version";
import type { OS } from "@/lib/types";

/**
 * The Time Machine's lines of releases, each its groups oldest first. The
 * Mac is one line: OS X ran on into macOS (a new name, not a new platform).
 * Only the Time Machine and the home timeline join them; the data, and
 * every other page, keep the two groups apart.
 */
export const LINES: { id: string; groups: string[] }[] = [
  { id: "iOS", groups: ["iOS"] },
  { id: "mac", groups: ["osx", "mac"] },
];

export interface TimeMachineData {
  /** Oldest first, index = ordinal along the line. */
  builds: OS[];
  stats: BuildStats[];
  /** Each build's group (for its links: pages stay per group). */
  groups: string[];
}

/**
 * The build before `i` that its stats were counted against: the one before,
 * in the same group. Across groups (10.15.7 → 11.0.1) there is none: the
 * groups were never diffed, so that change is unknown, not zero.
 */
export function previousOf(data: TimeMachineData, i: number): number | null {
  return i > 0 && data.groups[i - 1] === data.groups[i] ? i - 1 : null;
}

/** A line's builds (oldest first) and their stats, its groups joined. */
export function useTimeMachineData(line: string) {
  const [data, setData] = useState<TimeMachineData | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setError(false);
    const groups = LINES.find((l) => l.id === line)?.groups ?? [line];
    Promise.all(
      groups.map((group) =>
        createEngine(group)
          .then((engine) => Promise.all([engine.listOS(), engine.getStats()]))
          .then(([builds, stats]) => ({ group, builds, stats })),
      ),
    )
      .then((parts) => {
        if (cancelled) return;
        setData({
          builds: parts.flatMap((p) => p.builds),
          stats: parts.flatMap((p) => p.stats),
          groups: parts.flatMap((p) => p.builds.map(() => p.group)),
        });
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [line]);
  return { data, error };
}

export function majorOf(os: OS) {
  return os.version.split(".")[0];
}

/**
 * The version a build is grouped under in the Time Machine: its major
 * version, except OS X, where every release is 10 and the minor version
 * (10.8, 10.9 ...) is what tells them apart.
 */
export function versionGroup(group: string, os: OS) {
  const [major, minor = "0"] = os.version.split(".");
  return group === "osx" ? `${major}.${minor}` : major;
}

/** Index of the first build of each major version, in order. */
export function majorStarts(builds: OS[]) {
  const starts: number[] = [];
  builds.forEach((os, i) => {
    if (i === 0 || majorOf(os) !== majorOf(builds[i - 1])) starts.push(i);
  });
  return starts;
}

/** The keys page of `os`, optionally filtered. */
export function keysHref(group: string, os: OS, filter?: string) {
  const query = new URLSearchParams({ os: `${group}/${versionTag(os)}` });
  if (filter) query.set("q", filter);
  return `/os/keys?${query.toString()}`;
}

/**
 * The keys page of `os` compared with `previous`, narrowed to the keys
 * added and removed ("Changed only").
 */
export function changesHref(group: string, os: OS, previous: OS) {
  const query = new URLSearchParams({
    os: `${group}/${versionTag(os)}`,
    diff: versionTag(previous),
    changes: "1",
  });
  return `/os/keys?${query.toString()}`;
}

/** The find page for `key` in `os`. */
export function findHref(group: string, os: OS, key: string) {
  const query = new URLSearchParams({
    key,
    os: `${group}/${versionTag(os)}`,
  });
  return `/os/find?${query.toString()}`;
}

/** Compact counts for tiles and tooltips: 1,284 / 12.9K. */
export function compact(n: number) {
  return n < 10_000
    ? n.toLocaleString("en-US")
    : `${(n / 1000).toFixed(1).replace(/\.0$/, "")}K`;
}

/** Props every view gets. */
export interface ViewProps {
  group: string;
  data: TimeMachineData;
  index: number;
  onIndex: (index: number) => void;
}
