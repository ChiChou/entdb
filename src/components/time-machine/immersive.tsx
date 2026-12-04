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
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { BetaBadge } from "@/components/beta-badge";
import { getPlatformName } from "@/components/oslist";
import { createEngine } from "@/lib/engine";
import type { BuildStats } from "@/lib/engine/types";
import { versionTag } from "@/lib/os-version";
import type { OS } from "@/lib/types";
import { cn } from "@/lib/utils";

import { ChangeLists } from "./changes";
import {
  type TimeMachineData,
  changesHref,
  compact,
  keysHref,
  useTimeMachineData,
  versionGroup,
} from "./data";
import { Delta } from "./delta";
import { DepthStack } from "./depth";
import { Trends } from "./trends";

const GROUPS = ["iOS", "mac", "osx"];
// Always dark, whatever the site's theme: it's a night sky. The class
// scopes the dark tokens and dark: styles to this page alone.
const SCENE_THEME = "dark [color-scheme:dark]";
type Panel = "changes" | "trends";
const CARD_W = 300;
const CARD_H = 150;
const CARD_GAP = 14;
const VISIBLE_COLUMNS = 5; // a layer's width; longer rows slide sideways
const FIT_MARGIN = 24; // room around the front row when fitting
const STACK_RISE = 2.7; // the stack behind, in front-card heights (measured)
// Screen taken by the overlays, around the free area the layers sit in.
const TOP_BAR_H = 72;
const BOTTOM_H = 24; // margin below the layers
const TIMELINE_W = 80;
const PANEL_W = 440; // the side panel (26rem) and its gap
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

  // 1 / 2 / 3 switch platform (not while typing anywhere).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
        return;
      const g = GROUPS[Number(event.key) - 1];
      if (g) setGroup(g);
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
        // Phones: centred at the bottom, over an open panel's sheet.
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
  const { builds, stats } = data;
  const planes = useMemo<Plane[]>(() => {
    const planes: Plane[] = [];
    builds.forEach((os, i) => {
      const version = versionGroup(group, os);
      const last = planes.at(-1);
      if (last && last.major === version) last.end = i;
      else planes.push({ major: version, start: i, end: i });
    });
    return planes;
  }, [builds, group]);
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
          right: viewport.w - 24 - (panel ? PANEL_W : 0),
          top: TOP_BAR_H,
          bottom: viewport.h - BOTTOM_H,
        };
    // One row per version; its visible window (up to VISIBLE_COLUMNS cards;
    // on a phone as many as fit, at least one) must fit, longer rows slide.
    const n = planes[plane].end - planes[plane].start + 1;
    const room = phone
      ? Math.max(
          1,
          Math.floor(
            (free.right - free.left - 24 + CARD_GAP) / (CARD_W + CARD_GAP),
          ),
        )
      : VISIBLE_COLUMNS;
    const columns = Math.min(n, room);
    const width = columns * CARD_W + (columns - 1) * CARD_GAP;
    // The older layers climb about STACK_RISE card heights above the front
    // row: fit and centre the whole picture, not the front row alone.
    const height = CARD_H * (1 + STACK_RISE) + FIT_MARGIN;
    const fitted = Math.max(
      0.4,
      Math.min(
        1,
        (free.right - free.left - 24) / width,
        (free.bottom - free.top - 24) / height,
      ),
    );
    return {
      window: room,
      // Left-aligned: the front row starts at the free area's left edge.
      x: free.left + (phone ? 12 : 24),
      y: (free.top + free.bottom) / 2 + (CARD_H * STACK_RISE * fitted) / 2,
      zoom: fitted,
    };
  }, [viewport, panel, planes, plane]);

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
      // left of an open panel): left-aligned, centred vertically, fitted.
      center={{ x: `${fit.x}px`, y: `${fit.y}px` }}
      zoom={fit.zoom}
      label={`${platform} releases by major version, newest in front`}
      valueText={`${platform} ${os.version} (${os.build})`}
      renderItem={(p, active) => (
        <VersionStack
          group={group}
          plane={planes[p]}
          builds={builds}
          stats={stats}
          window={fit.window}
          selected={active ? index : null}
          onSelect={onIndex}
        />
      )}
      overlay={
        <>
          {topBar}
          {panel && (
            <aside
              // Its own scrolling: the scene leaves the wheel alone here.
              data-own-scroll
              // Phones: a sheet over the whole page, the toggles below it.
              className="absolute inset-0 z-30 flex flex-col bg-background/85 pb-[4.75rem] backdrop-blur-lg sm:inset-auto sm:top-16 sm:right-6 sm:z-20 sm:max-h-[calc(100%-5.5rem)] sm:w-[26rem] sm:rounded-2xl sm:border sm:border-border/60 sm:bg-background/60 sm:pb-0 sm:shadow-2xl"
              // No title bar: the toggle in the top bar names and closes it.
              aria-label={
                panel === "changes"
                  ? `Changes in ${shownOs.version}`
                  : `${platform} over time`
              }
            >
              <div
                className={cn(
                  "min-h-0 flex-1 p-4",
                  // Trends is laid out to fit (on a phone it may scroll);
                  // the key lists scroll.
                  panel === "changes"
                    ? "overflow-y-auto"
                    : "overflow-y-auto sm:overflow-hidden",
                )}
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
                  <ChangeLists
                    group={group}
                    builds={builds}
                    stats={stats}
                    index={shown}
                  />
                ) : (
                  <Trends
                    group={group}
                    data={data}
                    index={shown}
                    onIndex={onIndex}
                  />
                )}
              </div>
            </aside>
          )}
        </>
      }
    />
  );
}

