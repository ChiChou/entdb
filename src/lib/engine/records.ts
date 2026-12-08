import { dataURL } from "@/lib/env";
import type { OS } from "@/lib/types";
import { type Pair, regen } from "./plist-xml";
import type { BuildStats, Engine, PathHistory } from "./types";

/**
 * Reads the precomputed JSON records produced by entdb-data's
 * scripts/stages/export_records.py. Every query is one or two whole-file GETs:
 *
 *   {group}/list.json                builds sorted by version (index = ordinal)
 *   {group}/b/{version}_{build}.json {paths, keys: [[key, count]]}
 *   {group}/k/{hh}.json              {[key]: KeyRecord | 1}
 *   {group}/p/{hh}.json              {[path]: PathRecord | 1}
 *   {group}/k|p/{hash(name)}.json    a record marked 1 in its shard
 *
 * hh is the first two hex digits of hash(name). Ranges are inclusive build
 * ordinals, so one record covers every build.
 */

interface BuildRecord {
  paths: string[];
  keys: [string, number][];
}

interface KeyRecord {
  values: unknown[];
  /** [path, index into values, flat inclusive ranges [from, to, ...]] */
  rows: [string, number, number[]][];
}

interface PathRecord {
  /** Top-level entitlement pairs, shared by the binary's plists. */
  pairs: Pair[];
  /**
   * Each distinct plist: [style flags, ...indexes into pairs], rebuilt into
   * the original XML by regen(); or the XML itself when it can't be.
   */
  plists: ([number, ...number[]] | string)[];
  /** [from, to, index into plists], inclusive ordinals. */
  runs: [number, number, number][];
}

/** A shard maps names to records; 1 means the record is in its own file. */
type Shard<T> = Record<string, T | 1>;

/**
 * 64-bit FNV-1a of the UTF-8 bytes, as 16 hex digits; must match fnv1a64()
 * in export_records.py. Computed with 16-bit limbs (no BigInt needed):
 * the prime is 2^40 + 435.
 */
export function fnv1a64(text: string): string {
  let h0 = 0x2325;
  let h1 = 0x8422;
  let h2 = 0x9ce4;
  let h3 = 0xcbf2;
  for (const byte of new TextEncoder().encode(text)) {
    h0 ^= byte;
    const t0 = h0 * 435;
    let t1 = h1 * 435;
    let t2 = h2 * 435;
    const t3 = h3 * 435 + (h1 << 8);
    t2 += h0 << 8;
    t1 += t0 >>> 16;
    h0 = t0 & 0xffff;
    t2 += t1 >>> 16;
    h1 = t1 & 0xffff;
    h3 = (t3 + (t2 >>> 16)) & 0xffff;
    h2 = t2 & 0xffff;
  }
  return [h3, h2, h1, h0]
    .map((limb) => limb.toString(16).padStart(4, "0"))
    .join("");
}

function inRanges(ranges: number[], ordinal: number) {
  for (let i = 0; i < ranges.length; i += 2) {
    if (ordinal >= ranges[i] && ordinal <= ranges[i + 1]) return true;
  }
  return false;
}

/**
 * Requests in flight, so simultaneous callers share one fetch. Settled
 * requests are dropped: the browser's HTTP cache keeps the responses.
 */
const inFlight = new Map<string, Promise<unknown>>();

/** Fetch a JSON record; null when it doesn't exist (404). */
function fetchRecord<T>(url: string): Promise<T | null> {
  let pending = inFlight.get(url) as Promise<T | null> | undefined;
  if (!pending) {
    pending = fetch(url).then((r) => {
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`Failed to fetch ${url}: ${r.status}`);
      return r.json() as Promise<T>;
    });
    inFlight.set(url, pending);
    // Settled either way; catch so this branch isn't an unhandled rejection.
    pending.finally(() => inFlight.delete(url)).catch(() => {});
  }
  return pending;
}

export class RecordEngine implements Engine {
  #base: string;

  constructor(group: string) {
    this.#base = `${dataURL}/${group}`;
  }

  /**
   * Builds in ordinal order. Callers at the same moment share this array:
   * never hand it out.
   */
  private async builds(): Promise<OS[]> {
    const list = await fetchRecord<OS[]>(`${this.#base}/list.json`);
    if (!list) throw new Error(`No builds for ${this.#base}`);
    return list;
  }

