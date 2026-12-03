"use client";

/**
 * A stack of items receding in depth: the selected one in front, older
 * ones behind it, climbing away; the camera flies through time. Shared by
 * the home page's 3D view (one plane per major version) and the Time
 * Machine page's Flight view (one window per release).
 *
 * - CSS 3D only: one --cam custom property (the camera's depth) on the
 *   world, eased toward the selected item every frame; each item derives its
 *   depth, rise and fade from --cam (globals.css, .depth-*). React
 *   re-renders only when the camera crosses an item.
 * - Trackpad / wheel: with `onSide`, vertical scrolls step `onSide` (down
 *   = +1) and horizontal swipes are ignored; without it, scrolls scrub
 *   through the stack, following the fingers, then settle on an item.
 * - Keyboard (the stack is a slider): ↑ newer, ↓ older, ←/→ to `onSide`
 *   (else older/newer), PageUp/PageDown between ticks, Home/End.
 * - Reduced motion: the camera jumps instead of easing.
 */

import { ChevronDown, ChevronUp } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { cn } from "@/lib/utils";

const EASE = 0.14; // per-frame approach to the target
const PX_PER_ITEM = 140; // vertical trackpad travel for one item
const PX_PER_SIDE = 90; // trackpad travel for one side step
const SETTLE_MS = 160; // quiet time before snapping to an item

/** Rendered: older items (the stack behind), newer ones (just passed). */
const OLDER = 5;

/** Edge timeline: a label row, and the two arrows with their gaps. */
const TICK_ROW_H = 20;
const ARROWS_H = 80;
const NEWER = 1;

/** A labelled point on the edge timeline (and a PageUp/PageDown stop). */
export interface DepthTick {
  index: number;
  label: string;
}

