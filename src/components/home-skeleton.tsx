/**
 * The home page while its lists load, shaped like each layout it becomes
 * (oslist.tsx), so nothing jumps when they arrive:
 *
 * - Phones: the platform buttons, the one-line Time Machine, the grid.
 * - Up to very wide: the latest-release cards and the Time Machine card,
 *   then a grid per platform.
 * - Very wide screens: rows of builds set against the axis, the version
 *   labels, and the panel beside (the tabs are in the header).
 *
 * The Time Machine card is static: the real one, not a placeholder.
 */

import { TimeMachineCard } from "@/components/latest-releases";
import { Skeleton } from "@/components/ui/skeleton";

/** Loading placeholders: iOS first (no codename line), then macOS, OS X. */
const SECTIONS = [
  { cards: 12, codenames: false },
  { cards: 8, codenames: true },
  { cards: 4, codenames: true },
];

/** Builds per version on the wide timeline: roughly iOS, newest first. */
const ROWS = [4, 7, 8, 8, 8, 9, 9, 8, 5, 5, 4, 4, 5, 2, 2, 2, 4, 2, 3];

/** Placeholder widths that vary but don't flicker between renders. */
const widths = ["w-12", "w-14", "w-16", "w-10", "w-14"];

export function HomeSkeleton({
  grid,
  section,
  sectionTitle,
}: {
  /** The page's own classes, so the placeholders line up exactly. */
  grid: string;
  section: string;
  sectionTitle: string;
}) {
  return (
    <div aria-busy="true" aria-label="Loading builds">
      {/* Up to very wide screens. */}
      <div className="min-[1800px]:hidden">
        {/* Phones: the platform buttons. */}
        <div className="mb-4 flex items-center gap-1 sm:hidden">
          {[8, 12, 10].map((w) => (
            <Skeleton
              key={w}
              className="h-7 rounded-md"
              style={{ width: `${w * 4}px` }}
            />
          ))}
        </div>
        <div className="mx-auto mb-6 grid max-w-[80rem] gap-3 sm:mb-8 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1].map((i) => (
            <div
              key={i}
              className="hidden flex-col rounded-xl border border-border/50 p-5 sm:flex"
            >
              <Skeleton className="h-3 w-20" />
              <Skeleton className="mt-2 h-8 w-24" />
              <Skeleton className="mt-1.5 h-4 w-40" />
              <div className="mt-4 grid grid-cols-3 gap-2">
                {[0, 1, 2].map((j) => (
                  <div key={j}>
                    <Skeleton className="h-3 w-10" />
                    <Skeleton className="mt-1.5 h-5 w-14" />
                  </div>
                ))}
              </div>
              <Skeleton className="mt-4 h-4 w-24" />
            </div>
          ))}
          <TimeMachineCard />
        </div>
        {SECTIONS.map(({ cards, codenames }, s) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder sections
          <section key={s} className={section}>
            <div className={sectionTitle}>
              <Skeleton className="h-7 w-20" />
              <Skeleton className="h-4 w-16" />
            </div>
            <div className={grid}>
              {Array.from({ length: cards }, (_, i) => (
                <div
                  // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder cards
                  key={i}
                  className="rounded-lg border border-border/50 p-3"
                >
                  {/* Only cards with a codename ("macOS Tahoe") have the
                      small label line; iOS cards are just version + build. */}
                  {codenames && <Skeleton className="mb-1 h-4 w-24" />}
                  <div className="flex items-center justify-between gap-2">
                    <Skeleton className="h-6 w-14" />
                    <Skeleton className="h-4 w-16" />
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>

      {/* Very wide screens: as directory-tabs.tsx and release-timeline.tsx. */}
      <div className="hidden min-[1800px]:block">
        <div className="grid grid-cols-[minmax(0,1fr)_26rem] items-start gap-x-8 min-[2400px]:grid-cols-[minmax(0,1fr)_minmax(0,0.6fr)]">
          <ol>
            {ROWS.map((count, i) => (
              <li
                // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder rows
                key={i}
                className="relative grid grid-cols-[minmax(0,1fr)_6.5rem] gap-x-6 pb-3 min-[2400px]:grid-cols-[minmax(0,1fr)_8rem] min-[2400px]:pb-4"
              >
                <span
                  aria-hidden="true"
                  className={`absolute right-[calc(6.5rem-6px)] w-px bg-border min-[2400px]:right-[calc(8rem-6px)] ${i === 0 ? "top-4" : "top-0"} ${i === ROWS.length - 1 ? "h-4" : "bottom-0"}`}
                />
                <div className="col-start-2 row-start-1 flex items-start gap-2.5 pt-1.5">
                  <span className="relative z-10 mt-1 h-[11px] w-[11px] shrink-0 rounded-full border-2 border-muted-foreground/40 bg-background" />
                  <Skeleton className="h-5 w-7" />
                </div>
                <ul className="col-start-1 row-start-1 flex flex-wrap justify-end gap-1 min-[2400px]:gap-1.5">
                  {Array.from({ length: count }, (_, j) => (
                    <li
                      // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder builds
                      key={j}
                      className="w-[6.5rem] px-2 py-1 min-[2400px]:w-[8.5rem] min-[2400px]:px-2.5 min-[2400px]:py-1.5"
                    >
                      <Skeleton
                        className={`h-4 ${widths[(i + j) % widths.length]}`}
                      />
                      <Skeleton className="mt-1 h-3 w-14" />
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>

          <div className="space-y-7">
            <Skeleton className="h-9 w-40 rounded-full" />
            <Skeleton className="h-5 w-64" />
            <div className="flex gap-10">
              {[0, 1, 2].map((i) => (
                <div key={i}>
                  <Skeleton className="h-7 w-16" />
                  <Skeleton className="mt-1.5 h-3 w-10" />
                </div>
              ))}
            </div>
            <div className="space-y-2">
              <Skeleton className="h-3 w-28" />
              {Array.from({ length: 8 }, (_, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder topics
                <Skeleton key={i} className="h-3 max-w-[30rem]" />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
