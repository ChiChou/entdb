"use client";

/**
 * Time Machine (/time-machine): one full-screen place to travel through a
 * platform's history.
 *
 * - Centre: one layer per version (major; OS X by minor), receding into a
 *   starfield, the selected one in front and older ones behind. A layer is
 *   its builds as equal cards in one row, oldest first; a card's key and
 *   file counts link to those pages.
 * - Left edge: the version scrub. Right: the side panel, the selected
 *   release's added/removed keys (Changes) or the platform's growth (Trends).
 *
 * Directions: the past is up and to the left, everywhere. Older versions
 * climb up behind the front one and the version scrub has the oldest on top,
 * so scrolling up (fingers down on a trackpad, dragging down on a screen)
 * and ↑ fly back to older versions, landing on each one's newest build.
 * Within a version, builds run oldest to newest left to right: ←/→, a
 * horizontal swipe (the row follows the finger) or a click on a card.
 * Platform: the switcher at the top, or 1/2/3. Escape leaves. Nothing is
 * kept in the URL: it always opens on the newest iOS release.
 */

import { BarChart3, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { BetaBadge } from "@/components/beta-badge";
import { getPlatformName } from "@/components/oslist";
import { createEngine } from "@/lib/engine";
import type { BuildStats } from "@/lib/engine/types";
import { versionTag } from "@/lib/os-version";
import type { OS } from "@/lib/types";
import { cn } from "@/lib/utils";

import { ChangeLists } from "./changes";
import {
  LINES,
  type TimeMachineData,
  changesHref,
  compact,
  keysHref,
  previousOf,
  useTimeMachineData,
  versionGroup,
} from "./data";
import { Delta } from "./delta";
import { DepthStack } from "./depth";
import { Trends } from "./trends";

// Always dark, whatever the site's theme: it's a night sky. The class
// scopes the dark tokens and dark: styles to this page alone.
const SCENE_THEME = "dark [color-scheme:dark]";
type Panel = "changes" | "trends";
const CARD_W = 300;
const CARD_H = 150;
const CARD_GAP = 14;
const VISIBLE_COLUMNS = 5; // a layer's width; longer rows slide sideways
const PEEK = 40; // the sliver of a hidden neighbour shown beside the front row
const FIT_MARGIN = 24; // room around the front row when fitting
const STACK_RISE = 2.7; // the stack behind, in front-card heights (measured)
const RISE = 64; // each layer's climb behind the one in front (globals.css)
const MAX_SPREAD = 1.8; // tall screens: layers climb up to this much more
/** Below the front row, over the horizon: a share of the window height. */
const GROUND = 0.08;
// Screen taken by the overlays, around the free area the layers sit in.
const TOP_BAR_H = 72;
const BOTTOM_H = 24; // margin below the layers
const TIMELINE_W = 80;
const PANEL_W = 440; // the side panel (26rem) and its gap
const WIDE_W = 1800; // and wider: a wider panel
const WIDE_PANEL_W = 568; // the side panel there (34rem) and its gap
/** The stack grows with big screens, up to this; it shrinks to MIN_ZOOM. */
const MAX_ZOOM = 1.5;
const MIN_ZOOM = 0.4;
/** Fewer cards per row rather than cards smaller than this. */
const READABLE_ZOOM = 0.8;
// Phones (below Tailwind's sm): the panel toggles sit at the bottom and an
// open panel is a sheet over the whole page; as many cards as fit show.
const PHONE_W = 640;
const PHONE_TOP_BAR_H = 60;
const PHONE_BOTTOM_H = 76; // the panel toggles
const PHONE_TIMELINE_W = 48;

/** A major version's builds: [start, end] build indexes, oldest first. */
interface Plane {
  major: string;
  start: number;
  end: number;
}

export function TimeMachine() {
  const router = useRouter();
  // A dedicated page: no state in the URL, it always opens on the newest
  // iOS release (and writing history on every step would flood it).
  const [group, setGroupState] = useState("iOS");
  const [panel, setPanel] = useState<Panel | null>(null);
  const { data, error } = useTimeMachineData(group);
  const [index, setIndexState] = useState<number | null>(null);

  useEffect(() => {
    document.title = `Time Machine: ${getPlatformName(group)} - Entitlement Database`;
  }, [group]);

  useEffect(() => {
    if (data) setIndexState(data.builds.length - 1);
  }, [data]);

  const setIndex = useCallback(
    (i: number) => {
      if (!data) return;
      const clamped = Math.min(data.builds.length - 1, Math.max(0, i));
      setIndexState(clamped);
    },
    [data],
  );
  const setGroup = useCallback((g: string) => {
    setIndexState(null);
    setGroupState(g);
  }, []);
  const exit = useCallback(() => router.push("/"), [router]);

  // 1 / 2 switch platform (not while typing anywhere).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
        return;
      const g = LINES[Number(event.key) - 1];
      if (g) setGroup(g.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setGroup]);

  const topBar = (
    <>
      <div className="absolute top-4 left-5 z-20 flex items-center gap-3">
        <Link
          href="/"
          className="text-lg font-bold"
          title="Leave the Time Machine (Esc)"
        >
          entdb
        </Link>
        <span className="hidden text-sm text-muted-foreground sm:inline">
          Time Machine
        </span>
      </div>
      <PlatformSwitch group={group} onGroup={setGroup} />
      <div
        // Top right, above the panel they open. Phones: centred at the
        // bottom, over an open panel's sheet.
        className="absolute bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1.5 sm:top-4 sm:right-6 sm:bottom-auto sm:left-auto sm:z-20 sm:translate-x-0"
      >
        {(
          [
            ["changes", "Changes", BarChart3],
            ["trends", "Trends", TrendingUp],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            aria-pressed={panel === id}
            onClick={() => setPanel(panel === id ? null : id)}
            className={cn(
              "inline-flex h-10 items-center gap-1.5 rounded-full border bg-background/80 px-4 text-sm shadow-lg transition-colors sm:h-8 sm:px-3 sm:text-xs sm:shadow-none",
              panel === id
                ? "border-primary/50 bg-primary/15 text-foreground"
                : "border-border/60 bg-background/80 text-muted-foreground hover:text-foreground sm:bg-background/50",
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>
    </>
  );

  if (error || !data || index === null) {
    return (
      <div
        className={cn(
          "depth-scene fixed inset-0 z-[60] grid place-items-center text-foreground",
          SCENE_THEME,
        )}
      >
        <div className="depth-stars" aria-hidden="true" />
        {topBar}
        <p className="text-sm text-muted-foreground">
          {error
            ? `${getPlatformName(group)} history isn't available.`
            : "Loading…"}
        </p>
      </div>
    );
  }
  return (
    <Scene
      group={group}
      data={data}
      index={index}
      onIndex={setIndex}
      onExit={exit}
      panel={panel}
      topBar={topBar}
    />
  );
}

function Scene({
  group,
  data,
  index,
  onIndex,
  onExit,
  panel,
  topBar,
}: {
  group: string;
  data: TimeMachineData;
  index: number;
  onIndex: (i: number) => void;
  onExit: () => void;
  panel: Panel | null;
  topBar: React.ReactNode;
}) {
  const { builds, groups } = data;
  const planes = useMemo<Plane[]>(() => {
    const planes: Plane[] = [];
    builds.forEach((os, i) => {
      // By each build's own group (OS X: by minor), on a joined line too.
      const version = versionGroup(groups[i], os);
      const last = planes.at(-1);
      if (last && last.major === version) last.end = i;
      else planes.push({ major: version, start: i, end: i });
    });
    return planes;
  }, [builds, groups]);
  const plane = planes.findIndex((p) => index >= p.start && index <= p.end);
  const ticks = useMemo(
    () => planes.map((p, i) => ({ index: i, label: p.major })),
    [planes],
  );
  const os = builds[index];
  // The version the camera is passing in flight: the panel follows the
  // journey, showing each version's newest build on the way, and settles on
  // the selected build when the camera arrives.
  const [passing, setPassing] = useState(plane);
  const shown =
    passing !== plane && planes[passing] ? planes[passing].end : index;
  const shownOs = builds[shown];
  const platform = getPlatformName(group);
  const current = useRef(index);
  current.current = index;

  // The free area of the screen, and the front layer's size in it.
  const [viewport, setViewport] = useState({ w: 1440, h: 900 });
  useEffect(() => {
    const measure = () =>
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  const fit = useMemo(() => {
    const phone = viewport.w < PHONE_W;
    const free = phone
      ? {
          // An open panel covers the page: nothing to make room for.
          left: PHONE_TIMELINE_W,
          right: viewport.w - 12,
          top: PHONE_TOP_BAR_H,
          bottom: viewport.h - PHONE_BOTTOM_H,
        }
      : {
          left: TIMELINE_W, // the version scrub on the left edge
          right:
            viewport.w -
            24 -
            (panel ? (viewport.w >= WIDE_W ? WIDE_PANEL_W : PANEL_W) : 0),
          top: TOP_BAR_H,
          bottom: viewport.h - BOTTOM_H,
        };
    const freeW = free.right - free.left - (phone ? 12 : 24);
    // The front row stands on the ground, near the bottom, and the older
    // layers climb from it into the space above: the weight sits low.
    const ground = phone ? 0 : Math.round(viewport.h * GROUND);
    const freeH = free.bottom - free.top - 24 - ground;
    // One row per version; its visible window holds up to VISIBLE_COLUMNS
    // cards, fewer where they would get too small to read (at least one);
    // longer rows slide.
    const room = Math.max(
      1,
      Math.min(
        VISIBLE_COLUMNS,
        Math.floor((freeW + CARD_GAP) / ((CARD_W + CARD_GAP) * READABLE_ZOOM)),
      ),
    );
    // Sized and placed by the window, not by this version's row: travelling
    // between versions with more or fewer builds doesn't move or rescale
    // the stack.
    const width = room * CARD_W + (room - 1) * CARD_GAP;
    // The older layers climb about STACK_RISE card heights above the front
    // row: fit the whole picture, not the front row alone.
    const height = CARD_H * (1 + STACK_RISE) + FIT_MARGIN;
    const fitted = Math.max(
      MIN_ZOOM,
      Math.min(MAX_ZOOM, freeW / width, freeH / height),
    );
    // The front row's centre, on the ground.
    const y = free.bottom - ground - (CARD_H * fitted) / 2;
    // Room left above the front row (a tall screen, a width-bound zoom):
    // the layers spread out to fill it, up to MAX_SPREAD. Their climb in
    // the projection is proportional to the rise.
    const above = y - (CARD_H * fitted) / 2 - free.top - 24;
    const spread = Math.min(
      MAX_SPREAD,
      Math.max(1, above / (CARD_H * STACK_RISE * fitted)),
    );
    return {
      window: room,
      // The window centred in the free area (a shorter row starts at its
      // left edge); on a phone, against the timeline.
      x: phone
        ? free.left + 12
        : free.left + 24 + Math.max(0, (freeW - width * fitted) / 2),
      y,
      zoom: fitted,
      rise: Math.round(RISE * spread),
    };
  }, [viewport, panel]);

  return (
    <DepthStack
      immersive
      className={cn("text-foreground", SCENE_THEME)}
      onExit={onExit}
      count={planes.length}
      index={plane}
      // Another major version: select its release of record (newest).
      onIndex={(p) => onIndex(planes[p].end)}
      onNear={setPassing}
      onSide={(step) => {
        // Rows run oldest first, so +1 (→, or swiping left) is newer.
        // Several steps can land before a re-render: count from the latest.
        current.current = Math.min(
          builds.length - 1,
          Math.max(0, current.current + step),
        );
        onIndex(current.current);
      }}
      // A card tapped on a row behind: that very build.
      onPick={(build) => onIndex(Number(build))}
      itemKey={(p) => planes[p].major}
      ticks={ticks}
      // In the free area (below the top bar, right of the version scrub,
      // left of an open panel): centred across, standing low, fitted.
      center={{ x: `${fit.x}px`, y: `${fit.y}px` }}
      zoom={fit.zoom}
      rise={fit.rise}
      label={`${platform} releases by major version, newest in front`}
      valueText={`${platform} ${os.version} (${os.build})`}
      renderItem={(p, active) => (
        <VersionStack
          data={data}
          plane={planes[p]}
          window={fit.window}
          selected={active ? index : null}
          onSelect={onIndex}
        />
      )}
      overlay={
        <>
          {topBar}
          {panel && (
            <GlidingPanel
              flying={passing !== plane}
              // No title bar: its toggle above it names and closes it.
              label={
                panel === "changes"
                  ? `Changes in ${shownOs.version}`
                  : `${platform} over time`
              }
              // Trends is laid out to fit (on a phone it may scroll); the
              // key lists scroll.
              bodyClassName={
                panel === "changes"
                  ? "overflow-y-auto"
                  : "overflow-y-auto sm:overflow-hidden"
              }
            >
              {/* Phones: the sheet covers the cards, so say which
                    release it describes. */}
              <p className="mb-3 text-sm text-muted-foreground sm:hidden">
                <span className="font-semibold text-foreground">
                  {platform} {shownOs.version}
                </span>{" "}
                <span className="font-mono text-xs">{shownOs.build}</span>
              </p>
              {panel === "changes" ? (
                <ChangeLists data={data} index={shown} />
              ) : (
                <Trends
                  group={group}
                  data={data}
                  index={shown}
                  onIndex={onIndex}
                />
              )}
            </GlidingPanel>
          )}
        </>
      }
    />
  );
}

/** The panel body's padding, top and bottom (p-4). */
const PANEL_PADDING_Y = 32;

/**
 * The side panel, as tall as its content, gliding between heights instead
 * of jumping as the content changes (another release, another view).
 *
 * Its content is measured and an explicit height animated: CSS can't
 * transition `height: auto` in every browser. While the stack is flying,
 * releases go by several times a second: the panel only grows then, never
 * shrinks, so it doesn't pump up and down, and settles on the content's
 * height when the camera arrives. Phones: a sheet over the whole page.
 */
function GlidingPanel({
  flying,
  label,
  bodyClassName,
  children,
}: {
  flying: boolean;
  label: string;
  bodyClassName: string;
  children: React.ReactNode;
}) {
  const content = useRef<HTMLDivElement>(null);
  const natural = useRef(0);
  const flyingRef = useRef(flying);
  flyingRef.current = flying;
  const [height, setHeight] = useState<number | null>(null);
  // Before paint, so it opens at its height without animating to it.
  useLayoutEffect(() => {
    const el = content.current;
    if (!el) return;
    const measure = () => {
      natural.current = el.offsetHeight + PANEL_PADDING_Y;
      setHeight((h) =>
        flyingRef.current && h !== null
          ? Math.max(h, natural.current)
          : natural.current,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  // Arrived: down to the content's own height.
  useEffect(() => {
    if (!flying && natural.current) setHeight(natural.current);
  }, [flying]);

  return (
    <aside
      // Its own scrolling: the scene leaves the wheel alone here.
      data-own-scroll
      aria-label={label}
      className="absolute inset-0 z-30 flex flex-col bg-background/85 pb-[4.75rem] backdrop-blur-lg sm:inset-auto sm:top-16 sm:right-6 sm:z-20 sm:h-[var(--panel-h)] sm:max-h-[calc(100%-5.5rem)] sm:w-[26rem] sm:rounded-2xl sm:border sm:border-border/60 sm:bg-background/60 sm:pb-0 sm:shadow-2xl sm:transition-[height] sm:duration-200 sm:ease-out motion-reduce:transition-none min-[1800px]:w-[34rem]"
      style={{
        ["--panel-h" as string]: height === null ? undefined : `${height}px`,
      }}
    >
      <div className={cn("min-h-0 flex-1 p-4", bodyClassName)}>
        <div ref={content}>{children}</div>
      </div>
    </aside>
  );
}

/**
 * One version's layer: its builds as equal cards side by side in one row,
 * oldest first, like a time axis (newer to the right; the front row slides to
 * keep the selected card in view, and a row behind shows its newest builds,
 * where travel lands). No title or background: the cards are the layer.
 */
function VersionStack({
  data,
  plane,
  window: visibleColumns,
  selected,
  onSelect,
}: {
  data: TimeMachineData;
  plane: Plane;
  /** Cards shown at once; the rest of the row slides into view. */
  window: number;
  /** The selected build, when this is the front layer. */
  selected: number | null;
  onSelect: (i: number) => void;
}) {
  // One row, oldest first; newer builds continue to the right.
  const members: number[] = [];
  for (let i = plane.start; i <= plane.end; i++) members.push(i);
  const columns = Math.min(members.length, visibleColumns);
  const active = selected !== null;
  // The front row slides to keep the selected card about mid-window.
  const step = CARD_W + CARD_GAP;
  const at = members.indexOf(selected ?? plane.end);
  const slide = Math.max(
    0,
    Math.min(at - Math.floor(visibleColumns / 2), members.length - columns),
  );
  // Builds beyond the window are clipped. On the front row, a side with
  // more shows a sliver of the next card, fading out, beyond the window:
  // the cards in it stay whole. Only there: a mask on every 3D layer is an
  // offscreen pass each (costly in WebKit), and the rows behind are faint.
  const peekLeft = active && slide > 0 ? PEEK : 0;
  const peekRight = active && slide + columns < members.length ? PEEK : 0;
  const mask =
    peekLeft || peekRight
      ? `linear-gradient(to right, ${peekLeft ? `transparent, black ${peekLeft}px` : "black 0"}, ${peekRight ? `black calc(100% - ${peekRight}px), transparent` : "black"})`
      : undefined;
  return (
    <div
      // Clipped to the window (and its slivers), with room for the selected
      // card's ring. The slivers grow outwards as the cards slide, in step.
      className="[overflow-clip-margin:8px] overflow-clip transition-[margin,width] duration-300 ease-out"
      style={{
        width:
          columns * CARD_W + (columns - 1) * CARD_GAP + peekLeft + peekRight,
        marginLeft: -peekLeft,
        maskImage: mask,
        WebkitMaskImage: mask,
      }}
    >
      <div
        className="flex transition-transform duration-300 ease-out"
        style={{
          gap: CARD_GAP,
          transform:
            slide || peekLeft
              ? `translateX(${peekLeft - slide * step}px)`
              : undefined,
        }}
      >
        {members.map((i) => (
          <BuildCard
            key={i}
            index={i}
            group={data.groups[i]}
            os={data.builds[i]}
            stats={data.stats[i]}
            // Only within its group: across OS X → macOS the change is
            // unknown (never diffed), so the card shows none.
            previous={
              previousOf(data, i) === null ? undefined : data.builds[i - 1]
            }
            selected={i === selected}
            interactive={active}
            onSelect={() => onSelect(i)}
          />
        ))}
      </div>
    </div>
  );
}

/** One build, all cards alike: version, build, and its keys and files as links. */
function BuildCard({
  index,
  group,
  os,
  stats,
  previous,
  selected,
  interactive,
  onSelect,
}: {
  /** The build's index (picked when tapped on a row behind). */
  index: number;
  group: string;
  os: OS;
  stats: BuildStats;
  /** The release before this one (none for the first). */
  previous: OS | undefined;
  selected: boolean;
  interactive: boolean;
  onSelect: () => void;
}) {
  const tab = interactive ? 0 : -1;
  const named = os.name !== os.version && !os.name.endsWith(os.version);
  return (
    // Selecting is also ←/→ on the scene; the card's links are its own
    // keyboard actions.
    // biome-ignore lint/a11y/useKeyWithClickEvents: see above
    <div
      data-depth-pick={index}
      onClick={onSelect}
      className={cn(
        "flex flex-col gap-3 rounded-2xl border bg-card/95 px-6 py-5 shadow-2xl transition-colors",
        selected
          ? "border-primary ring-2 ring-primary/40"
          : "border-border hover:border-foreground/20",
      )}
      style={{ width: CARD_W, height: CARD_H, flexShrink: 0 }}
    >
      <div>
        {named && (
          <div className="truncate text-xs text-muted-foreground">
            {os.name}
          </div>
        )}
        <div className="flex items-center gap-2 text-3xl font-semibold tracking-tight">
          {os.version}
          {os.beta && <BetaBadge />}
        </div>
        <div className="font-mono text-xs text-muted-foreground">
          {os.build}
        </div>
      </div>
      {/* The figures are the links: N keys opens the keys page, N files
          (the binaries with entitlements) the files page. */}
      <div className="mt-auto flex items-baseline justify-between gap-2 text-sm">
        <span className="flex items-baseline gap-3 tabular-nums">
          <Link
            href={keysHref(group, os)}
            tabIndex={tab}
            onClick={(event) => event.stopPropagation()}
            className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            <span className="font-semibold text-foreground">
              {compact(stats.keys)}
            </span>{" "}
            keys
          </Link>
          <Link
            href={`/os/files?os=${encodeURIComponent(`${group}/${versionTag(os)}`)}`}
            tabIndex={tab}
            onClick={(event) => event.stopPropagation()}
            className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            <span className="font-semibold text-foreground">
              {compact(stats.binaries)}
            </span>{" "}
            files
          </Link>
        </span>
        {previous && (
          // The change is a link too: this release's keys compared with the
          // previous one, narrowed to what changed.
          <Link
            href={changesHref(group, os, previous)}
            tabIndex={tab}
            onClick={(event) => event.stopPropagation()}
            className="rounded underline-offset-4 hover:underline"
            title={`Keys added and removed since ${previous.version}`}
          >
            <Delta
              added={stats.added.length}
              removed={stats.removed.length}
              className="font-semibold"
            />
          </Link>
        )}
      </div>
    </div>
  );
}

/**
 * Platform switcher (top centre): each platform with its newest version and
 * how many releases it has, and its number key.
 */
function PlatformSwitch({
  group,
  onGroup,
}: {
  group: string;
  onGroup: (g: string) => void;
}) {
  const [lists, setLists] = useState<Record<string, OS[]>>({});
  useEffect(() => {
    let cancelled = false;
    for (const g of LINES.flatMap((l) => l.groups)) {
      createEngine(g)
        .then((engine) => engine.listOS())
        .then((list) => {
          if (!cancelled) setLists((prev) => ({ ...prev, [g]: list }));
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <nav
      aria-label="Platform"
      // Phones: names only, at the top right.
      className="absolute top-3 right-3 z-20 flex gap-1 rounded-2xl border border-border/60 bg-background/85 p-1 shadow-2xl sm:right-auto sm:left-1/2 sm:-translate-x-1/2"
    >
      {LINES.map(({ id: g, groups }, n) => {
        // A line's builds: its groups' together (the Mac: OS X, macOS).
        const loaded = groups.every((name) => lists[name]);
        const count = groups.reduce(
          (sum, name) => sum + (lists[name]?.length ?? 0),
          0,
        );
        const newest = lists[groups.at(-1) ?? ""]?.at(-1);
        const active = g === group;
        return (
          <button
            key={g}
            type="button"
            aria-pressed={active}
            onClick={() => onGroup(g)}
            className={cn(
              "flex items-center gap-3 rounded-xl px-3 py-1.5 text-left transition-colors sm:min-w-32",
              active
                ? "bg-primary/15 text-foreground ring-1 ring-primary/40"
                : "text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            <span className="flex-1">
              <span className="block text-sm font-semibold">
                {getPlatformName(g)}
              </span>
              <span className="hidden gap-2 text-xs text-muted-foreground tabular-nums sm:flex">
                {newest && loaded ? (
                  <>
                    <span>{newest.version}</span>
                    <span>{count} releases</span>
                  </>
                ) : (
                  " "
                )}
              </span>
            </span>
            <kbd className="hidden rounded border border-border/60 px-1.5 font-mono text-[10px] text-muted-foreground sm:inline">
              {n + 1}
            </kbd>
          </button>
        );
      })}
    </nav>
  );
}
