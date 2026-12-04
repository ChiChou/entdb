"use client";

/**
 * The home page's search: entitlement keys and binary paths, in the latest
 * build of each platform (iOS, macOS). Each build's record lists every key
 * (with how many binaries have it) and every path; the two are fetched the
 * first time a search runs (about 150 KB compressed), then matched here.
 *
 * Results replace the timeline while there's a query (?q=, so a search can
 * be linked). A key opens the binaries that have it; a path, the binary's
 * entitlements; either in the build it was found in, one link per platform.
 */

import { Check } from "lucide-react";
import Link from "next/link";
import { Fragment, useEffect, useMemo, useState } from "react";

import { getPlatformName } from "@/components/oslist";
import { Skeleton } from "@/components/ui/skeleton";
import { createEngine } from "@/lib/engine";
import { versionTag } from "@/lib/os-version";
import type { OS } from "@/lib/types";

/** The platforms searched, in the order their links are listed. */
const PLATFORMS = ["iOS", "mac"];

/** Results shown before "Show all". */
const FIRST = 50;

/** A search shorter than this would match nearly everything. */
export const MIN_QUERY = 2;

interface Source {
  group: string;
  os: OS;
}

/** One key or path, and where it is (with the key's binary count). */
interface Entry {
  name: string;
  lower: string;
  in: { source: Source; count?: number }[];
}

interface Index {
  sources: Source[];
  keys: Entry[];
  paths: Entry[];
}

let loading: Promise<Index> | null = null;

/** Built once per page load, on the first search. */
function loadIndex(): Promise<Index> {
  loading ??= (async () => {
    const sources: Source[] = [];
    const keys = new Map<string, Entry>();
    const paths = new Map<string, Entry>();
    const add = (
      map: Map<string, Entry>,
      name: string,
      source: Source,
      count?: number,
    ) => {
      let entry = map.get(name);
      if (!entry) {
        entry = { name, lower: name.toLowerCase(), in: [] };
        map.set(name, entry);
      }
      entry.in.push({ source, count });
    };
    const records = await Promise.all(
      PLATFORMS.map(async (group) => {
        const engine = await createEngine(group);
        // listOS is oldest first: the latest is the last.
        const os = (await engine.listOS()).at(-1);
        if (!os) return null;
        const tag = versionTag(os);
        const [counts, list] = await Promise.all([
          engine.getKeyCounts(tag),
          engine.getPaths(tag),
        ]);
        return { source: { group, os }, counts, list };
      }),
    );
    for (const record of records) {
      if (!record) continue;
      sources.push(record.source);
      for (const [key, count] of record.counts)
        add(keys, key, record.source, count);
      for (const path of record.list) add(paths, path, record.source);
    }
    return { sources, keys: [...keys.values()], paths: [...paths.values()] };
  })();
  // A failed load can be retried by the next search.
  loading.catch(() => {
    loading = null;
  });
  return loading;
}

const SEGMENT_START = /[./\-_\s]/;

/**
 * Every word must appear. Ranked: the whole name; then a match at the start
 * of a segment (`persona` in com.apple.private.persona-mgmt; a path's own
 * name before its folders); then anywhere; shorter names first.
 */
function search(entries: Entry[], words: string[], isPath: boolean) {
  const hits: { entry: Entry; rank: number }[] = [];
  const query = words.join(" ");
  for (const entry of entries) {
    if (!words.every((word) => entry.lower.includes(word))) continue;
    let rank = 3;
    if (entry.lower === query) rank = 0;
    else {
      const at = entry.lower.indexOf(words[0]);
      if (at === 0 || SEGMENT_START.test(entry.lower[at - 1])) rank = 2;
      if (isPath && rank === 2 && at > entry.lower.lastIndexOf("/")) rank = 1;
      if (!isPath && rank === 2 && at === 0) rank = 1;
    }
    hits.push({ entry, rank });
  }
  hits.sort(
    (a, b) =>
      a.rank - b.rank ||
      a.entry.name.length - b.entry.name.length ||
      a.entry.name.localeCompare(b.entry.name),
  );
  return hits.map((hit) => hit.entry);
}

function keyHref(source: Source, key: string) {
  const os = encodeURIComponent(`${source.group}/${versionTag(source.os)}`);
  return `/os/find?os=${os}&key=${encodeURIComponent(key)}`;
}

