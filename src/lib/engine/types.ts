import type { OS } from "@/lib/types";

export interface PathHistory {
  os: OS;
  available: boolean;
}

/** One build's summary, from {group}/stats.json (in list.json order). */
export interface BuildStats {
  binaries: number;
  keys: number;
  /** Keys new / gone since the previous build (empty for the first). */
  added: string[];
  removed: string[];
  /** Largest topics (namespace segments) as [topic, key count]. */
  topics: [string, number][];
}

export interface Engine {
  listOS(): Promise<OS[]>;
  getPaths(build: string): Promise<string[]>;
  getBinaryXML(build: string, path: string): Promise<string>;
  getKeys(build: string): Promise<string[]>;
  /** Each key in `build` with the number of binaries that have it. */
  getKeyCounts(build: string): Promise<[string, number][]>;
  getPathsForKey(build: string, key: string): Promise<string[]>;
  /** Binaries with `key` in `build`, mapped to their value (parsed plist). */
  getValuesForKey(build: string, key: string): Promise<Map<string, unknown>>;
  getPathHistory(path: string): Promise<PathHistory[]>;
  /** Per-build statistics, index = build ordinal (listOS order). */
  getStats(): Promise<BuildStats[]>;
}
