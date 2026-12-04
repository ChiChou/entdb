"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { BetaBadge } from "@/components/beta-badge";
import {
  type Figures,
  byVersionDesc,
  useFigures,
} from "@/components/latest-releases";
import { ReleaseTimeline, buildKey } from "@/components/release-timeline";
import {
  changesHref,
  compact,
  keysHref,
  majorStarts,
} from "@/components/time-machine/data";
import { LineChart } from "@/components/time-machine/line-chart";
import { Skeleton } from "@/components/ui/skeleton";
import { basePath } from "@/lib/env";
import { navigate } from "@/lib/navigate";
import { versionTag } from "@/lib/os-version";
import type { OS } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface DirectoryLine {
  id: string;
  title: string;
  /** The groups on this line, newest first (macOS, then OS X). */
  sources: { group: string; list: OS[] }[];
}

const STORAGE_KEY = "entdb:directory-line";
/** The URL's record of the chosen line: ?platform=mac. */
const PARAM = "platform";

/** In the panel: this many largest topics (a cloud). */
const TOPICS = 24;

function isTyping(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  return Boolean(
    el &&
      (el.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)),
  );
}

export function DirectoryTabs({
  lines,
  toolbar,
}: {
  lines: DirectoryLine[];
  /** Above the timeline (and panel), as wide as they are together, given
   *  the platform tabs to hold. */
  toolbar?: (tabs: React.ReactNode) => React.ReactNode;
}) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [chosen, setChosen] = useState<string | null>(null);
  // Once mounted (the page is static): the URL's choice (a shared link
  // shows what was shared), else the last one made here.
  const fromUrl = params.get(PARAM);
  useEffect(() => {
    if (fromUrl && lines.some((l) => l.id === fromUrl)) {
      setChosen(fromUrl);
      return;
    }
    try {
      setChosen(localStorage.getItem(STORAGE_KEY));
    } catch {}
  }, [fromUrl, lines]);
  const choose = (id: string) => {
    setChosen(id);
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch {}
    // Mirrored into the URL (?platform=mac; nothing for the first, the
    // default), replacing: switching isn't worth a history entry each.
    const next = new URLSearchParams(window.location.search);
    if (id === lines[0]?.id) next.delete(PARAM);
    else next.set(PARAM, id);
    const query = next.toString();
    if (query === params.toString()) return;
    // usePathname() may include the basePath, which the router re-applies.
    const path =
      basePath && pathname.startsWith(basePath)
        ? pathname.slice(basePath.length)
        : pathname;
    navigate(router, query ? `${path}?${query}` : path, {
      replace: true,
      scroll: false,
    });
  };
  const line = lines.find((l) => l.id === chosen) ?? lines[0];

  // 1, 2 … pick a tab, as in the Time Machine.
  // biome-ignore lint/correctness/useExhaustiveDependencies: choose is stable enough (state setters)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTyping(event.target)) return;
      const next = lines[Number(event.key) - 1];
      if (!next) return;
      event.preventDefault();
      choose(next.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lines]);

  // Every group's figures (a line can span two: macOS, OS X).
  const figures = useFigures(
    lines.flatMap((l) => l.sources.map((s) => s.group)),
  );

  if (!line) return null;
  const head = line.sources[0];
  const latest = head ? [...head.list].sort(byVersionDesc)[0] : undefined;
  // The whole line, oldest first (OS X, then macOS), for the growth chart.
  const all = [...line.sources]
    .reverse()
    .flatMap((s) => [...s.list].reverse().map((os) => ({ group: s.group, os })))
    .sort((a, b) => byVersionDesc(b.os, a.os));

  // The tabs: in the header (sticky: the timeline is taller than the
  // window), centred with the filter; compact,
  // like the header's other toggles, each line's build count its tooltip.
  // The tabs, handed to the toolbar (with the other ways of seeing the
  // list) rather than taking a row of their own.
  const tabs = (
    <div
      role="tablist"
      aria-label="Platform"
      className="inline-flex h-9 shrink-0 items-stretch rounded-lg border border-border bg-muted/30 p-[3px]"
    >
      {lines.map((l, n) => {
        const active = l === line;
        const count = l.sources.reduce((sum, s) => sum + s.list.length, 0);
        return (
          <button
            key={l.id}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={`timeline-${l.id}`}
            aria-keyshortcuts={String(n + 1)}
            title={`${count} builds (${n + 1})`}
            onClick={() => choose(l.id)}
            className={cn(
              // Equal widths: the group never resizes (AGENTS.md).
              "flex w-[4.5rem] items-center justify-center rounded-md text-sm transition-colors",
              active
                ? "bg-background font-medium text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {l.title}
          </button>
        );
      })}
    </div>
  );

  // Then the timeline, and beside it the latest release (the panel takes
  // more of the width on very large screens).
  return (
    <>
      {/* Timeline (and on very wide screens the panel) centred, each its
          own width: the timeline as wide as the widest row of either line
          (switching lines moves nothing; no empty stretch where a line's
          rows are short; narrower screens: their width), the panel fixed. Widths are the timeline's own
          (release-timeline.tsx): a build 6.5rem + 0.25rem gap, the axis
          6.5rem + 1.5rem gap; a size up from 2400px. */}
      <div className="grid grid-cols-1 items-start min-[1800px]:grid-cols-[minmax(0,1fr)_26rem] min-[1800px]:gap-x-10 min-[2400px]:grid-cols-[minmax(0,1fr)_40rem] min-[2400px]:gap-x-16">
        {toolbar?.(tabs)}
        <section
          id={`timeline-${line.id}`}
          role="tabpanel"
          aria-label={line.title}
          // The frame's width for it (oslist.tsx).
          className="w-[var(--tw)] max-w-full"
        >
          <ReleaseTimeline
            key={line.id}
            title={line.title}
            sources={line.sources}
            renderCard={(group, os) => (
              <BuildCard
                group={group}
                os={os}
                figures={figures[buildKey(group, os)]}
              />
            )}
          />
        </section>
        {/* Always the latest release (what most visits want), and how the
          line grew; any other build: its card, beside it in the line. */}
        {head && latest && (
          <BuildPanel
            group={head.group}
            os={latest}
            figures={figures[buildKey(head.group, latest)]}
          >
            <Growth all={all} figures={figures} />
          </BuildPanel>
        )}
      </div>
    </>
  );
}

/**
 * The line's latest release, always (it doesn't follow the pointer): its
 * figures (each a link; what changed is behind "+N −M"), then what's
 * passed in (the line's growth), then its largest topics.
 *
 * Quiet on purpose, next to a busy timeline: no box and no divider (the
 * timeline's axis, just left of it, is the border), no boxed figures or
 * buttons, one left edge for every section, and a measure (max width) so a
 * very wide screen doesn't stretch it.
 */
function BuildPanel({
  group,
  os,
  figures,
  children,
}: {
  group: string;
  os: OS;
  figures?: Figures;
  children?: React.ReactNode;
}) {
  const codename = os.name.endsWith(os.version)
    ? null
    : os.name.replace(/\s*[\d.]+$/, "");
  const tag = encodeURIComponent(`${group}/${versionTag(os)}`);
  const stats = figures?.stats;
  const previous = figures?.previous ?? null;
  const largest = stats?.topics[0]?.[1] ?? 1;

  return (
    <aside
      aria-live="polite"
      // Very wide screens only: below, there's no room beside the timeline
      // (and no hover to bring other builds into it). Kept in view while
      // the timeline scrolls only where the window is tall enough for all
      // of it (under 600px, plus the header); in a shorter window it scrolls
      // with the page: never a scroll bar of its own.
      className="hidden min-[1800px]:block [@media(min-height:760px)]:sticky [@media(min-height:760px)]:top-20"
    >
      <div className="max-w-[40rem] space-y-7 min-[2400px]:max-w-none">
        {/* One line: the build is right beside, outlined in the timeline;
            this only names it (for one hovered far down the line). */}
        <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-muted-foreground">
          <span>Latest release</span>
          <h2 className="flex items-center gap-1.5 text-base font-semibold text-foreground tabular-nums">
            {os.version}
            {os.beta && <BetaBadge />}
          </h2>
          {codename && <span>{codename}</span>}
          <span className="font-mono text-xs">{os.build}</span>
        </header>

        {/* The figures are the ways in: each opens what it counts. */}
        <div className="flex gap-10">
          <Figure
            label="keys"
            href={keysHref(group, os)}
            value={stats && compact(stats.keys)}
          />
          <Figure
            label="files"
            href={`/os/files?os=${tag}`}
            value={stats && compact(stats.binaries)}
          />
          {(!stats || previous) && (
            <Figure
              label={previous ? `since ${previous.version}` : "change"}
              href={previous ? changesHref(group, os, previous) : undefined}
              value={
                stats && (
                  <>
                    <span className="text-emerald-600 dark:text-emerald-400">
                      +{stats.added.length}
                    </span>{" "}
                    <span className="text-red-600 dark:text-red-400">
                      −{stats.removed.length}
                    </span>
                  </>
                )
              }
            />
          )}
        </div>

        {/* The line's growth, then this release's topics. */}
        {children}

        {stats && stats.topics.length > 0 && (
          <section>
            <SectionTitle>Largest topics</SectionTitle>
            {/* A cloud: each topic sized by its keys (the largest lead,
                in order), each opening the keys filtered by it. */}
            <ul className="flex max-w-[40rem] flex-wrap items-baseline gap-x-3 gap-y-1 leading-tight">
              {stats.topics.slice(0, TOPICS).map(([topic, count]) => {
                // Area-like: size by the square root of the share.
                const t = Math.sqrt(count / largest);
                return (
                  <li key={topic}>
                    <Link
                      href={keysHref(group, os, topic)}
                      title={`${count} keys`}
                      className={cn(
                        "font-mono transition-colors hover:text-primary hover:underline",
                        t > 0.6
                          ? "text-foreground"
                          : t > 0.35
                            ? "text-foreground/80"
                            : "text-muted-foreground",
                      )}
                      style={{ fontSize: `${0.75 + t * 0.875}rem` }}
                    >
                      {topic}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </aside>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="mb-2.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
      {children}
    </h3>
  );
}

/** A figure: the number large, what it counts small, beside it. */
function Figure({
  label,
  value,
  href,
  small,
}: {
  label: string;
  value?: React.ReactNode;
  /** What it counts: the figure is a link there. */
  href?: string;
  /** In a card: a size down. */
  small?: boolean;
}) {
  const body = (
    <>
      <span
        className={cn(
          "block font-semibold tabular-nums",
          small ? "text-base" : "text-2xl",
        )}
      >
        {value === undefined ? (
          <Skeleton className={small ? "h-5 w-12" : "h-7 w-16"} />
        ) : (
          <span className="animate-in fade-in duration-300">{value}</span>
        )}
      </span>
      <span className="block text-xs text-muted-foreground underline-offset-2 group-hover:text-foreground group-hover:underline">
        {label}
      </span>
    </>
  );
  return href ? (
    <Link href={href} className="group min-w-0">
      {body}
    </Link>
  ) : (
    <div className="min-w-0">{body}</div>
  );
}

/**
 * A build's card, opened beside it in the timeline: who it is, and its
 * figures, each a link to what it counts.
 */
function BuildCard({
  group,
  os,
  figures,
}: {
  group: string;
  os: OS;
  figures?: Figures;
}) {
  const codename = os.name.endsWith(os.version)
    ? null
    : os.name.replace(/\s*[\d.]+$/, "");
  const tag = encodeURIComponent(`${group}/${versionTag(os)}`);
  const stats = figures?.stats;
  const previous = figures?.previous ?? null;
  return (
    <div className="rounded-xl border border-border bg-popover p-4 text-left shadow-xl">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="flex items-center gap-1.5 text-lg font-semibold tabular-nums">
          {os.version}
          {os.beta && <BetaBadge />}
        </span>
        <span className="font-mono text-xs text-muted-foreground">
          {os.build}
        </span>
      </div>
      {codename && (
        <div className="text-xs text-muted-foreground">{codename}</div>
      )}
      <div className="mt-3 flex gap-6">
        <Figure
          small
          label="keys"
          href={keysHref(group, os)}
          value={stats && compact(stats.keys)}
        />
        <Figure
          small
          label="files"
          href={`/os/files?os=${tag}`}
          value={stats && compact(stats.binaries)}
        />
        {(!stats || previous) && (
          <Figure
            small
            label={previous ? `since ${previous.version}` : "change"}
            href={previous ? changesHref(group, os, previous) : undefined}
            value={
              stats && (
                <>
                  <span className="text-emerald-600 dark:text-emerald-400">
                    +{stats.added.length}
                  </span>{" "}
                  <span className="text-red-600 dark:text-red-400">
                    −{stats.removed.length}
                  </span>
                </>
              )
            }
          />
        )}
      </div>
    </div>
  );
}

/** How the line grew: its keys at every release, the latest marked. */
function Growth({
  all,
  figures,
}: {
  /** The line's builds, oldest first. */
  all: { group: string; os: OS }[];
  figures: Record<string, Figures>;
}) {
  const values = all.map(({ group, os }) => figures[buildKey(group, os)]);
  if (all.length < 2) return null;
  const builds = all.map((b) => b.os);
  return (
    <section>
      <SectionTitle>Keys, every release</SectionTitle>
      {values.every(Boolean) ? (
        <div className="max-w-[40rem]">
          <LineChart
            title=""
            values={values.map((f) => f?.stats.keys ?? 0)}
            builds={builds}
            ticks={majorStarts(builds)}
            index={builds.length - 1}
            height={140}
          />
        </div>
      ) : (
        <Skeleton className="h-[140px] max-w-[40rem]" />
      )}
    </section>
  );
}