function pathHref(source: Source, path: string) {
  const os = encodeURIComponent(`${source.group}/${versionTag(source.os)}`);
  return `/os/bin?os=${os}&path=${encodeURIComponent(path)}`;
}

export function HomeSearch({ query }: { query: string }) {
  const [index, setIndex] = useState<Index | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    loadIndex()
      .then((loaded) => live && setIndex(loaded))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);

  const words = useMemo(
    () => query.toLowerCase().split(/\s+/).filter(Boolean),
    [query],
  );
  const short = words.join(" ").length < MIN_QUERY;

  const results = useMemo(() => {
    if (!index || short) return null;
    return {
      keys: search(index.keys, words, false),
      paths: search(index.paths, words, true),
    };
  }, [index, words, short]);

  return (
    // Set apart from the header as the toolbar is (view-toolbar.tsx).
    <div className="mx-auto max-w-3xl pt-6 [@media(min-height:900px)]:pt-10">
      {failed ? (
        <p className="py-12 text-center text-muted-foreground">
          Couldn't load the builds to search.
        </p>
      ) : short ? (
        <p className="py-12 text-center text-muted-foreground">
          Type at least {MIN_QUERY} characters to search keys and paths.
        </p>
      ) : !index || !results ? (
        <ResultsSkeleton />
      ) : results.keys.length + results.paths.length === 0 ? (
        <p className="py-12 text-center text-muted-foreground">
          No keys or paths match “{query.trim()}” in{" "}
          <Builds sources={index.sources} />.
        </p>
      ) : (
        <div className="space-y-12">
          {results.keys.length > 0 && (
            <ResultList
              sources={index.sources}
              title="Keys"
              entries={results.keys}
              words={words}
              href={keyHref}
              counted
              // Remount (back to the first results) for a new query.
              key={`keys:${query}`}
            />
          )}
          {results.paths.length > 0 && (
            <ResultList
              sources={index.sources}
              title="Paths"
              entries={results.paths}
              words={words}
              href={pathHref}
              paths
              key={`paths:${query}`}
            />
          )}
        </div>
      )}
    </div>
  );
}

/** "iOS 27.3 and macOS 27.3". */
function Builds({ sources }: { sources: Source[] }) {
  return (
    <>
      {sources.map((source, n) => (
        <span key={source.group}>
          {n > 0 && (n === sources.length - 1 ? " and " : ", ")}
          <span className="text-foreground tabular-nums">
            {getPlatformName(source.group)} {source.os.version}
          </span>
        </span>
      ))}
    </>
  );
}

/** Each platform's column: fixed, so they line up down the list. */
const COLUMN = "w-16 shrink-0 text-right sm:w-20";

