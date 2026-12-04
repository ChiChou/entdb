"use client";

/**
 * Latest releases' figures (keys, files, change since the previous build),
 * from each platform's stats.json (hundreds of KB: fetched once the page is
 * up), for the directory's panel and build cards (directory-tabs.tsx).
 */

import { createEngine } from "@/lib/engine";
import type { BuildStats } from "@/lib/engine/types";
import type { OS } from "@/lib/types";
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
