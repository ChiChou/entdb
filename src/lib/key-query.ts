/**
 * The find page's query: which binaries to list, as terms that must all
 * hold. In the URL as `?os=…&query=…`.
 *
 *   KEY             has the key
 *   KEY=a,b         has it, and its value contains a and b (value atoms:
 *                   lib/entitlement-value.ts)
 *   !TERM           not that: !KEY lacks the key; !KEY=a has no KEY
 *                   whose value contains a (lacking it counts)
 *
 * Terms are separated by spaces. A key or value with a space, a quote, or
 * one of = , ! where it would be read as syntax is written in double
 * quotes, with JSON escapes:
 *
 *   com.apple.security.app-sandbox com.apple.private.tcc.allow=kTCCServiceCamera
 *   com.apple.private.tcc.allow !com.apple.security.app-sandbox
 *   "com.apple.security.app-sandbox " (a key with a trailing space)
 *
 * The first term without `!` is the page's subject: its title, its value
 * column, what a comparison counts. The rest narrow it.
 */

import { matchesAtoms } from "@/lib/entitlement-value";

export interface KeyCondition {
  key: string;
  /** The term is negated: the binary must not meet it. */
  negate: boolean;
  /** Value atoms the key's value must all contain. */
  atoms: string[];
}

/** Each condition key's values, path → value, in one build. */
export type ConditionValues = Map<string, Map<string, unknown>>;

export type ParseResult =
  | { ok: true; terms: KeyCondition[] }
  | { ok: false; error: string; at: number };

class QueryError extends Error {
  at: number;
  constructor(message: string, at: number) {
    super(message);
    this.at = at;
  }
}

const SPACE = /\s/;

export function parseQuery(text: string): ParseResult {
  let i = 0;

  /** A bare word up to whitespace or a `stop` character, or a quoted one. */
  const word = (stops: string, what: string) => {
    if (text[i] === '"') {
      const start = i;
      i++;
      while (i < text.length && text[i] !== '"') i += text[i] === "\\" ? 2 : 1;
      if (i >= text.length) throw new QueryError("unclosed quote", start);
      i++;
      try {
        return JSON.parse(text.slice(start, i)) as string;
      } catch {
        throw new QueryError("bad escape in quotes", start);
      }
    }
    const start = i;
    while (i < text.length && !SPACE.test(text[i]) && !stops.includes(text[i]))
      i++;
    if (i === start) throw new QueryError(`expected ${what}`, start);
    return text.slice(start, i);
  };

  const terms: KeyCondition[] = [];
  try {
    for (;;) {
      while (i < text.length && SPACE.test(text[i])) i++;
      if (i >= text.length) break;
      const negate = text[i] === "!";
      if (negate) i++;
      const key = word("=", "a key");
      const atoms: string[] = [];
      if (text[i] === "=") {
        i++;
        atoms.push(word(",", "a value"));
        while (text[i] === ",") {
          i++;
          atoms.push(word(",", "a value"));
        }
      }
      if (i < text.length && !SPACE.test(text[i])) {
        throw new QueryError(`unexpected ${JSON.stringify(text[i])}`, i);
      }
      terms.push({ key, negate, atoms });
    }
  } catch (error) {
    if (error instanceof QueryError) {
      return { ok: false, error: error.message, at: error.at };
    }
    throw error;
  }
  return { ok: true, terms };
}

function quoteIf(word: string, special: RegExp) {
  return word === "" || special.test(word) ? JSON.stringify(word) : word;
}

/** A key as the query writes it: quoted when it would read as syntax. */
export const quoteKey = (key: string) => quoteIf(key, /[\s"=]|^!/);

/** A value atom as the query writes it. */
export const quoteAtom = (atom: string) => quoteIf(atom, /[\s",]|^"/);

/** The query text for `terms`; parseQuery reads it back unchanged. */
export function formatQuery(terms: KeyCondition[]) {
  return terms
    .map(
      ({ key, negate, atoms }) =>
        (negate ? "!" : "") +
        quoteKey(key) +
        (atoms.length ? `=${atoms.map(quoteAtom).join(",")}` : ""),
    )
    .join(" ");
}

/**
 * The query in `params`: `query`, or the old `key` and `v` (a key and its
 * value atoms).
 */
export function readQuery(params: URLSearchParams): ParseResult | null {
  const query = params.get("query");
  if (query !== null) return parseQuery(query);
  const key = params.get("key");
  if (key === null) return null;
  return {
    ok: true,
    terms: [{ key, negate: false, atoms: params.getAll("v") }],
  };
}

/** Split terms into the subject (first without `!`) and the rest. */
export function splitSubject(terms: KeyCondition[]) {
  const index = terms.findIndex((t) => !t.negate);
  if (index === -1) return null;
  return {
    subject: terms[index],
    conditions: terms.filter((_, i) => i !== index),
  };
}

/**
 * A query string that stays readable: `/`, `=`, `,`, `!`, `:` and `@` are
 * fine unencoded in a query value, and spaces are `+`.
 */
export function readableSearch(params: URLSearchParams) {
  return params
    .toString()
    .replace(/%(2F|3D|2C|21|3A|40)/gi, (m) => decodeURIComponent(m));
}

/** The find page for a query (a key, or terms) in `os` (group/tag). */
export function findHref(
  os: string,
  query: string | KeyCondition[],
  extra: Record<string, string | undefined> = {},
) {
  const params = new URLSearchParams({
    os,
    query:
      typeof query === "string"
        ? formatQuery([{ key: query, negate: false, atoms: [] }])
        : formatQuery(query),
  });
  for (const [name, value] of Object.entries(extra)) {
    if (value) params.set(name, value);
  }
  return `/os/find?${readableSearch(params)}`;
}

/** Whether `path` meets condition `c`; null while its values are loading. */
function meets(
  c: KeyCondition,
  path: string,
  values: ConditionValues,
): boolean | null {
  const map = values.get(c.key);
  if (!map) return null;
  const holds = map.has(path) && matchesAtoms(map.get(path), c.atoms);
  return c.negate ? !holds : holds;
}

/**
 * Whether `path` meets every condition (but the one at `skip`, so a
 * condition's value suggestions come from what the others leave).
 */
export function meetsAll(
  conditions: KeyCondition[],
  path: string,
  values: ConditionValues,
  skip = -1,
) {
  return conditions.every((c, i) => i === skip || meets(c, path, values));
}

/**
 * Binaries matching every term: the subject's (first without `!`) that
 * meet them all. `values` must hold each term's key.
 */
export function matchQuery(terms: KeyCondition[], values: ConditionValues) {
  const subject = terms.find((t) => !t.negate);
  const map = subject && values.get(subject.key);
  if (!map) return [];
  return [...map.keys()].filter((path) => meetsAll(terms, path, values));
}

/** Whether every condition's values are loaded. */
export function conditionsLoaded(
  conditions: KeyCondition[],
  values: ConditionValues | null,
) {
  return values !== null && conditions.every((c) => values.has(c.key));
}
