"use client";

/**
 * Latest releases' figures (keys, files, change since the previous build),
 * from each platform's stats.json (hundreds of KB: fetched once the page is
 * up), for the very wide directory (directory-tabs.tsx); and the line into
 * the Time Machine shown above the grid on smaller screens.
 */

import { createEngine } from "@/lib/engine";
import type { BuildStats } from "@/lib/engine/types";
import type { OS } from "@/lib/types";
import { ArrowRight, History } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

export interface Figures {
  stats: BuildStats;
  previous: OS | null;
}

/** Newest first, by version number. */
export function byVersionDesc(a: OS, b: OS) {
  const x = a.version.split(".").map(Number);
  const y = b.version.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (y[i] ?? 0) - (x[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/** Each platform's builds' figures, by build, once loaded. */
export function useFigures(groups: string[]) {
  const [figures, setFigures] = useState<Record<string, Figures>>({});
  const key = groups.join(",");
  useEffect(() => {
    let cancelled = false;
    const load = () => {
      for (const group of key.split(",").filter(Boolean)) {
        createEngine(group)
          .then((engine) => Promise.all([engine.listOS(), engine.getStats()]))
          .then(([builds, stats]) => {
            if (cancelled) return;
            const found: Record<string, Figures> = {};
            builds.forEach((os, i) => {
              if (stats[i])
                found[`${group}/${os.build}`] = {
                  stats: stats[i],
                  previous: builds[i - 1] ?? null,
                };
            });
            setFigures((prev) => ({ ...prev, ...found }));
          })
          .catch(() => {});
      }
    };
    // After the page is up: the lists come first.
    const idle =
      window.requestIdleCallback ?? ((fn) => window.setTimeout(fn, 200));
    const handle = idle(load);
    return () => {
      cancelled = true;
      (window.cancelIdleCallback ?? window.clearTimeout)(handle);
    };
  }, [key]);
  return figures;
}

/**
 * Up to very wide screens, above the grid: just the way into the Time
 * Machine. The latest releases need no line of their own: the grid opens
 * on them. (Very wide screens: directory-tabs.tsx.)
 */
export function LatestReleases() {
  return (
    <div className="mx-auto mb-6 max-w-[80rem] sm:mb-8">
      <TimeMachineCard />
    </div>
  );
}

/** The way into the Time Machine, one line in its starfield (about a grid
 * card wide; phones: the full width). */
export function TimeMachineCard() {
  return (
    <Link
      href="/time-machine"
      className="depth-banner group relative flex items-center gap-2.5 overflow-hidden rounded-xl border px-4 py-2.5 text-sm font-medium transition-colors hover:border-primary/50 sm:max-w-xs"
    >
      <span className="depth-stars" aria-hidden="true" />
      <History className="relative h-4 w-4 shrink-0 text-primary" />
      <span className="relative flex-1">Time Machine</span>
      <ArrowRight className="relative h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}
