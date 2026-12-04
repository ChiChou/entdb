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
 * - Directions: the past is up and to the left. Older items climb up behind
 *   the front one and the edge timeline has the oldest on top, so every input
 *   that moves "up" or "left" goes back in time:
 *   - Wheel / trackpad: scrolling up = older. With natural scrolling the
 *     fingers move down, pulling the older item above down to the front.
 *   - Touch: the stack follows the finger; dragging down (or right) = older.
 *   Scrolls and swipes scrub the stack, following the fingers, then settle
 *   on an item. With `onSide`, a horizontal touch swipe steps `onSide`
 *   instead (finger left = +1, the row following it) and horizontal wheel
 *   scrolls are ignored (two axes on one trackpad are hard to control);
 *   without it, either axis scrubs.
 * - Keyboard (a vertical slider whose value is how far back in time): ↑
 *   older, ↓ newer, ←/→ to `onSide` (else older/newer), PageUp/PageDown
 *   between ticks (up = older), Home oldest (top), End newest.
 * - Reduced motion: the camera jumps instead of easing.
 */

import { ChevronDown, ChevronUp } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { cn } from "@/lib/utils";

const EASE = 0.14; // per-frame approach to the target
const PX_PER_ITEM = 140; // vertical trackpad travel for one item
const SETTLE_MS = 160; // quiet time before snapping to an item
const PX_PER_TOUCH = 56; // finger travel for one side step
const TOUCH_SLOP = 8; // movement before a touch counts as a swipe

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
  const current = useRef(index);
  current.current = index;
  // The latest callbacks, read at call time: the listeners stay bound for
  // the whole gesture (callers pass new functions on every render).
  const latest = useRef({ onIndex, onSide });
  latest.current = { onIndex, onSide };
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
  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      // Cleared, or a remount (React's dev double mount) would find a
      // "running" loop that no longer exists and never start one.
      frame.current = 0;
    },
    [],
  );
  // The camera is the loop's alone: as a React style it would be rewritten
  // on every selection, cutting each flight short. Placed before paint.
  useLayoutEffect(() => {
    world.current?.style.setProperty("--cam", cam.current.toFixed(4));
  }, []);
  useEffect(() => {
    target.current = index;
    run();
  }, [index, run]);

  // Settle a scrub on the nearest item. Back on the item it started from,
  // nothing is selected anew (that would reset the caller's choice within it,
  // e.g. the build within a version): the camera just returns.
  const settleScrub = useCallback(() => {
    const nearest = Math.round(target.current);
    if (nearest === current.current) {
      target.current = nearest;
      run();
    } else {
      latest.current.onIndex(nearest);
    }
  }, [run]);

  // Trackpad: scrubs the stack continuously (up = older) and settles when
  // idle.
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
      // With side steps, the wheel keeps to one axis: ←/→ and clicks pick
      // within an item.
      if (onSide && horizontal) return;
      const delta = (horizontal ? event.deltaX : event.deltaY) * unit;
      // Positive deltas (scrolling down or right) are newer.
      target.current = Math.min(
        last,
        Math.max(0, target.current + delta / PX_PER_ITEM),
      );
      run();
      window.clearTimeout(settle.current);
      settle.current = window.setTimeout(settleScrub, SETTLE_MS);
    },
    [last, onSide, run, settleScrub],
  );
  useEffect(() => {
    const el = scene.current;
    if (!el) return;
    // Not passive: the wheel travels through time instead of scrolling.
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [onWheel]);

  // Touch: a swipe is a scroll. The first few pixels pick its axis; then
  // the stack follows the finger, down (or right) = older. A vertical swipe
  // scrubs the stack and settles on lift; with `onSide`, a horizontal one
  // steps `onSide` as the finger travels (left = +1).
  useEffect(() => {
    const el = scene.current;
    if (!el) return;
    let from: { x: number; y: number } | null = null;
    let axis: "x" | "y" | null = null;
    let travelled = 0;
    const onStart = (event: TouchEvent) => {
      // Panels scroll themselves; the timeline scrubs on its own.
      const own = (event.target as Element).closest?.(
        "[data-own-scroll], [data-timeline]",
      );
      if (own || event.touches.length !== 1) {
        from = null;
        return;
      }
      const t = event.touches[0];
      from = { x: t.clientX, y: t.clientY };
      axis = null;
      travelled = 0;
    };
    const onMove = (event: TouchEvent) => {
      if (!from || event.touches.length !== 1) return;
      const t = event.touches[0];
      const dx = from.x - t.clientX;
      const dy = from.y - t.clientY;
      if (!axis) {
        if (Math.hypot(dx, dy) < TOUCH_SLOP) return;
        axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      }
      // The page itself never moves (no rubber band, no pull to refresh).
      event.preventDefault();
      const moved = axis === "x" ? dx : dy;
      const delta = moved - travelled;
      travelled = moved;
      const { onSide: step } = latest.current;
      if (step && axis === "x") {
        side.current += delta;
        while (Math.abs(side.current) >= PX_PER_TOUCH) {
          const dir = side.current > 0 ? 1 : -1;
          side.current -= dir * PX_PER_TOUCH;
          step(dir);
        }
        return;
      }
      // Positive deltas (scrolling down or right) are newer.
      target.current = Math.min(
        last,
        Math.max(0, target.current + delta / PX_PER_ITEM),
      );
      run();
    };
    const onEnd = () => {
      if (!from) return;
      from = null;
      side.current = 0;
      if (axis === "y" || (axis && !latest.current.onSide)) settleScrub();
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, [last, run, settleScrub]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (onSide && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      event.preventDefault();
      onSide(event.key === "ArrowRight" ? 1 : -1);
      return;
    }
    const stops = ticks.map((t) => t.index);
    const next = {
      // Up (and left) is the past, as on screen.
      ArrowUp: index - 1,
      ArrowLeft: index - 1,
      ArrowDown: index + 1,
      ArrowRight: index + 1,
      PageUp: [...stops].reverse().find((s) => s < index) ?? 0,
      PageDown: stops.find((s) => s > index) ?? last,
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
  return { world, scene, onKeyDown, visible, near };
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
  onPick,
  onNear,
  label,
  valueText,
  renderItem,
  overlay,
  className,
  immersive = false,
  onExit,
  center,
  zoom = 1,
  rise,
}: {
  count: number;
  index: number;
  onIndex: (index: number) => void;
  itemKey: (i: number) => string;
  ticks: DepthTick[];
  /** ←/→ and horizontal swipes, e.g. within the front item. */
  onSide?: (step: 1 | -1) => void;
  /** A click on a layer behind, on an element marked
   *  `data-depth-pick="value"`: called with the value instead of onIndex. */
  onPick?: (value: string) => void;
  /** The item the camera is at, as it passes each one in flight (and the
   *  selected one once it arrives): for views that follow the journey. */
  onNear?: (item: number) => void;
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
  /** How far each item climbs above the one in front, in px (unscaled);
   *  e.g. more to fill a tall screen. Default 64 (globals.css). */
  rise?: number;
}) {
  const { world, scene, onKeyDown, visible, near } = useDepthCamera({
    index,
    count,
    onIndex,
    ticks,
    onSide,
  });
  const onNearRef = useRef(onNear);
  onNearRef.current = onNear;
  useEffect(() => {
    onNearRef.current?.(near);
  }, [near]);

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
      // Its value is how far back in time (0 = newest), so ↑ (older) raises
      // it, as screen readers expect of a slider.
      aria-orientation="vertical"
      aria-valuemin={0}
      aria-valuemax={count - 1}
      aria-valuenow={count - 1 - index}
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
          left: center?.x ?? "50%",
          top: center?.y ?? "58%",
          scale: zoom === 1 ? undefined : String(zoom),
          ["--rise" as string]: rise ? `${rise}px` : undefined,
        }}
      >
        {visible.map((i) => (
          // A layer behind is a target too: a click or tap brings it to the
          // front, on the part tapped if it is marked `data-depth-pick`
          // (see onPick); its own links wait until then. Not the newer layer just
          // passed: invisible, it sits in front of everything. Keyboard
          // users have ↑/↓ and the timeline.
          <div
            key={itemKey(i)}
            className={cn(
              "depth-window absolute",
              i > index && "pointer-events-none",
              i < index && "depth-behind cursor-pointer",
            )}
            style={{ ["--i" as string]: String(i) }}
            aria-hidden={i !== index}
            onClickCapture={
              i < index
                ? (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    const pick = (event.target as Element)
                      .closest("[data-depth-pick]")
                      ?.getAttribute("data-depth-pick");
                    if (pick && onPick) onPick(pick);
                    else onIndex(i);
                  }
                : undefined
            }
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

/**
 * The left-edge timeline, oldest on top, like the stack it indexes: its mark
 * moves the way you scroll (up = older). Arrows step through the stack.
 */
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
  // Touch: a finger moving along the list scrubs it, like a phone's A–Z
  // index: the tick under the finger, mapped over every tick (labelled or
  // thinned out), is selected. A tap still clicks its label.
  const list = useRef<HTMLOListElement>(null);
  const latest = useRef({ ticks, index, onIndex });
  latest.current = { ticks, index, onIndex };
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let scrubbing = false;
    let startY = 0;
    const onStart = (event: TouchEvent) => {
      scrubbing = false;
      startY = event.touches[0]?.clientY ?? 0;
    };
    const onMove = (event: TouchEvent) => {
      const rect = list.current?.getBoundingClientRect();
      const y = event.touches[0]?.clientY;
      if (!rect || y === undefined) return;
      if (!scrubbing && Math.abs(y - startY) < 6) return;
      scrubbing = true;
      event.preventDefault();
      const { ticks, index, onIndex } = latest.current;
      // Oldest on top.
      const fraction = Math.min(
        1,
        Math.max(0, (y - rect.top) / Math.max(1, rect.height)),
      );
      const tick = ticks[Math.round(fraction * (ticks.length - 1))];
      if (tick && tick.index !== index) onIndex(tick.index);
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
    };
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
      data-timeline
      className="absolute top-14 bottom-20 left-1 z-10 flex w-10 flex-col sm:inset-y-4 sm:left-3 sm:w-14 items-center justify-center gap-1"
    >
      <button
        type="button"
        onClick={() => onIndex(Math.max(0, index - 1))}
        disabled={index === 0}
        className="depth-arrow"
        aria-label="Older"
        title="Older"
      >
        <ChevronUp className="h-4 w-4" />
      </button>
      <ol ref={list} className="flex flex-col text-center">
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
        onClick={() => onIndex(Math.min(last, index + 1))}
        disabled={index === last}
        className="depth-arrow"
        aria-label="Newer"
        title="Newer"
      >
        <ChevronDown className="h-4 w-4" />
      </button>
    </div>
  );
}
