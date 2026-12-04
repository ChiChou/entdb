"use client";

/**
 * The release directory as a timeline, for very wide screens: one per
 * line of releases (iOS; the Mac, OS X running on into macOS: a new name,
 * not a new line), its versions as stops down a vertical line on the right
 * (the axis), newest at the top (where most visits go, as in a changelog),
 * and each one's builds as leaves in a row before it, oldest to newest (the
 * natural order), set against the axis: every version's newest build ends
 * its row, in one column next to the line, the most outstanding (and, on
 * the home page, beside the detail panel).
 *
 * Vertical on purpose: nothing here scrolls sideways (see AGENTS.md: a
 * sideways swipe can navigate the browser back or forward instead).
 */

import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { BetaBadge } from "@/components/beta-badge";
import { keysHref } from "@/components/time-machine/data";
import type { OS } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Version order, oldest first. */
function byVersion(a: OS, b: OS) {
  const x = a.version.split(".").map(Number);
  const y = b.version.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/** A stop: majors, except OS X, where 10.x (the minor) is the release. */
function stopOf(group: string, os: OS) {
  const [major, minor = "0"] = os.version.split(".");
  return group === "osx" ? `${major}.${minor}` : major;
}

interface Stop {
  /** The group its builds are in (for their links). */
  group: string;
  label: string;
  /** The release's name beyond the number, without the platform (Sonoma). */
  name: string | null;
  /** Oldest first. */
  builds: OS[];
}

/** Stops newest first, each one's builds oldest first. */
function stopsOf(group: string, list: OS[]): Stop[] {
  const stops: Stop[] = [];
  for (const os of [...list].sort(byVersion)) {
    const label = stopOf(group, os);
    const last = stops.at(-1);
    if (last && last.label === label) last.builds.push(os);
    else
      stops.push({
        group,
        label,
        name: os.name.endsWith(os.version)
          ? null
          : os.name
              .replace(/\s*[\d.]+$/, "")
              .replace(/^(Mac OS X|OS X|macOS)\s+/, ""),
        builds: [os],
      });
  }
  return stops.reverse();
}

/** The most builds any version of these lines has (the widest row). */
export function widestRow(lines: { group: string; list: OS[] }[][]) {
  return Math.max(
    1,
    ...lines.flatMap((sources) =>
      sources.flatMap(({ group, list }) =>
        stopsOf(group, list).map((stop) => stop.builds.length),
      ),
    ),
  );
}

/**
 * How long the pointer must rest on a build before its card opens: longer
 * than crossing a build on the way somewhere (tens of ms), short enough to
 * feel immediate when you stop on one.
 */
const HOVER_INTENT_MS = 200;
/** Leaving a build (or its card): a moment's grace before the card closes. */
const HOVER_GRACE_MS = 120;
/** Room the card needs below its build; with less, it opens above. */
const CARD_ROOM_PX = 240;

/** A build's identity across groups: "group/build". */
export function buildKey(group: string, os: OS) {
  return `${group}/${os.build}`;
}

export function ReleaseTimeline({
  title,
  sources,
  renderCard,
}: {
  title: string;
  /** The groups on this line, newest first (macOS, then OS X). */
  sources: { group: string; list: OS[] }[];
  /**
   * A build's card, opened beside it: when the pointer rests on the build
   * (HOVER_INTENT_MS, so crossing builds on the way somewhere opens none),
   * or when it has keyboard focus. The card is part of its build: moving
   * onto it keeps it open.
   */
  renderCard?: (group: string, os: OS) => ReactNode;
}) {
  const stops = sources.flatMap(({ group, list }) => stopsOf(group, list));
  const [open, setOpen] = useState<{ key: string; above: boolean } | null>(
    null,
  );
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const show = (key: string, el: HTMLElement, delay: number) => {
    window.clearTimeout(timer.current);
    const place = () => {
      const below = window.innerHeight - el.getBoundingClientRect().bottom;
      setOpen({ key, above: below < CARD_ROOM_PX });
    };
    if (delay) timer.current = window.setTimeout(place, delay);
    else place();
  };
  const hide = (key: string, delay: number) => {
    window.clearTimeout(timer.current);
    const close = () =>
      setOpen((prev) => (prev && prev.key === key ? null : prev));
    if (delay) timer.current = window.setTimeout(close, delay);
    else close();
  };
  // One Tab stop for the whole timeline (arrows move within it): the
  // latest release.
  const newest = stops[0]?.builds.at(-1);
  const tabStop = stops[0] && newest ? buildKey(stops[0].group, newest) : "";
  return (
    <ol
      aria-label={`${title} releases, newest first`}
      // Keyboard: ←/→ older/newer within a version and ↑/↓ between versions
      // (by position: the page's arrow navigation); Home the latest
      // release, End the oldest build.
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.preventDefault();
          setOpen(null);
          return;
        }
        if (event.key !== "Home" && event.key !== "End") return;
        if (event.metaKey || event.ctrlKey || event.altKey) return;
        const items = [
          ...event.currentTarget.querySelectorAll<HTMLElement>(
            "a[data-nav-item]",
          ),
        ];
        // Each row lists its builds newest first (laid right to left),
        // newest version first: the latest is the first row's first; the
        // oldest, the last row's last.
        const rows = [...event.currentTarget.querySelectorAll("ul")];
        const target =
          event.key === "Home"
            ? rows[0]?.querySelector<HTMLElement>("li:first-child a")
            : rows.at(-1)?.querySelector<HTMLElement>("li:last-child a");
        if (!target || items.length === 0) return;
        event.preventDefault();
        target.focus();
        target.scrollIntoView({ block: "nearest" });
      }}
    >
      {stops.map((stop, i) => (
        <li
          key={`${stop.group}/${stop.label}`}
          // The axis on the right: builds (flush right), then the line and
          // its dot, then the version. Very large screens: a size up.
          className="relative grid grid-cols-[minmax(0,1fr)_6.5rem] gap-x-6 pb-3 min-[2400px]:grid-cols-[minmax(0,1fr)_8rem] min-[2400px]:pb-4"
        >
          {/* The line through the dots, a stretch per stop: from the first
              dot, to the last; down the axis column's left edge. */}
          <span
            aria-hidden="true"
            className={cn(
              "absolute right-[calc(6.5rem-6px)] w-px bg-border min-[2400px]:right-[calc(8rem-6px)]",
              i === 0 ? "top-4" : "top-0",
              i === stops.length - 1 ? "h-4" : "bottom-0",
            )}
          />
          <div className="col-start-2 row-start-1 flex items-start gap-2.5 pt-1.5">
            <span
              aria-hidden="true"
              className={cn(
                "relative z-10 mt-1 h-[11px] w-[11px] shrink-0 rounded-full border-2",
                i === 0
                  ? "border-primary bg-primary"
                  : "border-muted-foreground/60 bg-background",
              )}
            />
            <div className="min-w-0">
              <div className="text-base leading-6 font-semibold tabular-nums min-[2400px]:text-lg">
                {stop.label}
              </div>
              {stop.name && (
                <div className="truncate text-xs text-muted-foreground min-[2400px]:text-sm">
                  {stop.name}
                </div>
              )}
            </div>
          </div>
          <ul
            // Filled from the newest end: newest first, laid right to left
            // (row-reverse), lines stacking upwards (wrap-reverse). So the
            // whole version reads like text, oldest to newest, left to right
            // and top to bottom, ending with the newest, bottom right; every
            // line is full but the first, whose gap is at the oldest end
            // (top left).
            className="col-start-1 row-start-1 flex flex-row-reverse flex-wrap-reverse gap-1 min-[2400px]:gap-1.5"
          >
            {[...stop.builds].reverse().map((os, j) => {
              // The newest build of each version stands out, first (bottom
              // right): down the line, the eye runs along them (the releases
              // most visits want).
              const latest = j === 0;
              const key = buildKey(stop.group, os);
              const card = open?.key === key && renderCard;
              return (
                <li
                  key={os.build}
                  className="relative w-[6.5rem] min-[2400px]:w-[8.5rem]"
                  onMouseEnter={(event) =>
                    show(key, event.currentTarget, HOVER_INTENT_MS)
                  }
                  onMouseLeave={() => hide(key, HOVER_GRACE_MS)}
                  onFocus={(event) => {
                    // Focus on the build (not its card's links): at once.
                    if (event.target === event.currentTarget.firstChild)
                      show(key, event.currentTarget, 0);
                  }}
                  onBlur={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget))
                      hide(key, 0);
                  }}
                >
                  <Link
                    data-nav-item
                    href={keysHref(stop.group, os)}
                    tabIndex={key === tabStop ? 0 : -1}
                    aria-expanded={renderCard ? Boolean(card) : undefined}
                    className={cn(
                      "block rounded-md border px-2 py-1 transition-colors hover:bg-accent/60 min-[2400px]:px-2.5 min-[2400px]:py-1.5",
                      card && "bg-accent/60 text-foreground",
                      latest
                        ? os.beta
                          ? "border-amber-400/50 bg-amber-400/5 hover:border-amber-500/70 dark:border-amber-500/40"
                          : "border-border bg-muted/40 hover:border-foreground/20"
                        : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {/* Two lines: the version, its build under it. */}
                    <span
                      className={cn(
                        "flex items-center gap-1.5 text-sm tabular-nums min-[2400px]:text-base",
                        latest
                          ? "font-semibold text-foreground"
                          : "font-medium",
                      )}
                    >
                      {os.version}
                      {os.beta && <BetaBadge />}
                    </span>
                    <span className="block truncate font-mono text-[11px] text-muted-foreground min-[2400px]:text-xs">
                      {os.build}
                    </span>
                  </Link>
                  {card && (
                    // Beside its build, extending left (away from the axis
                    // and the column on the right); above it near the
                    // bottom of the window.
                    <div
                      className={cn(
                        "absolute right-0 z-40 w-72 animate-in fade-in duration-150",
                        open?.above ? "bottom-full pb-1.5" : "top-full pt-1.5",
                      )}
                    >
                      {card(stop.group, os)}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ol>
  );
}