  /** A copy: callers may sort it, which must not reorder the ordinals. */
  async listOS(): Promise<OS[]> {
    return [...(await this.builds())];
  }

  /** Accepts a bare build ("23E254") or a tag ("26.4.1_23E254"). */
  private async locate(build: string) {
    const list = await this.builds();
    const ordinal = list.findIndex(
      (o) => o.build === build || `${o.version}_${o.build}` === build,
    );
    if (ordinal === -1) throw new Error(`OS not found for build: ${build}`);
    return { os: list[ordinal], ordinal };
  }

  private async buildRecord(build: string) {
    const { os } = await this.locate(build);
    const record = await fetchRecord<BuildRecord>(
      `${this.#base}/b/${os.version}_${os.build}.json`,
    );
    if (!record) throw new Error(`No data for build ${build}`);
    return record;
  }

  /** A record by name from its shard; null when there is none. */
  private async shardRecord<T>(kind: "k" | "p", name: string) {
    const hash = fnv1a64(name);
    const dir = `${this.#base}/${kind}`;
    const shard = await fetchRecord<Shard<T>>(
      `${dir}/${hash.slice(0, 2)}.json`,
    );
    // Own-property check: a name like "constructor" must not hit the prototype.
    if (!shard || !Object.hasOwn(shard, name)) return null;
    const record = shard[name];
    return record === 1 ? fetchRecord<T>(`${dir}/${hash}.json`) : record;
  }

  private keyRecord(key: string) {
    return this.shardRecord<KeyRecord>("k", key);
  }

  private pathRecord(path: string) {
    return this.shardRecord<PathRecord>("p", path);
  }

  async getPaths(build: string): Promise<string[]> {
    return (await this.buildRecord(build)).paths;
  }

  async getKeys(build: string): Promise<string[]> {
    return (await this.buildRecord(build)).keys.map(([key]) => key);
  }

  /** A copy: callers may sort it (the record is shared). */
  async getKeyCounts(build: string): Promise<[string, number][]> {
    return [...(await this.buildRecord(build)).keys];
  }

  /** Binaries with `key` in `build`; empty when the key isn't in it. */
  async getPathsForKey(build: string, key: string): Promise<string[]> {
    const [{ ordinal }, record] = await Promise.all([
      this.locate(build),
      this.keyRecord(key),
    ]);
    if (!record) return [];
    return record.rows
      .filter(([, , ranges]) => inRanges(ranges, ordinal))
      .map(([path]) => path);
  }

  /** Same record as getPathsForKey: no extra request. */
  async getValuesForKey(
    build: string,
    key: string,
  ): Promise<Map<string, unknown>> {
    const [{ ordinal }, record] = await Promise.all([
      this.locate(build),
      this.keyRecord(key),
    ]);
    const values = new Map<string, unknown>();
    for (const [path, index, ranges] of record?.rows ?? []) {
      if (inRanges(ranges, ordinal)) values.set(path, record?.values[index]);
    }
    return values;
  }

  async getBinaryXML(build: string, path: string): Promise<string> {
    const [{ ordinal }, record] = await Promise.all([
      this.locate(build),
      this.pathRecord(path),
    ]);
    const run = record?.runs.find(
      ([from, to]) => ordinal >= from && ordinal <= to,
    );
    if (!record || !run) throw new Error(`${path} not found in ${build}`);
    const plist = record.plists[run[2]];
    if (typeof plist === "string") return plist;
    const [flags, ...indexes] = plist;
    return regen(
      indexes.map((i) => record.pairs[i]),
      flags,
    );
  }

  /** Every build of the group, newest first, with whether `path` exists. */
  async getPathHistory(path: string): Promise<PathHistory[]> {
    const [list, record] = await Promise.all([
      this.builds(),
      this.pathRecord(path),
    ]);
    const runs = record?.runs ?? [];
    return list
      .map((os, ordinal) => ({
        os,
        available: runs.some(([from, to]) => ordinal >= from && ordinal <= to),
      }))
      .reverse();
  }

  async getStats(): Promise<BuildStats[]> {
    const stats = await fetchRecord<{ builds: BuildStats[] }>(
      `${this.#base}/stats.json`,
    );
    if (!stats) throw new Error(`No stats for ${this.#base}`);
    return stats.builds;
  }
}
