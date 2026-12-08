"use client";

/**
 * The home page's search: entitlement keys and binary paths in the latest
 * build of the chosen platform (iOS or macOS: the platform tabs, ?platform=).
 * That build's record lists every key and every path; it's fetched the first time that platform is searched (about
 * 80 KB compressed), then matched here.
 *
 * Results replace the list while there's a query (?q=, so a search can be
 * linked). A key opens the binaries that have it; a path, the binary's
 * entitlements; both in that build.
 *
 * Kept light while typing: the query arrives after a pause (oslist.tsx),
 * the list renders behind typing (a deferred value), and only so many rows
 * at a time ("Show more"): a two-letter query matches thousands.
 */

import Link from "next/link";
import {
  Fragment,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
} from "react";

import { getPlatformName } from "@/components/oslist";
import { Skeleton } from "@/components/ui/skeleton";
import { createEngine } from "@/lib/engine";
import {
  findHref,
  formatQuery,
  type KeyCondition,
  matchQuery,
  parseQuery,
  splitSubject,
} from "@/lib/key-query";
import { versionTag } from "@/lib/os-version";
import type { OS } from "@/lib/types";

/** Rows shown at first, and added by each "Show more". */
const PAGE = 100;

/** A search shorter than this would match nearly everything. */
export const MIN_QUERY = 2;

/** One key or path. */
export interface Entry {
  name: string;
  lower: string;
  /** Keys: how many binaries have it. */
  count?: number;
}

export interface Index {
  group: string;
  os: OS;
  keys: Entry[];
  paths: Entry[];
}

const indexes = new Map<string, Promise<Index>>();

/** A platform's latest build, loaded once per page on its first search. */
export function loadIndex(group: string): Promise<Index> {
  const cached = indexes.get(group);
  if (cached) return cached;
  const loading = (async () => {
    const engine = await createEngine(group);
    // listOS is oldest first: the latest is the last.
    const os = (await engine.listOS()).at(-1);
    if (!os) throw new Error(`No builds for ${group}`);
    const tag = versionTag(os);
    const [keys, paths] = await Promise.all([
      engine.getKeyCounts(tag),
      engine.getPaths(tag),
    ]);
    return {
      group,
      os,
      keys: keys.map(([name, count]) => ({
        name,
        lower: name.toLowerCase(),
        count,
      })),
      paths: paths.map((name) => ({ name, lower: name.toLowerCase() })),
    };
  })();
  indexes.set(group, loading);
  // A failed load can be retried by the next search.
  loading.catch(() => indexes.delete(group));
  return loading;
}

const SEGMENT_START = /[./\-_\s]/;

