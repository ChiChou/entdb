/**
 * The home page while its lists load, shaped like what it becomes
 * (oslist.tsx, directory-tabs.tsx, release-timeline.tsx), so nothing jumps
 * when they arrive: the view toolbar, then the timeline (centred at its
 * width; beside it the panel, on very wide screens), or the grid.
 */

import { Skeleton } from "@/components/ui/skeleton";

/** Builds per version on the timeline: roughly iOS, newest first. */
const ROWS = [4, 7, 8, 8, 8, 9, 9, 8, 5, 5, 4, 4, 5, 2, 2, 2, 4, 2, 3];

/** Placeholder widths that vary but don't flicker between renders. */
const widths = ["w-12", "w-14", "w-16", "w-10", "w-14"];

/** The view toolbar's shape (view-toolbar.tsx). */
function ToolbarSkeleton() {
  return (
    // Shaped like the toolbar (view-toolbar.tsx): one centred group.
    <div className="col-span-full mb-10 flex flex-wrap items-center justify-center gap-2 [@media(min-height:900px)]:mb-14">
      <Skeleton className="h-9 w-20 rounded-lg sm:w-[13.5rem]" />
      <Skeleton className="h-9 w-[9.5rem] rounded-lg" />
      <Skeleton className="h-9 w-36 rounded-lg" />
    </div>
  );
}

/** The grid view's sections (grid-view.tsx): iOS, macOS, OS X. */
const SECTIONS = [
  { cards: 12, codenames: false },
  { cards: 8, codenames: true },
  { cards: 4, codenames: true },
];

export function HomeSkeleton({ grid = false }: { grid?: boolean }) {
  if (grid)
    return (
      <div aria-busy="true" aria-label="Loading builds">
        <ToolbarSkeleton />
        {SECTIONS.map(({ cards, codenames }, n) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder sections
          <section key={n} className="mt-10 first:mt-0">
            <Skeleton className="mb-3 h-7 w-32" />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {Array.from({ length: cards }, (_, i) => (
                <div
                  // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder cards
                  key={i}
                  className="rounded-lg border border-border/50 p-3"
                >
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
    );
  return (
    <div aria-busy="true" aria-label="Loading builds">
      <div>
        <div className="grid grid-cols-1 items-start min-[1800px]:grid-cols-[minmax(0,1fr)_26rem] min-[1800px]:gap-x-10 min-[2400px]:grid-cols-[minmax(0,1fr)_40rem] min-[2400px]:gap-x-16">
          <ToolbarSkeleton />
          <ol className="w-[var(--tw)] max-w-full">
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
                <ul className="col-start-1 row-start-1 flex flex-row-reverse flex-wrap-reverse gap-1 min-[2400px]:gap-1.5">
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

          <div className="hidden space-y-7 min-[1800px]:block">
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
