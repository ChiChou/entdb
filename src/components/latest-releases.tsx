"use client";

/**
 * The top of the home page: each live platform's latest release, the way
 * most visits go, with its figures and the ways into it; and the Time
 * Machine. Not OS X: it ended at 10.15.7, its latest will never change.
 *
 * Three across on wide screens, two below. Phones: no latest cards (the
 * grid right below opens on those very releases) and the Time Machine a
 * single line, so the directory starts on the first screen.
 *
 * The cards render from the release lists the page already has. The
 * figures (keys, files, change since the previous release) come from each
 * platform's stats.json, hundreds of KB: fetched after the page is up, and
 * faded in.
 */

import { ArrowRight, History } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { BetaBadge } from "@/components/beta-badge";
import { compact, keysHref } from "@/components/time-machine/data";
import { Skeleton } from "@/components/ui/skeleton";
import { createEngine } from "@/lib/engine";
import type { BuildStats } from "@/lib/engine/types";
import { versionTag } from "@/lib/os-version";
import type { Group, OS } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface Figures {
  stats: BuildStats;
  previous: OS | null;
}

const PLATFORM_NAMES: Record<string, string> = {
  iOS: "iOS",
  mac: "macOS",
  osx: "OS X",
};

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

/** Platforms that are over: no "latest" for them. */
const RETIRED = new Set(["osx"]);

export function LatestReleases({ groups }: { groups: Group[] }) {
  const live = groups.filter((g) => !RETIRED.has(g.name));
  const figures = useFigures(live.map((g) => g.name));
  return (
    <div className="mx-auto mb-6 grid max-w-[80rem] gap-3 sm:mb-8 md:grid-cols-2 xl:grid-cols-3">
      {live.map((group) => {
        const newest = [...group.list].sort(byVersionDesc);
        const latest = newest[0];
        if (!latest) return null;
        const stable = latest.beta ? newest.find((os) => !os.beta) : undefined;
        return (
          <LatestCard
            key={group.name}
            group={group.name}
            os={latest}
            stable={stable}
            figures={figures[`${group.name}/${latest.build}`]}
          />
        );
      })}
      <TimeMachineCard />
    </div>
  );
}

export function LatestCard({
  group,
  os,
  stable,
  figures,
}: {
  group: string;
  os: OS;
  stable?: OS;
  figures?: Figures;
}) {
  const platform = PLATFORM_NAMES[group] ?? group;
  const codename = os.name.endsWith(os.version) ? null : os.name;
  const tag = encodeURIComponent(`${group}/${versionTag(os)}`);
  return (
    <article
      className={cn(
        // Phones: not shown (see above).
        "group relative hidden flex-col rounded-xl border p-5 transition-colors hover:bg-accent/40 sm:flex",
        os.beta
          ? "border-amber-400/50 hover:border-amber-500/70 dark:border-amber-500/40"
          : "hover:border-foreground/20",
      )}
    >
      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        Latest {platform}
      </div>
      <h2 className="mt-1 flex items-center gap-2">
        {/* The whole card opens its keys; the links below sit above it. */}
        <Link
          data-nav-item
          href={keysHref(group, os)}
          className="text-3xl font-semibold tabular-nums after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none"
        >
          {os.version}
        </Link>
        {os.beta && <BetaBadge />}
      </h2>
      <div className="mt-0.5 flex min-w-0 items-baseline gap-2 text-sm text-muted-foreground">
        {codename && (
          <span className="truncate text-foreground/80">{codename}</span>
        )}
        <span className="shrink-0 font-mono text-xs">{os.build}</span>
      </div>

      <dl className="mt-4 hidden grid-cols-3 gap-2 text-sm sm:grid">
        <Figure label="Keys" value={figures && compact(figures.stats.keys)} />
        <Figure
          label="Files"
          value={figures && compact(figures.stats.binaries)}
        />
        <Figure
          label={
            figures?.previous ? `Since ${figures.previous.version}` : "Change"
          }
          value={
            figures &&
            (figures.previous ? (
              <span>
                <span className="text-emerald-600 dark:text-emerald-400">
                  +{figures.stats.added.length}
                </span>{" "}
                <span className="text-red-600 dark:text-red-400">
                  −{figures.stats.removed.length}
                </span>
              </span>
            ) : (
              "—"
            ))
          }
        />
      </dl>

      <div className="relative z-10 mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <Link
          href={keysHref(group, os)}
          className="font-medium text-primary hover:underline"
        >
          Keys
        </Link>
        <Link
          href={`/os/files?os=${tag}`}
          className="text-muted-foreground hover:text-foreground hover:underline"
        >
          Files
        </Link>
        {stable && (
          <Link
            href={keysHref(group, stable)}
            className="ml-auto text-muted-foreground hover:text-foreground hover:underline"
          >
            Stable: {stable.version}
          </Link>
        )}
      </div>
    </article>
  );
}

function Figure({ label, value }: { label: string; value?: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-xs text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">
        {value === undefined ? (
          <Skeleton className="mt-1 h-5 w-14" />
        ) : (
          <span className="animate-in fade-in duration-300">{value}</span>
        )}
      </dd>
    </div>
  );
}

/** The way into the Time Machine (a full-screen journey), in its starfield. */
export function TimeMachineCard({ className }: { className?: string } = {}) {
  return (
    <Link
      href="/time-machine"
      className={cn(
        // Phones: one line (icon, name, arrow); larger: a card.
        "depth-banner group relative flex items-center gap-3 overflow-hidden rounded-xl border px-4 py-3 transition-colors hover:border-primary/50 sm:flex-col sm:items-start sm:gap-0 sm:p-5",
        className ?? "md:col-span-2 xl:col-span-1",
      )}
    >
      <span className="depth-stars" aria-hidden="true" />
      <History className="relative h-5 w-5 shrink-0 text-primary sm:h-6 sm:w-6" />
      <span className="relative block flex-1 font-semibold sm:mt-3 sm:flex-none sm:text-lg">
        Time Machine
      </span>
      <span className="relative mt-1 hidden flex-1 text-sm text-muted-foreground sm:block">
        Travel through every release in 3D: what each one added and removed, and
        how the platforms grew.
      </span>
      <span className="relative inline-flex items-center gap-1 text-sm font-medium text-primary sm:mt-4">
        <span className="hidden sm:inline">Start</span>
        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
      </span>
    </Link>
  );
}
