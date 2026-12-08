"use client";

/**
 * /search: entitlement keys and binary paths in the latest build of a
 * platform. The box (in the header, where every page's filter is) and the
 * platform after it; the results below (home-search.tsx). The query and the
 * platform are in the URL (?q=, ?platform=), so a search can be reloaded or
 * shared. The logo leads back home.
 */

import { Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { HeaderPortal } from "@/components/header-portal";
import { HomeSearch } from "@/components/home-search";
import {
  HOME_LINES,
  PlatformTabs,
  usePlatformLine,
} from "@/components/platform-tabs";
import {
  QuerySuggestions,
  SUGGESTIONS_ID,
  type Suggestion,
  useQuerySuggestions,
} from "@/components/query-autocomplete";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useQueryFilter } from "@/hooks/use-query-filter";
import { arrowNavigate } from "@/lib/arrow-nav";
import { navigate } from "@/lib/navigate";
import { applyCompletion } from "@/lib/query-complete";

export function SearchPage() {
  const router = useRouter();
  // The URL follows typing after a pause (one write per pause, not one
  // per keystroke); the search runs on the same pause.
  const { keyword, setKeyword, debouncedKeyword } = useQueryFilter("q", 300);
  // The same choice as the home timeline's (keys 1, 2 too).
  const [lineId, chooseLine] = usePlatformLine(
    HOME_LINES.map((l) => l.id),
    true,
  );

  // Autocomplete for a find query typed here (query-autocomplete.tsx):
  // the word at the caret, and which suggestion is highlighted.
  const input = useRef<HTMLInputElement>(null);
  const [caret, setCaret] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  // -1: none chosen (Tab takes the first; Enter keeps opening a result).
  const [active, setActive] = useState(-1);
  const { completion, items } = useQuerySuggestions(keyword, caret, lineId);
  const open = !dismissed && items.length > 0;
  const itemsId = items.map((item) => item.word).join("\n");
  // A new list starts at its first item.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset per list
  useEffect(() => setActive(-1), [itemsId]);

  const accept = (item: Suggestion) => {
    if (!completion) return;
    const next = applyCompletion(keyword, completion, item.word);
    setKeyword(next.text);
    setCaret(next.caret);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(next.caret, next.caret);
    });
  };

  const tabs = (size: "default" | "sm" = "default") => (
    <PlatformTabs
      lines={HOME_LINES}
      value={lineId}
      onChange={chooseLine}
      controls={() => "search-results"}
      size={size}
    />
  );

  useEffect(() => {
    const q = debouncedKeyword.trim();
    document.title = q
      ? `Search "${q}" - Entitlement Database`
      : "Search - Entitlement Database";
  }, [debouncedKeyword]);

  return (
    // Arrow keys move between results by position (the keys' grid).
    <div onKeyDown={(event) => arrowNavigate(event, "[data-nav-item]", "grid")}>
      <HeaderPortal>
        {/* Centred, where home's box is (navtop.tsx): opening search
            moves nothing. */}
        <div className="relative min-w-0 flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={input}
            type="search"
            role="combobox"
            aria-expanded={open}
            aria-controls={SUGGESTIONS_ID}
            aria-autocomplete="list"
            aria-activedescendant={
              open && active >= 0 ? `${SUGGESTIONS_ID}-${active}` : undefined
            }
            // Opened to search: ready to type.
            autoFocus
            placeholder="Search keys and paths..."
            aria-label="Search entitlement keys and binary paths"
            value={keyword}
            onChange={(e) => {
              setKeyword(e.target.value);
              setCaret(e.target.selectionStart ?? e.target.value.length);
              setDismissed(false);
            }}
            onSelect={(e) =>
              setCaret(e.currentTarget.selectionStart ?? keyword.length)
            }
            onBlur={() => setDismissed(true)}
            onFocus={() => setDismissed(false)}
            onKeyDown={(event) => {
              // Suggestions open: the arrows and Tab are theirs, and Enter
              // once one is chosen; otherwise Enter opens the first result
              // (the query's card when there is one).
              if (open) {
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  event.preventDefault();
                  const n = items.length;
                  setActive((i) =>
                    event.key === "ArrowDown"
                      ? (i + 1) % n
                      : i <= 0
                        ? n - 1
                        : i - 1,
                  );
                  return;
                }
                if (
                  (event.key === "Tab" && !event.shiftKey) ||
                  (event.key === "Enter" && active >= 0)
                ) {
                  event.preventDefault();
                  accept(items[Math.max(active, 0)]);
                  return;
                }
                if (event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  setDismissed(true);
                  return;
                }
              }
              // Escape with nothing typed: back home (with text, the page's
              // shortcut clears it first: keyboard-shortcuts.tsx).
              if (event.key === "Escape" && !keyword) {
                event.preventDefault();
                event.stopPropagation();
                navigate(router, lineId === "mac" ? "/?platform=mac" : "/");
                return;
              }
              // Enter opens the first result; ↓ moves into the results.
              const first = document.querySelector<HTMLElement>(
                "[data-search-result]",
              );
              if (!first) return;
              if (event.key === "Enter") {
                event.preventDefault();
                first.click();
              } else if (event.key === "ArrowDown") {
                event.preventDefault();
                first.focus();
              }
            }}
            // Room on the right for the clear button and (from sm) the
            // platform, inside the box: what it searches.
            className="pl-9 pr-9 sm:pr-44 [&::-webkit-search-cancel-button]:hidden"
          />
          <QuerySuggestions
            completion={completion}
            items={open ? items : []}
            active={active}
            onPick={accept}
            onActive={setActive}
          />
          {keyword && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setKeyword("")}
              aria-label="Clear search"
              className="absolute right-1 top-1/2 h-7 w-7 -translate-y-1/2 p-0 sm:right-[8.5rem]"
            >
              <X className="h-4 w-4" />
            </Button>
          )}
          {/* The box's scope, inside it at the right (from sm). */}
          <div className="absolute right-1 top-1/2 hidden -translate-y-1/2 sm:flex">
            {tabs("sm")}
          </div>
        </div>
      </HeaderPortal>

      {/* On a phone the box has no room for its scope: a row of its own. */}
      <div className="mt-2 flex justify-center sm:hidden">{tabs()}</div>

      {/* Before a query too: it names the build searched. */}
      <HomeSearch query={debouncedKeyword} group={lineId} />
    </div>
  );
}
