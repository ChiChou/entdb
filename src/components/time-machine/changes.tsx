"use client";

/**
 * The Time Machine's Changes panel: the selected release's added and
 * removed keys, each linking to its find page.
 */

import Link from "next/link";

import type { BuildStats } from "@/lib/engine/types";
import type { OS } from "@/lib/types";
import { cn } from "@/lib/utils";

import { findHref } from "./data";

export function ChangeLists({
  group,
  builds,
  stats,
  index,
}: {
  group: string;
  builds: OS[];
  stats: BuildStats[];
  index: number;
}) {
  const os = builds[index];
  const current = stats[index];
  return (
    <div className="grid gap-4">
      <KeyList
        // The panel's title names the release: the lists don't repeat it.
        title={index === 0 ? "The first release here" : "Added"}
        keys={index === 0 ? [] : current.added}
        group={group}
        os={os}
        tone="added"
      />
      <KeyList
        title="Removed"
        keys={index === 0 ? [] : current.removed}
        group={group}
        os={index > 0 ? builds[index - 1] : os}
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
