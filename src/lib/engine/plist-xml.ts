/**
 * Rebuilds a binary's original entitlement XML, byte for byte, from a path
 * record's pairs. Port of regen() in entdb-data's scripts/stages/plist_xml.py,
 * which writes the encoding below and only uses it for a plist when this
 * rebuild matches the original; keep the two in step.
 *
 * Values are JSON where that is unambiguous (string, boolean, integer, array,
 * dict); any other plist element is a one-key object named after its tag,
 * e.g. {"real": "1.5"} or {"data": "AAEC"}, and a dict whose only key is a
 * tag name is wrapped as {"dict": {...}}.
 */

export type EncodedValue =
  | string
  | number
  | boolean
  | EncodedValue[]
  | { [key: string]: EncodedValue };

export type Pair = [string, EncodedValue];

/** Empty elements as <x></x> instead of <x/>. */
const EMPTY_OPEN_CLOSE = 1;
/** " and ' escaped as &quot; and &apos;. */
const ESCAPE_QUOTES = 2;
const TRAILING_NEWLINE = 4;

const HEAD =
  '<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC ' +
  '"-//Apple//DTD PLIST 1.0//EN" "https://www.apple.com/DTDs/PropertyList-1.0.dtd">' +
  '<plist version="1.0">';

const TAGS = new Set([
  "array",
  "data",
  "date",
  "dict",
  "false",
  "integer",
  "key",
  "real",
  "string",
  "true",
]);

function escapeXML(text: string, flags: number) {
  let out = text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  if (flags & ESCAPE_QUOTES) {
    out = out.replaceAll('"', "&quot;").replaceAll("'", "&apos;");
  }
  return out;
}

function empty(tag: string, flags: number) {
  return flags & EMPTY_OPEN_CLOSE ? `<${tag}></${tag}>` : `<${tag}/>`;
}

function entries(dict: { [key: string]: EncodedValue }, flags: number) {
  let out = "";
  for (const key of Object.keys(dict)) {
    out += `<key>${escapeXML(key, flags)}</key>${toXML(dict[key], flags)}`;
  }
  return out;
}

function toXML(value: EncodedValue, flags: number): string {
  if (typeof value === "boolean") return value ? "<true/>" : "<false/>";
  if (typeof value === "number") return `<integer>${value}</integer>`;
  if (typeof value === "string") {
    return value
      ? `<string>${escapeXML(value, flags)}</string>`
      : "<string></string>";
  }
  if (Array.isArray(value)) {
    if (!value.length) return empty("array", flags);
    return `<array>${value.map((v) => toXML(v, flags)).join("")}</array>`;
  }
  let dict = value;
  const keys = Object.keys(dict);
  if (keys.length === 1 && TAGS.has(keys[0])) {
    const [tag] = keys;
    const inner = dict[tag];
    if (tag === "dict" && typeof inner === "object" && !Array.isArray(inner)) {
      dict = inner;
    } else if (typeof inner === "string") {
      return inner
        ? `<${tag}>${escapeXML(inner, flags)}</${tag}>`
        : empty(tag, flags);
    }
  }
  if (!Object.keys(dict).length) return empty("dict", flags);
  return `<dict>${entries(dict, flags)}</dict>`;
}

/** The plist XML for top-level pairs, in order, written in style `flags`. */
export function regen(pairs: Pair[], flags: number): string {
  let body = "";
  for (const [key, value] of pairs) {
    body += `<key>${escapeXML(key, flags)}</key>${toXML(value, flags)}`;
  }
  const root = pairs.length ? `<dict>${body}</dict>` : empty("dict", flags);
  return `${HEAD}${root}</plist>${flags & TRAILING_NEWLINE ? "\n" : ""}`;
}