/**
 * One version's layer: its builds as equal cards side by side in one row,
 * oldest first, like a time axis (newer to the right; the front row slides to
 * keep the selected card in view, and a row behind shows its newest builds,
 * where travel lands). No title or background: the cards are the layer.
 */
function VersionStack({
  group,
  plane,
  builds,
  stats,
  window: visibleColumns,
  selected,
  onSelect,
}: {
  group: string;
  plane: Plane;
  builds: OS[];
  stats: BuildStats[];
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
  // Builds beyond the window are clipped; on the front row the edge with
  // more fades out. Only there: a mask on every 3D layer is an offscreen
  // pass each (costly in WebKit), and the rows behind are faint anyway.
  const moreLeft = slide > 0;
  const moreRight = slide + columns < members.length;
  const fade = 48;
  const mask =
    active && (moreLeft || moreRight)
      ? `linear-gradient(to right, ${moreLeft ? "transparent, black " : "black 0, "}${fade}px, black calc(100% - ${fade}px), ${moreRight ? "transparent" : "black"})`
      : undefined;
  return (
    <div
      // Clipped to the window, with room for the selected card's ring.
      className="[overflow-clip-margin:8px] overflow-clip"
      style={{
        width: columns * CARD_W + (columns - 1) * CARD_GAP,
        maskImage: mask,
        WebkitMaskImage: mask,
      }}
    >
      <div
        className="flex transition-transform duration-300 ease-out"
        style={{
          gap: CARD_GAP,
          transform: slide ? `translateX(${-slide * step}px)` : undefined,
        }}
      >
        {members.map((i) => (
          <BuildCard
            key={i}
            index={i}
            group={group}
            os={builds[i]}
            stats={stats[i]}
            previous={i > 0 ? builds[i - 1] : undefined}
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
          {os.devices.length > 0 &&
            ` · ${os.devices.length} device${os.devices.length === 1 ? "" : "s"}`}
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
    for (const g of GROUPS) {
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
      {GROUPS.map((g, n) => {
        const list = lists[g];
        const newest = list?.at(-1);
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
              <span className="hidden text-xs text-muted-foreground tabular-nums sm:block">
                {newest ? `${newest.version} · ${list.length} releases` : " "}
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
