"use client";

/**
 * The Time Machine's Changes panel: the selected release's added and
 * removed keys, each linking to its find page.
 */

import type { OS } from "@/lib/types";
import { cn } from "@/lib/utils";
import Link from "next/link";

import { type TimeMachineData, findHref, previousOf } from "./data";

export function ChangeLists({
  data,
  index,
}: {
  data: TimeMachineData;
  index: number;
}) {
  const { builds, stats, groups } = data;
  const os = builds[index];
  const current = stats[index];
  const before = previousOf(data, index);
  if (before === null) {
    // The first release of a group: nothing it was compared with. On the
    // Mac line that is also where OS X became macOS (never diffed).
    return (
      <p className="text-sm text-muted-foreground">
        {index === 0
          ? "The first release here: nothing before it to compare with."
          : `Changes since ${builds[index - 1].version} aren't recorded: OS X and macOS are kept apart in the data.`}
      </p>
    );
  }
  return (
    <div className="grid gap-4">
      <KeyList
        // The panel's title names the release: the lists don't repeat it.
        title="Added"
        keys={current.added}
        group={groups[index]}
        os={os}
        tone="added"
      />
      <KeyList
        title="Removed"
        keys={current.removed}
        group={groups[before]}
        os={builds[before]}
        tone="removed"
      />
    </div>
  );
}

function KeyList({
  title,
  keys,
  group,
  os,
  tone,
}: {
  title: string;
  keys: string[];
  group: string;
  os: OS;
  tone: "added" | "removed";
}) {
  return (
    <section className="min-w-0">
      <h2 className="text-sm font-medium">
        {title}{" "}
        <span
          className={cn(
            "font-normal tabular-nums",
            tone === "added"
              ? "text-emerald-600 dark:text-emerald-400"
              : "text-red-600 dark:text-red-400",
          )}
        >
          {tone === "added" ? "+" : "−"}
          {keys.length}
        </span>
      </h2>
      <ul className="mt-2 max-h-72 space-y-0.5 overflow-y-auto font-mono text-xs">
        {keys.map((key) => (
          <li key={key}>
            <Link
              href={findHref(group, os, key)}
              className="block truncate rounded px-1 py-0.5 hover:bg-accent"
              title={key}
            >
              {key}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
