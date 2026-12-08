"use client";

import {
  ArrowLeft,
  Check,
  ChevronRight,
  CircleMinus,
  CirclePlus,
  Copy,
  FolderTree,
  GitCompare,
  ListFilter,
  Search,
  Table,
  X,
} from "lucide-react";
import Link from "next/link";
import { redirect, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { DownloadButton } from "@/components/download-button";
import { ExpandAllToggle } from "@/components/expand-all-toggle";
import FileSystem, { type PathStatus } from "@/components/filesystem";
import { HeaderPortal } from "@/components/header-portal";
import { KeyConditions } from "@/components/key-conditions";
import PathTable, { type TableSort } from "@/components/path-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ValueConditions, ValueFilter } from "@/components/value-filter";
import { useQueryFilter } from "@/hooks/use-query-filter";
import { createEngine } from "@/lib/engine";
import { atomOf, isUniform, matchesAtoms } from "@/lib/entitlement-value";
import { exportFilename, plainList, unifiedDiff } from "@/lib/export";
import {
  KEY_TRANSITION_NAME,
  type KeysReturn,
  keysPageFor,
  requestScrollRestore,
} from "@/lib/key-navigation";
import {
  type ConditionValues,
  conditionsLoaded,
  formatQuery,
  type KeyCondition,
  meetsAll,
  readableSearch,
  readQuery,
  splitSubject,
} from "@/lib/key-query";
import { navigate } from "@/lib/navigate";
import { compareOSVersion, matchesVersion, versionTag } from "@/lib/os-version";
import type { OS } from "@/lib/types";
import { cn } from "@/lib/utils";

const FILTER_INPUT_ID = "path-filter";

/**
 * Placeholder tree (depth, isFolder) shaped like FileSystem: a couple of
 * top-level folders open with files and a nested folder.
 */
const TREE_SKELETON: [number, boolean][] = [
  [0, true],
  [1, false],
  [1, false],
  [1, false],
  [1, false],
  [0, true],
  [1, true],
  [2, false],
  [2, false],
  [1, true],
  [1, false],
  [0, true],
  [1, false],
  [1, false],
];

function keysUrlFor(os: string, ns: string) {
  const query = new URLSearchParams({ os });
  if (ns) query.set("ns", ns);
  return `/os/keys?${query.toString()}`;
}

/** Binaries with a key in a build, mapped to their values (empty if none). */
async function valuesForKey(group: string, build: string, key: string) {
  const engine = await createEngine(group);
  return engine.getValuesForKey(build, key);
}

const NO_VALUES = new Map<string, unknown>();

/** Each condition key's values in a build. */
async function conditionValues(
  group: string,
  build: string,
  keys: string[],
): Promise<ConditionValues> {
  const maps = await Promise.all(
    keys.map((k) => valuesForKey(group, build, k)),
  );
  return new Map(keys.map((k, i) => [k, maps[i]]));
}

/**
 * Condition values for `build`, refetched only when the condition keys
 * change (not their atoms or has/lacks). null while loading.
 */
function useConditionValues(
  group: string,
  build: string | null,
  conditions: KeyCondition[],
) {
  const keys = conditions.map((c) => c.key).join("\n");
  const [state, setState] = useState<{
    id: string;
    values: ConditionValues;
  } | null>(null);
  const [error, setError] = useState(false);
  const id = `${group}/${build}\n${keys}`;
  useEffect(() => {
    if (!build) return;
    let cancelled = false;
    setError(false);
    conditionValues(group, build, keys ? keys.split("\n") : [])
      .then((values) => {
        if (!cancelled) setState({ id, values });
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [group, build, keys, id]);
  return {
    values: build && state?.id === id ? state.values : null,
    error,
  };
}

/**
 * ?os=…&query=… (lib/key-query.ts). A fresh page per build and subject
 * key: the filters, conditions and toggles are read from the URL once, so
 * going to another key's page (a link from a condition, the version
 * switcher) must not keep the previous page's.
 */
export default function FindByKey() {
  const params = useSearchParams();
  const os = params.get("os");
  const parsed = readQuery(params);
  if (!os || !parsed) redirect("/404");
  if (!parsed.ok) {
    return (
      <QueryProblem
        query={params.get("query") ?? ""}
        message={parsed.error}
        at={parsed.at}
      />
    );
  }
  const split = splitSubject(parsed.terms);
  if (!split) {
    return (
      <QueryProblem
        query={params.get("query") ?? ""}
        message="the query needs a key the binaries have (one without !)"
      />
    );
  }
  return (
    <FindByKeyPage
      key={`${os}\n${split.subject.key}`}
      os={os}
      subject={split.subject}
      initialConditions={split.conditions}
    />
  );
}

function QueryProblem({
  query,
  message,
  at,
}: {
  query: string;
  message: string;
  at?: number;
}) {
  return (
    <div className="py-12 text-center">
      <p className="text-muted-foreground">Couldn&apos;t read this query:</p>
      <p className="mt-3 break-all font-mono text-sm">
        {at === undefined ? (
          query
        ) : (
          <>
            {query.slice(0, at)}
            <span className="rounded bg-destructive/15 text-destructive">
              {query.slice(at, at + 1) || "\u00a0"}
            </span>
            {query.slice(at + 1)}
          </>
        )}
      </p>
      <p className="mt-2 text-sm text-destructive">{message}</p>
    </div>
  );
}

function FindByKeyPage({
  os,
  subject,
  initialConditions,
}: {
  os: string;
  subject: KeyCondition;
  initialConditions: KeyCondition[];
}) {
  const params = useSearchParams();
  const router = useRouter();
  const key = subject.key;

  const [group, build] = os.split("/");
  const compareWith = params.get("diff");
  // The subject's value atoms (KEY=a,b: binaries whose value contains
  // both) and the other terms. Local state, so quick successive picks
  // never read a stale URL; written back as ?query= with replaceState.
  const [selectedAtoms, setSelectedAtomsState] = useState(subject.atoms);
  const [conditions, setConditionsState] = useState(initialConditions);
  const latest = useRef({
    atoms: subject.atoms,
    conditions: initialConditions,
  });
  const writeQuery = useCallback(
    (atoms: string[], next: KeyCondition[]) => {
      latest.current = { atoms, conditions: next };
      const query = new URLSearchParams(window.location.search);
      query.delete("key");
      query.delete("v");
      query.set("query", formatQuery([{ key, negate: false, atoms }, ...next]));
      window.history.replaceState(null, "", `?${readableSearch(query)}`);
    },
    [key],
  );
  const setConditions = useCallback(
    (next: KeyCondition[]) => {
      setConditionsState(next);
      writeQuery(latest.current.atoms, next);
    },
    [writeQuery],
  );
  // An old ?key=…&v=… link: rewrite it as ?query=.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("key")) {
      writeQuery(latest.current.atoms, latest.current.conditions);
    }
  }, [writeQuery]);

  useEffect(() => {
    document.title = `Find "${key}" in ${os} - Entitlement Database`;
  });

  const [loading, setLoading] = useState(true);
  const [values, setValues] = useState(NO_VALUES);
  const [versions, setVersions] = useState<OS[]>([]);
  const [compareValues, setCompareValues] = useState<Map<
    string,
    unknown
  > | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareError, setCompareError] = useState(false);
  const [changesOnly, setChangesOnlyState] = useState(
    () => params.get("changes") === "1",
  );
  const [copied, setCopied] = useState(false);
  const [expandAll, setExpandAll] = useState<boolean | null>(null);
  const { keyword, setKeyword, debouncedKeyword } = useQueryFilter();
  // Tree or table (?view=table), and the table's sort (?sort=…). Local
  // state, written to the URL with replaceState like the other toggles.
  const [view, setViewState] = useState<"tree" | "table">(() =>
    params.get("view") === "table" ? "table" : "tree",
  );
  const [sort, setSortState] = useState<TableSort>(() => {
    const value = params.get("sort");
    return value === "-path" || value === "value" || value === "-value"
      ? value
      : "path";
  });
  const writeParam = useCallback((name: string, value: string | null) => {
    const next = new URLSearchParams(window.location.search);
    if (value) next.set(name, value);
    else next.delete(name);
    window.history.replaceState(null, "", `?${readableSearch(next)}`);
  }, []);
  const setView = (value: "tree" | "table") => {
    setViewState(value);
    writeParam("view", value === "table" ? "table" : null);
  };
  const setSort = useCallback(
    (value: TableSort) => {
      setSortState(value);
      writeParam("sort", value === "path" ? null : value);
    },
    [writeParam],
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      valuesForKey(group, build, key),
      createEngine(group).then((engine) =>
        engine.listOS().catch(() => [] as OS[]),
      ),
    ])
      .then(([result, list]) => {
        if (cancelled) return;
        setValues(result);
        setVersions([...list].sort(compareOSVersion));
      })
      .catch(() => {
        if (!cancelled) setValues(NO_VALUES);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [group, build, key]);

  const currentVersion = versions.find((v) => matchesVersion(v, build));
  const compareVersion = compareWith
    ? versions.find((v) => matchesVersion(v, compareWith))
    : undefined;
  const activeCompare =
    compareVersion && compareVersion !== currentVersion ? compareVersion : null;

  useEffect(() => {
    let cancelled = false;
    if (!activeCompare) {
      setCompareValues(null);
      setCompareLoading(false);
      setCompareError(false);
      return;
    }
    setCompareValues(null);
    setCompareLoading(true);
    setCompareError(false);
    valuesForKey(group, versionTag(activeCompare), key)
      .then((result) => {
        if (!cancelled) setCompareValues(result);
      })
      .catch(() => {
        if (!cancelled) setCompareError(true);
      })
      .finally(() => {
        if (!cancelled) setCompareLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [group, key, activeCompare]);

  const current = useConditionValues(group, build, conditions);
  const compared = useConditionValues(
    group,
    activeCompare ? versionTag(activeCompare) : null,
    conditions,
  );
  const conditionsReady = conditionsLoaded(conditions, current.values);

  // Binaries with the key that meet every condition, in each build.
  const paths = useMemo(
    () =>
      current.values
        ? [...values.keys()].filter((path) =>
            meetsAll(conditions, path, current.values as ConditionValues),
          )
        : [],
    [conditions, current.values, values],
  );
  const comparePaths = useMemo(
    () =>
      compareValues && compared.values
        ? [...compareValues.keys()].filter((path) =>
            meetsAll(conditions, path, compared.values as ConditionValues),
          )
        : null,
    [compareValues, compared.values, conditions],
  );
  const diffReady =
    Boolean(activeCompare) &&
    comparePaths !== null &&
    conditionsLoaded(conditions, compared.values);

  // With conditions, gained and lost mean starting or ceasing to match
  // them all, not only the key itself.
  const { added, removed } = useMemo(() => {
    if (!diffReady || !comparePaths) return { added: [], removed: [] };
    const before = new Set(comparePaths);
    const after = new Set(paths);
    return {
      added: paths.filter((path) => !before.has(path)),
      removed: comparePaths.filter((path) => !after.has(path)),
    };
  }, [comparePaths, diffReady, paths]);

  // Each condition key's values among the binaries the other conditions
  // leave, for that condition's value suggestions.
  const conditionValuesFor = useCallback(
    (i: number) => {
      const map = current.values?.get(conditions[i]?.key);
      if (!current.values || !map) return [];
      const out: unknown[] = [];
      for (const path of values.keys()) {
        if (map.has(path) && meetsAll(conditions, path, current.values, i)) {
          out.push(map.get(path));
        }
      }
      return out;
    },
    [conditions, current.values, values],
  );
  const loadKeys = useCallback(
    () =>
      createEngine(group)
        .then((engine) => engine.getKeyCounts(build))
        .then((keys) => keys.sort((a, b) => b[1] - a[1])),
    [group, build],
  );

  // A lost binary shows (and filters by) its value in the compared build.
  const valueFor = useCallback(
    (path: string) =>
      values.has(path) ? values.get(path) : compareValues?.get(path),
    [compareValues, values],
  );

  // Every binary's value, for the value filter's suggestions.
  const allValues = useMemo(
    () => [...paths, ...removed].map(valueFor),
    [paths, removed, valueFor],
  );
  // `true` everywhere: say it once instead of on every row.
  const uniformValue = useMemo(
    () => (isUniform(allValues) ? allValues[0] : undefined),
    [allValues],
  );
  const hasValues = allValues.length > 0 && uniformValue === undefined;

  const setSelectedAtoms = useCallback(
    (atoms: string[]) => {
      setSelectedAtomsState(atoms);
      writeQuery(atoms, latest.current.conditions);
    },
    [writeQuery],
  );

  const showChanges = changesOnly && diffReady;

  // Lost binaries stay in the tree (marked) so changes show in place.
  const { list, statusOf } = useMemo(() => {
    const addedSet = new Set(added);
    const removedSet = new Set(removed);
    const all = showChanges ? [...added, ...removed] : [...paths, ...removed];
    const kw = debouncedKeyword.toLowerCase();
    return {
      list: all.filter(
        (path) =>
          (!kw || path.toLowerCase().includes(kw)) &&
          matchesAtoms(valueFor(path), selectedAtoms),
      ),
      statusOf: (path: string): PathStatus | undefined =>
        addedSet.has(path)
          ? "added"
          : removedSet.has(path)
            ? "removed"
            : undefined,
    };
  }, [
    added,
    debouncedKeyword,
    paths,
    removed,
    selectedAtoms,
    showChanges,
    valueFor,
  ]);

  const setParam = (name: string, value: string | null) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(name, value);
    else next.delete(name);
    navigate(router, `/os/find?${readableSearch(next)}`, {
      replace: true,
      scroll: false,
    });
  };

  const setChangesOnly = (value: boolean) => {
    setChangesOnlyState(value);
    const next = new URLSearchParams(window.location.search);
    if (value) next.set("changes", "1");
    else next.delete("changes");
    window.history.replaceState(null, "", `?${readableSearch(next)}`);
  };

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  const isFiltering = debouncedKeyword.length > 0 || selectedAtoms.length > 0;
  // Narrowed views (filter, changes only) open every folder; otherwise the
  // tree starts with top-level folders open, as before.
  const narrowed = isFiltering || showChanges;
  useEffect(() => {
    setExpandAll(narrowed ? true : null);
  }, [narrowed]);

  const [keysReturn, setKeysReturn] = useState<KeysReturn | null>(null);
  // sessionStorage is client-only; read it after hydration.
  useEffect(() => setKeysReturn(keysPageFor(key, os)), [key, os]);

  const namespace = key.includes(".") ? key.slice(0, key.lastIndexOf(".")) : "";
  const backUrl = keysReturn?.url ?? keysUrlFor(os, namespace);
  const backNs = keysReturn
    ? (new URLSearchParams(keysReturn.url.split("?")[1] ?? "").get("ns") ?? "")
    : namespace;
  const compareOs = activeCompare
    ? `${group}/${versionTag(activeCompare)}`
    : os;

  // Stable props for the (memoized) tree: inline functions made every
  // render, e.g. each keystroke in the filter, re-render all of its rows.
  const osFor = useCallback(
    (path: string) => (statusOf(path) === "removed" ? compareOs : undefined),
    [compareOs, statusOf],
  );
  const pickValue = useCallback(
    (atom: string) =>
      setSelectedAtoms(
        selectedAtoms.includes(atom)
          ? selectedAtoms.filter((a) => a !== atom)
          : [...selectedAtoms, atom],
      ),
    [selectedAtoms, setSelectedAtoms],
  );

  /** Keys page at namespace `ns`, keeping an active comparison. */
  const keysUrl = (ns: string) => {
    const query = new URLSearchParams({ os });
    if (ns) query.set("ns", ns);
    if (activeCompare) query.set("diff", versionTag(activeCompare));
    return `/os/keys?${query.toString()}`;
  };

  // All keys › [namespace the user came from] › the key's namespace.
  const crumbs: { ns: string; label: string }[] = [
    { ns: "", label: "All keys" },
  ];
  if (backNs && backNs !== namespace)
    crumbs.push({ ns: backNs, label: backNs });
  if (namespace)
    crumbs.push({
      ns: namespace,
      label:
        backNs && namespace.startsWith(`${backNs}.`)
          ? namespace.slice(backNs.length + 1)
          : namespace,
    });

  const returnToKeys = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (!keysReturn) return;
    requestScrollRestore(keysReturn);
    // Same tab, straight from the keys page: go back in history.
    if (
      window.history.length > 1 &&
      event.button === 0 &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.shiftKey
    ) {
      event.preventDefault();
      router.back();
    }
  };

  const filterControls = (
    <>
      <div className="relative w-full 2xl:w-[32rem]">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id={FILTER_INPUT_ID}
          type="text"
          placeholder="Filter binaries..."
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          className="pl-9 pr-9"
        />
        {!keyword && (
          <kbd
            className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border bg-muted px-1.5 font-mono text-[11px] text-muted-foreground sm:block"
            title="Press / to filter"
          >
            /
          </kbd>
        )}
        {keyword && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setKeyword("")}
            className="absolute right-1 top-1/2 h-7 w-7 -translate-y-1/2 p-0"
            aria-label="Clear filter"
          >
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>
    </>
  );

  // The listed paths (after filters) as text: one per line, or, while
  // comparing, a diff from the compared build to this one.
  const exportAsDiff = diffReady && activeCompare !== null;
  const exportText = () => {
    if (!exportAsDiff || !activeCompare) return plainList(list);
    const name = (tag: string) => `${group}/${tag}/${key}.txt`;
    return unifiedDiff({
      from: name(versionTag(activeCompare)),
      to: name(build),
      summary: [
        `Binaries with ${key}: ${group} ${currentVersion?.version ?? build} vs ${activeCompare.version}`,
        ...(conditions.length
          ? [
              `Query: ${formatQuery([{ key, negate: false, atoms: selectedAtoms }, ...conditions])}`,
            ]
          : []),
      ],
      entries: list.map((path) => ({
        line: path,
        status: statusOf(path) ?? "same",
      })),
    });
  };
  const exportName = exportFilename(
    [
      key,
      exportAsDiff && activeCompare
        ? `${versionTag(activeCompare)}-to-${build}`
        : build,
      conditions.length > 0 && `and-${conditions.length}`,
      showChanges && "changes",
      isFiltering && "filtered",
      "paths",
    ],
    exportAsDiff ? "diff" : "txt",
  );

  // Versions grouped by major for the compare picker.
  const versionGroups = useMemo(() => {
    const groups = new Map<string, OS[]>();
    for (const version of versions) {
      if (version === currentVersion) continue;
      const major = version.version.split(".")[0];
      const list = groups.get(major);
      if (list) list.push(version);
      else groups.set(major, [version]);
    }
    return [...groups];
  }, [currentVersion, versions]);

  return (
    <div className="flex h-full flex-col">
      <HeaderPortal>{filterControls}</HeaderPortal>

      {/* Where this key lives, styled like the keys page's own path. The
          arrow, and the crumb the user came from, return to exactly where
          they were (namespace, filter, comparison, scroll). */}
      <nav
        aria-label="Breadcrumb"
        // One line: a long namespace ends in an ellipsis (full name in its
        // title) rather than wrapping away from its chevron.
        className="mb-1.5 flex min-w-0 items-center gap-x-1 text-sm"
      >
        <Link
          href={backUrl}
          onClick={returnToKeys}
          aria-label="Back to keys"
          title="Back to keys"
          className="mr-1 shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
        </Link>
        {crumbs.map((crumb, i) => (
          <span
            key={crumb.ns || "(all)"}
            className={cn(
              "flex min-w-0 items-center gap-1",
              i < crumbs.length - 1 && "shrink-0",
            )}
          >
            {i > 0 && (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" />
            )}
            <Link
              href={crumb.ns === backNs ? backUrl : keysUrl(crumb.ns)}
              onClick={crumb.ns === backNs ? returnToKeys : undefined}
              title={crumb.ns || "All keys"}
              className={cn(
                "truncate rounded px-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
                crumb.ns && "font-mono",
              )}
            >
              {crumb.label}
            </Link>
          </span>
        ))}
      </nav>

      {/* Key context: what we're looking at, and where it lives. */}
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-0 items-center gap-1">
          <code
            data-key-title
            // The clicked key on the keys page morphs into this title.
            style={{ viewTransitionName: KEY_TRANSITION_NAME }}
            className="break-all font-mono text-base font-semibold"
          >
            {key}
          </code>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard
                .writeText(key)
                .then(() => setCopied(true))
                .catch(() => {});
            }}
            className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            aria-label={copied ? "Copied" : "Copy key"}
            title={copied ? "Copied" : "Copy key"}
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-sm sm:ml-auto sm:justify-end">
          {/* The version is in the header's switcher; not repeated here. */}
          {!loading && conditionsReady && (
            <span
              className="tabular-nums text-muted-foreground"
              title={
                conditions.length > 0
                  ? `${values.size} with this key; ${paths.length} meet the conditions`
                  : undefined
              }
            >
              {isFiltering
                ? `${list.length} of ${paths.length}`
                : conditions.length > 0
                  ? `${paths.length} of ${values.size}`
                  : paths.length}{" "}
              {(isFiltering ? paths.length : values.size) === 1
                ? "binary"
                : "binaries"}
            </span>
          )}
          {/* The table has a Value column even when every value is the same,
              so the summary is only for the tree. */}
          {!loading && uniformValue !== undefined && view === "tree" && (
            <span
              className="inline-flex items-center gap-1.5 text-muted-foreground"
              title="Every binary has this value"
            >
              all
              <code className="rounded bg-value/8 px-1.5 font-mono text-xs leading-5 text-value ring-1 ring-inset ring-value/15">
                {typeof uniformValue === "string"
                  ? `"${uniformValue}"`
                  : atomOf(uniformValue)}
              </code>
            </span>
          )}

          {!loading && list.length > 0 && (
            <div className="inline-flex rounded-md border border-border p-0.5">
              {(
                [
                  ["tree", "Tree", FolderTree],
                  ["table", "Table", Table],
                ] as const
              ).map(([value, label, Icon]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={view === value}
                  onClick={() => setView(value)}
                  className={cn(
                    "inline-flex h-6 items-center gap-1 rounded px-1.5 text-xs transition-colors",
                    view === value
                      ? "bg-accent text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}
            </div>
          )}

          {!loading && hasValues && (
            <ValueFilter
              values={allValues}
              selected={selectedAtoms}
              onChange={setSelectedAtoms}
            />
          )}

          {compareLoading && (
            <span className="text-muted-foreground">Comparing…</span>
          )}
          {compareError && (
            <span className="text-destructive">Compare unavailable</span>
          )}

          {diffReady && (
            <>
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                <CirclePlus className="h-3.5 w-3.5" />
                {added.length} gained
              </span>
              <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-300">
                <CircleMinus className="h-3.5 w-3.5" />
                {removed.length} lost
              </span>
              {added.length + removed.length > 0 && (
                <Button
                  type="button"
                  variant={changesOnly ? "secondary" : "outline"}
                  size="sm"
                  onClick={() => setChangesOnly(!changesOnly)}
                  className="h-7 gap-1.5 px-2 text-xs"
                  aria-pressed={changesOnly}
                  title="Show only binaries that gained or lost this key"
                >
                  <ListFilter className="h-3.5 w-3.5" />
                  Changed only
                </Button>
              )}
            </>
          )}

          {!loading && list.length > 0 && (
            <DownloadButton
              content={exportText}
              filename={exportName}
              type={exportAsDiff ? "text/x-diff" : "text/plain"}
              label="Export"
              iconOnly
              title={
                exportAsDiff
                  ? "Download these paths as a diff between the two builds"
                  : `Download ${list.length === 1 ? "this path" : `these ${list.length} paths`} as text`
              }
            />
          )}

          {versions.length > 1 && (
            <label className="inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-xs text-muted-foreground has-[select:focus-visible]:ring-2 has-[select:focus-visible]:ring-ring">
              <GitCompare className="h-3.5 w-3.5" />
              <span className="sr-only">Compare with</span>
              <select
                value={activeCompare ? versionTag(activeCompare) : ""}
                onChange={(e) => setParam("diff", e.target.value || null)}
                className="bg-transparent text-foreground outline-none"
              >
                <option value="">Compare with…</option>
                {versionGroups.map(([major, list]) => (
                  <optgroup key={major} label={`${group} ${major}`}>
                    {list.map((version) => (
                      <option
                        key={versionTag(version)}
                        value={versionTag(version)}
                      >
                        {version.version} ({version.build})
                        {version.beta ? " beta" : ""}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              {activeCompare && (
                <button
                  type="button"
                  onClick={() => setParam("diff", null)}
                  className="rounded p-0.5 hover:bg-accent hover:text-foreground"
                  aria-label="Stop comparing"
                  title="Stop comparing"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </label>
          )}
        </div>
      </div>

      <div className="-mt-2 mb-3">
        <KeyConditions
          os={os}
          conditions={conditions}
          onChange={setConditions}
          valuesFor={conditionValuesFor}
          loadKeys={loadKeys}
          exclude={[key]}
        />
        {current.error && (
          <p className="mt-1 text-xs text-destructive">
            Couldn&apos;t load a condition&apos;s key.
          </p>
        )}
      </div>

      {!loading && hasValues && selectedAtoms.length > 0 && (
        <div className="-mt-2 mb-3">
          <ValueConditions
            selected={selectedAtoms}
            onChange={setSelectedAtoms}
          />
        </div>
      )}

      {loading || !conditionsReady ? (
        <div
          aria-busy="true"
          aria-label="Loading binaries"
          className="space-y-0.5"
        >
          {TREE_SKELETON.map(([depth, folder], i) => (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder rows
              key={i}
              className="flex h-7 items-center gap-2 px-1"
              style={{ paddingLeft: `${depth * 1.5 + 0.25}rem` }}
            >
              {folder && (
                <Skeleton className="h-3.5 w-3.5 rounded-sm opacity-60" />
              )}
              <Skeleton className="h-4 w-4 rounded-sm opacity-60" />
              <Skeleton
                className="h-4"
                style={{ width: `${(folder ? 7 : 12) + ((i * 7) % 12)}rem` }}
              />
              {folder && <Skeleton className="h-3 w-5 opacity-60" />}
            </div>
          ))}
        </div>
      ) : list.length === 0 ? (
        <div className="py-12 text-center text-muted-foreground">
          {values.size === 0 && !diffReady ? (
            <p>No binaries found with this entitlement.</p>
          ) : showChanges && !isFiltering ? (
            <p>
              {conditions.length > 0
                ? "No binaries started or stopped matching."
                : "No binaries gained or lost this key."}
            </p>
          ) : conditions.length > 0 && paths.length === 0 && !diffReady ? (
            <p>No binaries with this key meet the conditions.</p>
          ) : selectedAtoms.length > 0 && !debouncedKeyword ? (
            <p>No binaries have a value containing all of the selected.</p>
          ) : (
            <p>No binaries match &quot;{keyword}&quot;</p>
          )}
        </div>
      ) : view === "table" ? (
        <PathTable
          os={os}
          list={list}
          sort={sort}
          onSort={setSort}
          status={diffReady ? statusOf : undefined}
          osFor={osFor}
          valueFor={allValues.length > 0 ? valueFor : undefined}
          highlight={selectedAtoms}
          onPickValue={pickValue}
        />
      ) : (
        <>
          {/* On its own line above the tree (not in the toolbar, where its
              label changing width moved the controls after it). */}
          <div className="mb-2">
            <ExpandAllToggle expanded={expandAll} onChange={setExpandAll} />
          </div>
          <FileSystem
            os={os}
            list={list}
            expandAll={expandAll}
            status={diffReady ? statusOf : undefined}
            osFor={osFor}
            valueFor={hasValues ? valueFor : undefined}
            highlight={selectedAtoms}
            onPickValue={pickValue}
          />
        </>
      )}
    </div>
  );
}
