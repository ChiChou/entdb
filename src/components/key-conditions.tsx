"use client";

/**
 * The find page's conditions on more keys: one row per query term ("and
 * has B", "and lacks C"), each with its own value filter ("and lacks C
 * with a value containing x" when negated), and a picker to add one.
 */

import { Plus, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ValueFilter } from "@/components/value-filter";
import { findHref, type KeyCondition } from "@/lib/key-query";
import { cn } from "@/lib/utils";

/** Rendering thousands of cmdk items is slow; typing narrows the rest. */
const MAX_SUGGESTIONS = 100;

export function KeyConditions({
  os,
  conditions,
  onChange,
  valuesFor,
  loadKeys,
  exclude,
}: {
  /** group/build, for each key's own find page. */
  os: string;
  conditions: KeyCondition[];
  onChange: (conditions: KeyCondition[]) => void;
  /** Values of condition `i`'s key among the binaries the rest leave. */
  valuesFor: (i: number) => unknown[];
  /** The build's keys with their binary counts, for the picker. */
  loadKeys: () => Promise<[string, number][]>;
  /** Keys that can't be added (the page's own). */
  exclude: string[];
}) {
  const update = (i: number, change: Partial<KeyCondition>) =>
    onChange(conditions.map((c, j) => (j === i ? { ...c, ...change } : c)));

  return (
    <div className="flex flex-col gap-1.5">
      {conditions.map((c, i) => (
        <ConditionRow
          // A query may name a key twice (KEY=a !KEY=b).
          // biome-ignore lint/suspicious/noArrayIndexKey: rows are positional
          key={i}
          os={os}
          condition={c}
          values={valuesFor(i)}
          onNegate={(negate) => update(i, { negate })}
          onAtoms={(atoms) => update(i, { atoms })}
          onRemove={() => onChange(conditions.filter((_, j) => j !== i))}
        />
      ))}
      <div>
        <KeyPicker
          loadKeys={loadKeys}
          exclude={[...exclude, ...conditions.map((c) => c.key)]}
          onPick={(key) =>
            onChange([...conditions, { key, negate: false, atoms: [] }])
          }
        />
      </div>
    </div>
  );
}

function ConditionRow({
  os,
  condition,
  values,
  onNegate,
  onAtoms,
  onRemove,
}: {
  os: string;
  condition: KeyCondition;
  values: unknown[];
  onNegate: (negate: boolean) => void;
  onAtoms: (atoms: string[]) => void;
  onRemove: () => void;
}) {
  const { key, negate, atoms } = condition;
  const href = findHref(os, key);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      <span className="w-7 shrink-0 text-xs text-muted-foreground">and</span>
      {/* First and fixed: switching never moves it or what follows. */}
      <div className="inline-flex shrink-0 rounded-md border border-border p-0.5">
        {(
          [
            [false, "Has", "Binaries that have this key"],
            [
              true,
              "Lacks",
              "Binaries that don't have this key (with values: none whose value contains them)",
            ],
          ] as const
        ).map(([value, label, title]) => (
          <button
            key={label}
            type="button"
            aria-pressed={negate === value}
            title={title}
            onClick={() => onNegate(value)}
            className={cn(
              "h-6 w-12 rounded text-xs transition-colors",
              negate === value
                ? value
                  ? "bg-red-500/15 text-red-700 dark:text-red-300"
                  : "bg-accent text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <span className="flex min-w-0 items-center gap-1">
        <Link
          href={href}
          title={key}
          className={cn(
            "min-w-0 truncate rounded px-1 font-mono text-sm hover:bg-accent",
            negate &&
              atoms.length === 0 &&
              "text-muted-foreground line-through decoration-red-500/60",
          )}
        >
          {key}
        </Link>
        <button
          type="button"
          onClick={onRemove}
          className="shrink-0 rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          aria-label={`Remove condition on ${key}`}
          title="Remove"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </span>
      <span className="flex min-w-0 flex-wrap items-center gap-1.5 pl-9 sm:pl-0">
        <ValueFilter
          values={values}
          selected={atoms}
          onChange={onAtoms}
          label="Value"
          shortcut={false}
        />
        {atoms.map((atom) => (
          <span
            key={atom}
            className="inline-flex h-6 min-w-0 max-w-[16rem] items-center gap-0.5 rounded-md bg-value/10 pl-2 pr-0.5 font-mono text-xs text-value"
            title={atom}
          >
            <span className="truncate">{atom}</span>
            <button
              type="button"
              onClick={() => onAtoms(atoms.filter((a) => a !== atom))}
              className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
              aria-label={`Remove ${atom}`}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        ))}
      </span>
    </div>
  );
}

function KeyPicker({
  loadKeys,
  exclude,
  onPick,
}: {
  loadKeys: () => Promise<[string, number][]>;
  exclude: string[];
  onPick: (key: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [keys, setKeys] = useState<[string, number][] | null>(null);
  const [failed, setFailed] = useState(false);

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (next && !keys) {
      setFailed(false);
      loadKeys()
        .then(setKeys)
        .catch(() => setFailed(true));
    }
    if (!next) setQuery("");
  };

  const matches = useMemo(() => {
    if (!keys) return [];
    const skip = new Set(exclude);
    const q = query.trim().toLowerCase();
    const rest = keys.filter(([key]) => !skip.has(key));
    if (!q) return rest;
    // Prefix matches first, then anywhere; each keeps the count order.
    const prefix = [];
    const inner = [];
    for (const entry of rest) {
      const index = entry[0].toLowerCase().indexOf(q);
      if (index === 0) prefix.push(entry);
      else if (index > 0) inner.push(entry);
    }
    return [...prefix, ...inner];
  }, [exclude, keys, query]);

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex h-7 items-center gap-1.5 rounded-md border border-dashed px-2 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          title="Narrow to binaries that also have, or lack, another key"
        >
          <Plus className="h-3.5 w-3.5" />
          And key…
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[min(32rem,calc(100vw-2rem))] p-0"
        align="start"
      >
        <Command shouldFilter={false}>
          <CommandInput
            value={query}
            onValueChange={setQuery}
            placeholder="Entitlement key…"
          />
          <CommandList className="max-h-[min(22rem,60vh)]">
            {keys === null ? (
              <div className="px-2 py-6 text-center text-sm text-muted-foreground">
                {failed ? "Couldn't load the keys." : "Loading keys…"}
              </div>
            ) : (
              <CommandEmpty>No such key.</CommandEmpty>
            )}
            {matches.slice(0, MAX_SUGGESTIONS).map(([key, count]) => (
              <CommandItem
                key={key}
                value={key}
                onSelect={() => {
                  onPick(key);
                  onOpenChange(false);
                }}
                className="gap-2"
              >
                <span
                  className="min-w-0 flex-1 truncate font-mono text-xs"
                  title={key}
                >
                  {key}
                </span>
                <span
                  className="shrink-0 text-xs tabular-nums text-muted-foreground"
                  title="Binaries with this key in this build"
                >
                  {count}
                </span>
              </CommandItem>
            ))}
            {matches.length > MAX_SUGGESTIONS && (
              <div className="px-2 py-1.5 text-xs text-muted-foreground">
                {matches.length - MAX_SUGGESTIONS} more — type to narrow
              </div>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