/**
 * Every word must appear. Ranked: the whole name; then a match at the start
 * of a segment (`persona` in com.apple.private.persona-mgmt; a path's own
 * name before its folders); then anywhere. Alphabetical within each, so a
 * namespace's keys stay together (com.apple.siri.activation, then
 * com.apple.siri.activation.assertion).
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
      (a.entry.lower < b.entry.lower
        ? -1
        : a.entry.lower > b.entry.lower
          ? 1
          : 0),
  );
  return hits.map((hit) => hit.entry);
}

export function HomeSearch({
  query,
  group,
}: {
  query: string;
  /** The platform searched: iOS or mac. */
  group: string;
}) {
  const [index, setIndex] = useState<Index | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    setFailed(false);
    loadIndex(group)
      .then((loaded) => live && setIndex(loaded))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [group]);

  // Typing stays responsive while a long list renders.
  const deferred = useDeferredValue(query);
  const words = useMemo(
    () => deferred.toLowerCase().split(/\s+/).filter(Boolean),
    [deferred],
  );
  const short = words.join(" ").length < MIN_QUERY;
  // This platform's index (switching shows the skeleton till it's in).
  const current = index?.group === group ? index : null;

  const results = useMemo(() => {
    if (!current || short) return null;
    return {
      keys: search(current.keys, words, false),
      paths: search(current.paths, words, true),
    };
  }, [current, words, short]);

  // A find query typed here (lib/key-query.ts): several terms, or one
  // with `=` or `!`, naming keys of this build.
  const findQuery = useMemo(() => {
    const parsed = parseQuery(deferred.trim());
    if (!parsed.ok || !current || parsed.terms.length === 0) return null;
    const { terms } = parsed;
    const queryLike =
      terms.length > 1 || terms.some((t) => t.negate || t.atoms.length > 0);
    if (!queryLike) return null;
    const known = new Set(current.keys.map((k) => k.name));
    const unknown = terms.find((t) => !known.has(t.key));
    return {
      terms,
      unknown: unknown?.key,
      valid: !unknown && splitSubject(terms) !== null,
    };
  }, [current, deferred]);
  const count = useQueryCount(
    current,
    findQuery?.valid ? findQuery.terms : null,
  );

  const build = current && (
    <span className="text-foreground tabular-nums">
      {getPlatformName(current.group)} {current.os.version}
    </span>
  );
  const os = current
    ? encodeURIComponent(`${current.group}/${versionTag(current.os)}`)
    : "";

  return (
    // One readable width, centred: the key grid and the path list share
    // its edges (a very wide screen gets margins, not more columns).
    // Set apart from the header as the toolbar is elsewhere.
    <div
      id="search-results"
      className="mx-auto max-w-[110rem] pt-6 [@media(min-height:900px)]:pt-10"
    >
      {failed ? (
        <p className="py-12 text-center text-muted-foreground">
          Couldn't load the build to search.
        </p>
      ) : words.length === 0 ? (
        // No query yet: what a search covers, following the platform.
        <div className="py-12 text-center text-muted-foreground">
          <p>
            Search entitlement keys and binary paths in{" "}
            {build ?? (
              <span className="text-foreground">{getPlatformName(group)}</span>
            )}
            .
          </p>
          {/* The query syntax: lib/key-query.ts. */}
          <p className="mt-3 text-sm">
            Or find binaries by their keys:{" "}
            <code className="font-mono text-foreground [overflow-wrap:anywhere]">
              KEY KEY=value,value !KEY
            </code>
          </p>
        </div>
      ) : short ? (
        <p className="py-12 text-center text-muted-foreground">
          Type at least {MIN_QUERY} characters to search keys and paths.
        </p>
      ) : !current || !results ? (
        <ResultsSkeleton />
      ) : results.keys.length + results.paths.length === 0 && !findQuery ? (
        <p className="py-12 text-center text-muted-foreground">
          No keys or paths match “{deferred.trim()}” in {build}, the latest
          build.
        </p>
      ) : (
        <>
          <p className="mb-5 text-sm text-muted-foreground">
            In {build}, the latest build.
          </p>
          <div className="space-y-12">
            {findQuery && (
              <QueryResult
                terms={findQuery.terms}
                unknown={findQuery.unknown}
                valid={findQuery.valid}
                count={count}
                href={findHref(decodeURIComponent(os), findQuery.terms)}
              />
            )}
            {results.keys.length > 0 && (
              <ResultList
                title="Keys"
                entries={results.keys}
                words={words}
                href={(key) => findHref(decodeURIComponent(os), key)}
                // Remount (back to the first page) for a new search.
                key={`keys:${group}:${deferred}`}
              />
            )}
            {results.paths.length > 0 && (
              <ResultList
                title="Paths"
                entries={results.paths}
                words={words}
                href={(path) =>
                  `/os/bin?os=${os}&path=${encodeURIComponent(path)}`
                }
                paths
                key={`paths:${group}:${deferred}`}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** How many binaries in the index's build match `terms`; null meanwhile. */
function useQueryCount(index: Index | null, terms: KeyCondition[] | null) {
  const id = terms ? formatQuery(terms) : "";
  const [state, setState] = useState<{ id: string; count: number } | null>(
    null,
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: `id` stands for `terms`
  useEffect(() => {
    if (!index || !terms) return;
    let live = true;
    const tag = versionTag(index.os);
    const keys = [...new Set(terms.map((t) => t.key))];
    createEngine(index.group)
      .then((engine) =>
        Promise.all(keys.map((key) => engine.getValuesForKey(tag, key))),
      )
      .then((maps) => {
        if (!live) return;
        const values = new Map(keys.map((key, i) => [key, maps[i]]));
        setState({ id, count: matchQuery(terms, values).length });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [index, id]);
  return state?.id === id ? state.count : null;
}

/** The typed query, opening the find page with it (Enter: first result). */
function QueryResult({
  terms,
  unknown,
  valid,
  count,
  href,
}: {
  terms: KeyCondition[];
  unknown?: string;
  valid: boolean;
  count: number | null;
  href: string;
}) {
  const text = formatQuery(terms);
  return (
    <section>
      <header className="mb-1 flex items-end gap-4 border-b border-border pb-2">
        <h2 className="text-lg font-semibold">Binaries matching</h2>
      </header>
      {valid ? (
        <Link
          data-nav-item
          data-search-result
          href={href}
          className="group flex items-baseline gap-4 py-2 hover:text-primary focus-visible:text-primary"
        >
          <code className="min-w-0 flex-1 font-mono text-xs leading-relaxed sm:text-sm [overflow-wrap:anywhere]">
            {text}
          </code>
          <span className="shrink-0 text-sm tabular-nums text-muted-foreground group-hover:text-primary">
            {count === null
              ? "Counting…"
              : `${count} ${count === 1 ? "binary" : "binaries"}`}
          </span>
        </Link>
      ) : (
        <p className="py-2 text-sm text-muted-foreground">
          {unknown !== undefined ? (
            <>
              No key{" "}
              <code className="font-mono text-foreground [overflow-wrap:anywhere]">
                {unknown}
              </code>{" "}
              in this build.
            </>
          ) : (
            "A query needs a key the binaries have (one without !)."
          )}
        </p>
      )}
    </section>
  );
}

function ResultList({
  title,
  entries,
  words,
  href,
  paths = false,
}: {
  title: string;
  entries: Entry[];
  words: string[];
  href: (name: string) => string;
  /** Paths: the folders dimmed, the file's own name stands out. */
  paths?: boolean;
}) {
  const [limit, setLimit] = useState(PAGE);
  const shown = entries.slice(0, limit);
  const rest = entries.length - shown.length;
  return (
    <section>
      <header className="mb-1 flex items-end gap-4 border-b border-border pb-2">
        <h2 className="flex min-w-0 flex-1 items-baseline gap-2 text-lg font-semibold">
          {title}
          <span className="text-sm font-normal text-muted-foreground tabular-nums">
            {entries.length}
          </span>
        </h2>
      </header>
      {/* Keys (short) in as many columns as fit; paths (long) one a line,
          across the page. */}
      <ul
        className={
          paths
            ? "divide-y divide-border/50"
            : // Columns wide enough for most keys on one line (three or
              // four in the width above), read down like an index: the
              // order is alphabetical.
              "columns-[26rem] gap-x-10 pt-1"
        }
      >
        {shown.map((entry) => (
          <li
            key={entry.name}
            className={paths ? "py-2" : "break-inside-avoid py-1"}
          >
            {/* Long names wrap after a / or . (AGENTS.md: no sideways
                scroll). */}
            <Link
              data-nav-item
              data-search-result
              href={href(entry.name)}
              className="group block font-mono text-xs leading-relaxed sm:text-sm [overflow-wrap:anywhere] hover:text-primary focus-visible:text-primary"
            >
              <Highlight
                text={entry.name}
                words={words}
                dimUntil={paths ? entry.name.lastIndexOf("/") + 1 : 0}
              />
            </Link>
          </li>
        ))}
      </ul>
      {rest > 0 && (
        <button
          type="button"
          onClick={() => setLimit((n) => n + PAGE)}
          className="mt-3 text-sm text-muted-foreground hover:text-foreground hover:underline"
        >
          Show {Math.min(PAGE, rest)} more{" "}
          <span className="tabular-nums">({rest} left)</span>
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