function useDepthCamera({
  index,
  count,
  onIndex,
  ticks,
  onSide,
}: {
  index: number;
  count: number;
  onIndex: (index: number) => void;
  ticks: DepthTick[];
  onSide?: (step: 1 | -1) => void;
}) {
  const last = count - 1;
  const world = useRef<HTMLDivElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const target = useRef(index);
  const cam = useRef(index);
  const [near, setNear] = useState(index);
  const reduced = useRef(false);

  useEffect(() => {
    reduced.current = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
  }, []);
  // The camera eases toward the target only while they differ: the loop
  // stops once it arrives, so an idle scene costs no frames (every frame
  // restyles every layer, which WebKit pays for dearly).
  const frame = useRef(0);
  const run = useCallback(() => {
    if (frame.current) return;
    const tick = () => {
      const delta = target.current - cam.current;
      const done = reduced.current || Math.abs(delta) < 0.0005;
      cam.current = done ? target.current : cam.current + delta * EASE;
      world.current?.style.setProperty("--cam", cam.current.toFixed(4));
      const rounded = Math.round(cam.current);
      setNear((prev) => (prev === rounded ? prev : rounded));
      frame.current = done ? 0 : requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }, []);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  useEffect(() => {
    target.current = index;
    run();
  }, [index, run]);

  // Trackpad: steps `onSide`, or scrubs the stack continuously (down =
  // older, into the stack) and settles when idle.
  const settle = useRef(0);
  const side = useRef(0);
  const onWheel = useCallback(
    (event: WheelEvent) => {
      if (event.ctrlKey) return; // pinch-zoom stays the browser's
      // Panels marked data-own-scroll scroll themselves.
      if ((event.target as Element).closest?.("[data-own-scroll]")) return;
      event.preventDefault();
      // Lines (mouse wheels) are much coarser than pixels (trackpads).
      const unit = event.deltaMode === 1 ? 40 : 1;
      const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
      if (onSide) {
        // One scroll direction only: vertical steps item by item (down =
        // +1); horizontal swipes are ignored (two axes are hard to control).
        if (horizontal) return;
        side.current += event.deltaY * unit;
        while (Math.abs(side.current) >= PX_PER_SIDE) {
          const step = side.current > 0 ? 1 : -1;
          side.current -= step * PX_PER_SIDE;
          onSide(step);
        }
        return;
      }
      const delta = (horizontal ? event.deltaX : event.deltaY) * unit;
      target.current = Math.min(
        last,
        Math.max(0, target.current - delta / PX_PER_ITEM),
      );
      run();
      window.clearTimeout(settle.current);
      settle.current = window.setTimeout(
        () => onIndex(Math.round(target.current)),
        SETTLE_MS,
      );
    },
    [last, onIndex, onSide, run],
  );
  useEffect(() => {
    const el = scene.current;
    if (!el) return;
    // Not passive: the wheel travels through time instead of scrolling.
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [onWheel]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (onSide && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      event.preventDefault();
      onSide(event.key === "ArrowRight" ? 1 : -1);
      return;
    }
    const stops = ticks.map((t) => t.index);
    const next = {
      ArrowUp: index + 1,
      ArrowRight: index + 1,
      ArrowDown: index - 1,
      ArrowLeft: index - 1,
      PageUp: stops.find((s) => s > index) ?? last,
      PageDown: [...stops].reverse().find((s) => s < index) ?? 0,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onIndex(Math.min(last, Math.max(0, next)));
  };

  const visible: number[] = [];
  for (
    let i = Math.max(0, near - OLDER);
    i <= Math.min(last, near + NEWER);
    i++
  ) {
    visible.push(i);
  }
  return { world, scene, onKeyDown, visible };
}

/**
 * The scene: starfield, perspective, the world, and the edge timeline with
 * up/down arrows. `renderItem` draws item i.
 */
export function DepthStack({
  count,
  index,
  onIndex,
  itemKey,
  ticks,
  onSide,
  label,
  valueText,
  renderItem,
  overlay,
  className,
  immersive = false,
  onExit,
  center,
  zoom = 1,
}: {
  count: number;
  index: number;
  onIndex: (index: number) => void;
  itemKey: (i: number) => string;
  ticks: DepthTick[];
  /** ←/→ and horizontal swipes, e.g. within the front item. */
  onSide?: (step: 1 | -1) => void;
  label: string;
  valueText: string;
  renderItem: (i: number, active: boolean) => React.ReactNode;
  overlay?: React.ReactNode;
  className?: string;
  /** Full screen over the site's header and footer; Escape calls onExit. */
  immersive?: boolean;
  onExit?: () => void;
  /** Where the front item sits (CSS lengths): its left edge, its vertical
   *  centre; e.g. to clear panels. */
  center?: { x?: string; y?: string };
  /** Scale of the whole stack, e.g. so a wide front item fits. */
  zoom?: number;
}) {
  const { world, scene, onKeyDown, visible } = useDepthCamera({
    index,
    count,
    onIndex,
    ticks,
    onSide,
  });

  // Full screen: the page behind doesn't scroll, and the scene has focus so
  // the keys work straight away.
  useEffect(() => {
    if (!immersive) return;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    scene.current?.focus({ preventScroll: true });
    return () => {
      root.style.overflow = previous;
    };
  }, [immersive, scene]);
  useEffect(() => {
    if (!immersive || !onExit) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onExit();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [immersive, onExit]);

  return (
    <div
      ref={scene}
      role="slider"
      tabIndex={0}
      onKeyDown={onKeyDown}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={count - 1}
      aria-valuenow={index}
      aria-valuetext={valueText}
      className={cn(
        "depth-scene overflow-hidden outline-none",
        immersive
          ? "fixed inset-0 z-[60]"
          : "relative rounded-xl focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
      // Layers recede straight back from where the front one is anchored.
      style={{ perspectiveOrigin: `${center?.x ?? "50%"} 0%` }}
    >
      <div className="depth-stars" aria-hidden="true" />
      <div
        ref={world}
        className="depth-world absolute transition-[left,top,scale] duration-300"
        style={{
          ["--cam" as string]: String(index),
          left: center?.x ?? "50%",
          top: center?.y ?? "58%",
          scale: zoom === 1 ? undefined : String(zoom),
        }}
      >
        {visible.map((i) => (
          <div
            key={itemKey(i)}
            className={cn(
              "depth-window absolute",
              i !== index && "pointer-events-none",
            )}
            style={{ ["--i" as string]: String(i) }}
            aria-hidden={i !== index}
          >
            {renderItem(i, i === index)}
          </div>
        ))}
      </div>
      {overlay}
      <EdgeTimeline
        count={count}
        ticks={ticks}
        index={index}
        onIndex={onIndex}
      />
    </div>
  );
}

/** The left-edge timeline, newest on top; arrows step through the stack. */
function EdgeTimeline({
  count,
  ticks,
  index,
  onIndex,
}: {
  count: number;
  ticks: DepthTick[];
  index: number;
  onIndex: (index: number) => void;
}) {
  const last = count - 1;
  // The tick the selected item falls under.
  const current = [...ticks].reverse().find((t) => t.index <= index);

  // As many labels as fit the height, spread evenly from oldest to newest;
  // the first, last and current always show.
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(ticks.length);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () =>
      setRoom(
        Math.max(3, Math.floor((el.clientHeight - ARROWS_H) / TICK_ROW_H)),
      );
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const shown = useMemo(() => {
    if (ticks.length <= room) return ticks;
    const picked = new Set<number>();
    for (let k = 0; k < room; k++) {
      picked.add(Math.round((k * (ticks.length - 1)) / (room - 1)));
    }
    const at = current ? ticks.indexOf(current) : -1;
    if (at >= 0 && !picked.has(at)) {
      // Swap the current tick in for its nearest picked neighbour.
      const nearest = [...picked]
        .filter((p) => p !== 0 && p !== ticks.length - 1)
        .sort((a, b) => Math.abs(a - at) - Math.abs(b - at))[0];
      if (nearest !== undefined) picked.delete(nearest);
      picked.add(at);
    }
    return [...picked].sort((a, b) => a - b).map((p) => ticks[p]);
  }, [ticks, room, current]);

  return (
    // The whole height is measured; the column itself sits in the middle.
    <div
      ref={box}
      className="absolute inset-y-4 left-3 z-10 flex w-14 flex-col items-center justify-center gap-1"
    >
      <button
        type="button"
        onClick={() => onIndex(Math.min(last, index + 1))}
        disabled={index === last}
        className="depth-arrow"
        aria-label="Newer"
        title="Newer (↑)"
      >
        <ChevronUp className="h-4 w-4" />
      </button>
      <ol className="flex flex-col-reverse text-center">
        {shown.map((t) => (
          <li key={t.index}>
            <button
              type="button"
              tabIndex={-1}
              onClick={() => onIndex(t.index)}
              className={cn(
                "w-full rounded px-1 text-[11px] leading-5 tabular-nums transition-colors",
                t === current
                  ? "font-semibold text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label}
            </button>
          </li>
        ))}
      </ol>
      <button
        type="button"
        onClick={() => onIndex(Math.max(0, index - 1))}
        disabled={index === 0}
        className="depth-arrow"
        aria-label="Older"
        title="Older (↓)"
      >
        <ChevronDown className="h-4 w-4" />
      </button>
    </div>
  );
}
