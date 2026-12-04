"use client";

/**
 * One series over the releases: a 2px line with a 10% area wash, hairline
 * gridlines, a crosshair that snaps to the nearest release with a tooltip,
 * and a marker on the current release. Clicking picks a release, dragging
 * scrubs through them (sideways only on touch: the panel still scrolls). Single
 * series, so no legend: the title names it.
 */

import { useLayoutEffect, useRef, useState } from "react";

import type { OS } from "@/lib/types";

import { cn } from "@/lib/utils";

import { compact } from "./data";

const PAD = { top: 12, right: 12, bottom: 22, left: 44 };

function niceMax(max: number) {
  if (max <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(max));
  for (const step of [1, 2, 2.5, 5, 10]) {
    if (step * magnitude >= max) return step * magnitude;
  }
  return 10 * magnitude;
}

export function LineChart({
  title,
  values,
  builds,
  ticks,
  index,
  onIndex,
  height = 180,
}: {
  title: string;
  values: number[];
  builds: OS[];
  /** Release indexes to label on the x axis (first of each major). */
  ticks: number[];
  index: number;
  /** Picking a release (click, drag, ←/→). Omitted: display only. */
  onIndex?: (index: number) => void;
  height?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const pad = PAD;
  const n = values.length;
  const max = niceMax(Math.max(...values, 0));
  const plotW = Math.max(1, width - pad.left - pad.right);
  const plotH = height - pad.top - pad.bottom;
  const x = (i: number) => pad.left + (n > 1 ? (i / (n - 1)) * plotW : 0);
  const y = (v: number) => pad.top + plotH - (v / max) * plotH;

  const line = values
    .map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`)
    .join("");
  const area = `${line}L${x(n - 1)},${y(0)}L${x(0)},${y(0)}Z`;
  const gridValues = [0, max / 2, max];

  const [hover, setHover] = useState<number | null>(null);
  const pick = (clientX: number) => {
    const rect = box.current?.getBoundingClientRect();
    if (!rect || n === 0) return null;
    const ratio = (clientX - rect.left - pad.left) / plotW;
    return Math.min(n - 1, Math.max(0, Math.round(ratio * (n - 1))));
  };
  const shown = hover ?? null;
  // A press picks; moving while pressed keeps picking, release by release.
  const dragging = useRef(false);
  const picked = useRef<number | null>(null);
  const pickAt = (clientX: number) => {
    const i = pick(clientX);
    if (i === null || i === picked.current) return;
    picked.current = i;
    onIndex?.(i);
  };

  return (
    <figure className="min-w-0">
      <figcaption className="mb-1 flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">{title}</span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {compact(values[index] ?? 0)} in {builds[index]?.version}
        </span>
      </figcaption>
      <div
        ref={box}
        className={cn(
          "relative touch-pan-y select-none",
          onIndex && "cursor-pointer",
        )}
        onPointerDown={(event) => {
          if (event.button !== 0 || !onIndex) return;
          dragging.current = true;
          picked.current = null;
          event.currentTarget.setPointerCapture(event.pointerId);
          pickAt(event.clientX);
        }}
        onPointerMove={(event) => {
          setHover(pick(event.clientX));
          if (dragging.current) pickAt(event.clientX);
        }}
        onPointerUp={() => {
          dragging.current = false;
        }}
        onPointerCancel={() => {
          dragging.current = false;
          setHover(null);
        }}
        onPointerLeave={() => {
          if (!dragging.current) setHover(null);
        }}
        onKeyDown={(event) => {
          if (!onIndex) return;
          if (event.key === "ArrowLeft") onIndex(Math.max(0, index - 1));
          else if (event.key === "ArrowRight")
            onIndex(Math.min(n - 1, index + 1));
          else return;
          event.preventDefault();
        }}
        tabIndex={onIndex ? 0 : undefined}
        role="img"
        aria-label={`${title}: ${compact(values[index] ?? 0)} in ${builds[index]?.version}.${onIndex ? " Arrow keys change release." : ""}`}
      >
        <svg
          width={width}
          height={height}
          className="block overflow-visible"
          aria-hidden="true"
        >
          {gridValues.map((v) => (
            <g key={v}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={y(v)}
                y2={y(v)}
                className="stroke-border"
                strokeWidth={1}
              />
              <text
                x={pad.left - 6}
                y={y(v)}
                dy="0.32em"
                textAnchor="end"
                className="fill-muted-foreground text-[10px] tabular-nums"
              >
                {compact(v)}
              </text>
            </g>
          ))}
          {ticks.map((t) => (
            <text
              key={t}
              x={x(t)}
              y={height - 6}
              textAnchor="middle"
              className="fill-muted-foreground text-[10px] tabular-nums"
            >
              {builds[t].version.split(".")[0]}
            </text>
          ))}
          <path d={area} fill="var(--viz-1)" fillOpacity={0.1} />
          <path
            d={line}
            fill="none"
            stroke="var(--viz-1)"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {shown !== null && (
            <line
              x1={x(shown)}
              x2={x(shown)}
              y1={pad.top}
              y2={pad.top + plotH}
              className="stroke-muted-foreground"
              strokeWidth={1}
            />
          )}
          <circle
            cx={x(index)}
            cy={y(values[index] ?? 0)}
            r={4}
            fill="var(--viz-1)"
            className="stroke-background"
            strokeWidth={2}
          />
        </svg>
        {shown !== null && (
          <div
            // Inside the chart: centred on the point, but against the
            // edge near either end (sticking out, it made a scrolling
            // container around the chart scroll sideways).
            className={cn(
              "pointer-events-none absolute top-0 z-10 rounded-md border bg-popover px-2 py-1 text-xs shadow-sm whitespace-nowrap",
              x(shown) < width * 0.2
                ? "translate-x-0"
                : x(shown) > width * 0.8
                  ? "-translate-x-full"
                  : "-translate-x-1/2",
            )}
            style={{ left: x(shown) }}
          >
            <div className="font-semibold tabular-nums">
              {values[shown].toLocaleString("en-US")}
            </div>
            <div className="text-muted-foreground">
              {builds[shown].version} ({builds[shown].build})
            </div>
          </div>
        )}
      </div>
    </figure>
  );
}
