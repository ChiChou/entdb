/**
 * Autocomplete for a find query (lib/key-query.ts) being typed: what the
 * word at the cursor is (a key, or a value of a key) and how to replace it.
 */

import { parseQuery, quoteAtom, quoteKey } from "@/lib/key-query";

export type Completion =
  | {
      kind: "key";
      /** What's typed of the word so far (unquoted). */
      partial: string;
      /** The word's span in the text, replaced on accept. */
      start: number;
      end: number;
      /** Earlier terms are whole and parse: a query is being built. */
      afterTerms: boolean;
      negated: boolean;
    }
  | {
      kind: "value";
      key: string;
      partial: string;
      start: number;
      end: number;
      /** Atoms already given for this key (not suggested again). */
      given: string[];
    };

const SPACE = /\s/;

/** End of the word from `i`: a quoted string, or up to a stop. */
function wordEnd(text: string, i: number, stops: string) {
  if (text[i] === '"') {
    let j = i + 1;
    while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
    return Math.min(j + 1, text.length);
  }
  let j = i;
  while (j < text.length && !SPACE.test(text[j]) && !stops.includes(text[j]))
    j++;
  return j;
}

/** A word's text, unquoted (an unfinished quote counts as text so far). */
function unquote(word: string) {
  if (!word.startsWith('"')) return word;
  try {
    return JSON.parse(
      word.endsWith('"') && word.length > 1 ? word : `${word}"`,
    );
  } catch {
    return word.slice(1);
  }
}

/** The completion at `caret`, or null where there's nothing to complete. */
export function completionAt(text: string, caret: number): Completion | null {
  // Walk the terms (as parseQuery splits them) to the one at the caret.
  let i = 0;
  for (;;) {
    while (i < text.length && SPACE.test(text[i])) i++;
    const termStart = i;
    const negated = text[i] === "!";
    const keyStart = negated ? i + 1 : i;
    const keyEnd = wordEnd(text, keyStart, "=");
    let end = keyEnd;
    const atoms: { start: number; end: number }[] = [];
    if (text[keyEnd] === "=") {
      let j = keyEnd + 1;
      for (;;) {
        const atomEnd = wordEnd(text, j, ",");
        atoms.push({ start: j, end: atomEnd });
        j = atomEnd;
        if (text[j] !== ",") break;
        j++;
      }
      end = j;
    }
    // Past the end, or the caret is in this term: complete here.
    if (caret <= end || i >= text.length) {
      if (caret < termStart) return null;
      const before = text.slice(0, termStart);
      const afterTerms = before.trim().length > 0 && parseQuery(before).ok;
      if (caret <= keyEnd || atoms.length === 0) {
        if (caret < keyStart) return null;
        return {
          kind: "key",
          partial: unquote(text.slice(keyStart, caret)),
          start: keyStart,
          end: keyEnd,
          afterTerms,
          negated,
        };
      }
      const key = unquote(text.slice(keyStart, keyEnd));
      const atom = atoms.find((a) => caret >= a.start && caret <= a.end);
      if (!atom || !key) return null;
      return {
        kind: "value",
        key,
        partial: unquote(text.slice(atom.start, caret)),
        start: atom.start,
        end: atom.end,
        given: atoms
          .filter((a) => a !== atom)
          .map((a) => unquote(text.slice(a.start, a.end)))
          .filter(Boolean),
      };
    }
    if (end === i) end++; // never stall on a stray character
    i = end;
  }
}

/** The text with the completion's word replaced; and the new caret. */
export function applyCompletion(
  text: string,
  completion: Completion,
  word: string,
) {
  const written = completion.kind === "key" ? quoteKey(word) : quoteAtom(word);
  return {
    text:
      text.slice(0, completion.start) + written + text.slice(completion.end),
    caret: completion.start + written.length,
  };
}
