/**
 * Text exports of the lists the pages show: a plain list, one entry per
 * line, or, while comparing two builds, a unified diff of the two lists,
 * which an editor highlights (there are no real files: the names in its
 * header only say which builds are compared).
 */

export type ExportStatus = "added" | "removed" | "same";

export interface ExportEntry {
  line: string;
  status: ExportStatus;
}

/** One entry per line, sorted, with a final newline. */
export function plainList(lines: Iterable<string>) {
  const sorted = [...lines].sort((a, b) => a.localeCompare(b));
  return sorted.length ? `${sorted.join("\n")}\n` : "";
}

/**
 * A unified diff with a single hunk: "+" added, "-" removed, " " in both,
 * in sorted order. `summary` lines go before the header, where patch tools
 * ignore them.
 */
export function unifiedDiff({
  from,
  to,
  entries,
  summary = [],
}: {
  /** Path-like names for the `---` and `+++` lines. */
  from: string;
  to: string;
  entries: ExportEntry[];
  summary?: string[];
}) {
  const sorted = [...entries].sort((a, b) => a.line.localeCompare(b.line));
  const before = sorted.filter((e) => e.status !== "added").length;
  const after = sorted.filter((e) => e.status !== "removed").length;
  const range = (count: number) => (count ? `1,${count}` : "0,0");
  const mark = { added: "+", removed: "-", same: " " } as const;
  return [
    ...summary,
    ...(summary.length ? [""] : []),
    `--- a/${from}`,
    `+++ b/${to}`,
    `@@ -${range(before)} +${range(after)} @@`,
    ...sorted.map((e) => `${mark[e.status]}${e.line}`),
    "",
  ].join("\n");
}

/** A file name from its parts: empty parts dropped, unsafe characters "_". */
export function exportFilename(
  parts: (string | false | undefined)[],
  ext: string,
) {
  const base = parts
    .filter(Boolean)
    .join("-")
    .replace(/[^\w.-]+/g, "_");
  return `${base}.${ext}`;
}