function ResultList({
  title,
  entries,
  words,
  href,
  counted = false,
  paths = false,
  sources,
}: {
  title: string;
  entries: Entry[];
  words: string[];
  href: (source: Source, name: string) => string;
  /** Keys: each platform's cell is how many binaries have it. */
  counted?: boolean;
  /** Paths: the folders dimmed, the file's own name stands out. */
  paths?: boolean;
  /** The builds searched, one column each, empty where it isn't. */
  sources: Source[];
}) {
  const [all, setAll] = useState(false);
  const shown = all ? entries : entries.slice(0, FIRST);
  return (
    <section>
      {/* The heading names the columns once (the build each is from),
          rather than every row naming its platform. */}
      <header className="mb-1 flex items-end gap-4 border-b border-border pb-2">
        <h2 className="flex min-w-0 flex-1 items-baseline gap-2 text-lg font-semibold">
          {title}
          <span className="text-sm font-normal text-muted-foreground tabular-nums">
            {entries.length}
          </span>
        </h2>
        {/* What the cells are: for keys, counts of binaries (not
            versions, which the column labels are); for paths, a mark where
            the binary is. */}
        <div className="flex flex-col gap-0.5">
          {counted && (
            // Over both columns.
            <span className="text-center text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Binaries
            </span>
          )}
          <div className="flex gap-4">
            {sources.map((source) => (
              <span
                key={source.group}
                title={`The latest ${getPlatformName(source.group)} build, ${source.os.version} (${source.os.build})`}
                className={`${COLUMN} text-xs text-muted-foreground tabular-nums`}
              >
                {getPlatformName(source.group)} {source.os.version}
              </span>
            ))}
          </div>
        </div>
      </header>
      <ul className="divide-y divide-border/50">
        {shown.map((entry) => (
          <li key={entry.name} className="flex items-baseline gap-4 py-2">
            {/* The name opens it where it was first found (iOS first). Long
                names wrap after a / or . (AGENTS.md: no sideways scroll). */}
            <Link
              data-nav-item
              data-search-result
              href={href(entry.in[0].source, entry.name)}
              className="group min-w-0 flex-1 font-mono text-sm leading-relaxed [overflow-wrap:anywhere] hover:text-primary focus-visible:text-primary"
            >
              <Highlight
                text={entry.name}
                words={words}
                dimUntil={paths ? entry.name.lastIndexOf("/") + 1 : 0}
              />
            </Link>
            {sources.map((column) => {
              const found = entry.in.find(
                ({ source }) => source.group === column.group,
              );
              if (!found)
                return (
                  <span
                    key={column.group}
                    aria-hidden="true"
                    className={COLUMN}
                  >
                    {"\u00a0"}
                  </span>
                );
              const { source, count } = found;
              const name = `${getPlatformName(source.group)} ${source.os.version}`;
              return (
                <Link
                  key={column.group}
                  href={href(source, entry.name)}
                  aria-label={
                    count === undefined
                      ? `Open in ${name}`
                      : `${count} ${count === 1 ? "binary" : "binaries"} in ${name}`
                  }
                  title={
                    count === undefined
                      ? `In ${name}`
                      : `${count} ${count === 1 ? "binary" : "binaries"} in ${name}`
                  }
                  className={`${COLUMN} text-sm text-muted-foreground tabular-nums hover:text-foreground hover:underline`}
                >
                  {counted && count !== undefined ? (
                    count
                  ) : (
                    <Check className="ml-auto inline h-3.5 w-3.5" />
                  )}
                </Link>
              );
            })}
          </li>
        ))}
      </ul>
      {entries.length > shown.length && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="mt-3 text-sm text-muted-foreground hover:text-foreground hover:underline"
        >
          Show all {entries.length}
        </button>
      )}
    </section>
  );
}

/** Where a long name may break: after a separator. */
const BREAK_AFTER = /[/.]/;

/**
 * The text with every occurrence of each word marked; the part before
 * `dimUntil` (a path's folders) quieter; a break opportunity after each
 * / and . so a long name wraps between its parts, not inside one.
 */
function Highlight({
  text,
  words,
  dimUntil = 0,
}: {
  text: string;
  words: string[];
  dimUntil?: number;
}) {
  const lower = text.toLowerCase();
  const marked = new Array<boolean>(text.length).fill(false);
  for (const word of words) {
    for (let at = lower.indexOf(word); at !== -1; ) {
      marked.fill(true, at, at + word.length);
      at = lower.indexOf(word, at + word.length);
    }
  }
  // Runs of the same mark and dimness, cut after each separator.
  const parts: { text: string; mark: boolean; dim: boolean; at: number }[] = [];
  for (let i = 0; i < text.length; i++) {
    const last = parts.at(-1);
    const dim = i < dimUntil;
    if (
      last &&
      last.mark === marked[i] &&
      last.dim === dim &&
      !BREAK_AFTER.test(text[i - 1])
    )
      last.text += text[i];
    else parts.push({ text: text[i], mark: marked[i], dim, at: i });
  }
  return (
    <>
      {parts.map((part) => (
        <Fragment key={part.at}>
          {part.at > 0 && BREAK_AFTER.test(text[part.at - 1]) && <wbr />}
          {part.mark ? (
            <mark className="rounded-sm bg-primary/20 text-foreground group-hover:text-primary">
              {part.text}
            </mark>
          ) : (
            <span className={part.dim ? "text-muted-foreground" : undefined}>
              {part.text}
            </span>
          )}
        </Fragment>
      ))}
    </>
  );
}

function ResultsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Searching" className="space-y-12">
      {[8, 4].map((rows, n) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder sections
        <div key={n}>
          <Skeleton className="mb-3 h-6 w-24" />
          {Array.from(
            { length: rows },
            (_, i) => `${40 + ((i * 37) % 45)}%`,
          ).map((width) => (
            // Widths are distinct per row, so they key it.
            <Skeleton key={width} className="my-2.5 h-4" style={{ width }} />
          ))}
        </div>
      ))}
    </div>
  );
}
