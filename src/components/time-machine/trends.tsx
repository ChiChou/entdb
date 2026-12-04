"use client";

/**
 * Trends: the selected release in context, sized to fit the window
 * without scrolling; the panel takes its height from this content, and in a
 * tall window the charts grow so the panel still reaches down it.
 *
 * - Its figures: keys, files (binaries with entitlements), change.
 * - Keys and files over every release: two single-series charts (different
 *   scales, so never one dual-axis chart); clicking picks a release.
 * - Its largest topics as bars, with the change since the previous
 *   release; each opens the keys page filtered by it. As many rows as fit.
 */

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import { cn } from "@/lib/utils";

import {
  type ViewProps,
  compact,
  keysHref,
  majorStarts,
  previousOf,
} from "./data";
import { Delta } from "./delta";
import { LineChart } from "./line-chart";

const TOPIC_ROW_H = 26;
const MAX_TOPICS = 12;
/** Chart height: this, growing with tall windows up to CHART_MAX_H. */
const CHART_H = 120;
const CHART_MAX_H = 240;
/** The window height at which the charts start to grow. */
const CHART_GROW_FROM = 860;
/** Below the topic list: the panel body's padding and the window margin. */
const PANEL_BOTTOM = 16 + 24;
const PHONE_TOGGLES_H = 76;

export function Trends({ data, index, onIndex }: ViewProps) {
  const { builds, stats } = data;
  const group = data.groups[index];
  const current = stats[index];
  // Counted against the build before, in the same group (none across the
  // OS X → macOS line: that change is unknown).
  const before = previousOf(data, index);
  const previous = before === null ? null : stats[before];

  const ticks = useMemo(() => {
    // Thin the major labels so they don't collide in a narrow panel.
    const starts = majorStarts(builds);
    const step = Math.ceil(starts.length / 6);
    return starts.filter((_, i) => i % step === 0);
  }, [builds]);

  // The panel fits its content, up to the window: as many topic rows as
  // the window has room for below the charts.
  const list = useRef<HTMLOListElement>(null);
  const [rows, setRows] = useState(8);
  // Tall windows: the charts take the height the topic list can't use (it
  // stops at MAX_TOPICS), so the panel reaches down the window.
  const [chartH, setChartH] = useState(CHART_H);
  useEffect(() => {
    const measure = () =>
      setChartH(
        Math.round(
          Math.min(
            CHART_MAX_H,
            Math.max(
              CHART_H,
              CHART_H + (window.innerHeight - CHART_GROW_FROM) / 2,
            ),
          ),
        ),
      );
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  // Re-measured once the charts settle on their height, which moves the list.
  // biome-ignore lint/correctness/useExhaustiveDependencies: chartH moves the list
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const measure = () => {
      const room =
        window.innerHeight -
        PANEL_BOTTOM -
        // Phones: the panel toggles sit below the sheet.
        (window.innerWidth < 640 ? PHONE_TOGGLES_H : 0) -
        el.getBoundingClientRect().top;
      setRows(
        Math.max(1, Math.min(MAX_TOPICS, Math.floor(room / TOPIC_ROW_H))),
      );
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [chartH]);

  const topics = useMemo(() => {
    const before = new Map(previous?.topics ?? []);
    return current.topics.slice(0, rows).map(([topic, count]) => ({
      topic,
      count,
      change: previous ? count - (before.get(topic) ?? 0) : null,
    }));
  }, [current, previous, rows]);
  const largest = topics[0]?.count ?? 1;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-2">
        <Figure label="Keys" value={compact(current.keys)} />
        <Figure label="Files" value={compact(current.binaries)} />
        <Figure
          label={before !== null ? `Since ${builds[before].version}` : "Change"}
          value={
            previous ? (
              <Delta
                added={current.added.length}
                removed={current.removed.length}
              />
            ) : (
              "—"
            )
          }
        />
      </div>

      <LineChart
        title="Keys, every release"
        values={stats.map((s) => s.keys)}
        builds={builds}
        ticks={ticks}
        index={index}
        onIndex={onIndex}
        height={chartH}
      />
      <LineChart
        title="Files, every release"
        values={stats.map((s) => s.binaries)}
        builds={builds}
        ticks={ticks}
        index={index}
        onIndex={onIndex}
        height={chartH}
      />

      <section>
        <h3 className="mb-1.5 flex items-baseline justify-between text-sm font-medium">
          Largest topics
          {previous && (
            <span className="text-xs font-normal text-muted-foreground">
              change since {before !== null && builds[before].version}
            </span>
          )}
        </h3>
        <ol ref={list}>
          {topics.map(({ topic, count, change }) => (
            <li key={topic} style={{ height: TOPIC_ROW_H }}>
              <Link
                href={keysHref(group, builds[index], topic)}
                className="group grid h-full grid-cols-[6.5rem_1fr_3rem_2.5rem] items-center gap-2 rounded px-1 text-xs hover:bg-accent"
                title={`${count} keys with ${topic} in ${builds[index].version}: open them`}
              >
                <span className="truncate font-mono text-muted-foreground group-hover:text-foreground">
                  {topic}
                </span>
                <span className="h-2 rounded-full bg-muted">
                  <span
                    className="block h-full rounded-full bg-[var(--viz-1)]"
                    style={{ width: `${(count / largest) * 100}%` }}
                  />
                </span>
                <span className="text-right tabular-nums">
                  {compact(count)}
                </span>
                <span
                  className={cn(
                    "text-right tabular-nums",
                    change === null || change === 0
                      ? "text-muted-foreground"
                      : change > 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-red-600 dark:text-red-400",
                  )}
                >
                  {change === null
                    ? ""
                    : change > 0
                      ? `+${change}`
                      : change < 0
                        ? `−${-change}`
                        : "0"}
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function Figure({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-border/60 px-2.5 py-1.5">
      <div className="truncate text-[11px] text-muted-foreground">{label}</div>
      <div className="text-lg font-semibold tabular-nums">{value}</div>
    </div>
  );
}
