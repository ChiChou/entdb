"use client";

import { useEffect, useState, useMemo } from "react";
import { redirect, useSearchParams, useRouter } from "next/navigation";
import {
  createElement,
  Prism as SyntaxHighlighter,
} from "react-syntax-highlighter";

import Link from "next/link";
import { GitCompare, Download } from "lucide-react";
import { CopyButton } from "@/components/copy-button";
import { DownloadButton } from "@/components/download-button";
import { DiffViewer } from "@/components/diff-viewer";

import { withBase } from "@/lib/env";
import { createEngine } from "@/lib/engine";
import type { PathHistory } from "@/lib/engine/types";
import { disclosureListKeyDown } from "@/lib/arrow-nav";
import { navigate } from "@/lib/navigate";
import { indentPlist, normalizePlist } from "@/lib/plist";

export default function BinaryDetail() {
  const params = useSearchParams();
  const router = useRouter();
  const os = params.get("os");
  const path = params.get("path");

  const [group, build] = os ? os.split("/") : ["", ""];

  useEffect(() => {
    if (os && path) {
      document.title = `${path} | ${os} - Entitlement Database`;
    }
  });

  if (typeof os !== "string" || typeof path !== "string") {
    redirect("/404");
  }

  const [loading, setLoading] = useState(false);
  /** The binary's original entitlement XML, byte for byte. */
  const [rawXml, setRawXml] = useState<string>("");
  const [xmlKeys, setXMLKeys] = useState<Set<string>>(new Set());
  const [history, setHistory] = useState<PathHistory[]>([]);
  const [compareXml, setCompareXml] = useState<string>("");
  const [compareLoading, setCompareLoading] = useState(false);

  // Read compareWith from URL
  const compareWith = params.get("diff");

  const setCompareWith = (value: string | null) => {
    const newParams = new URLSearchParams(params.toString());
    if (value) {
      newParams.set("diff", value);
    } else {
      newParams.delete("diff");
    }
    navigate(router, `/os/bin?${newParams.toString()}`, {
      replace: true,
      scroll: false,
    });
  };

  useEffect(() => {
    async function load() {
      const engine = await createEngine(group);
      const raw = await engine.getBinaryXML(build, path!);
      setRawXml(raw);

      const doc = new DOMParser().parseFromString(raw, "application/xml");
      const keys = new Set<string>();
      for (const el of doc.querySelectorAll("plist > dict > key")) {
        keys.add(el.textContent || "");
      }
      setXMLKeys(keys);

      const hist = await engine.getPathHistory(path!);
      setHistory(hist);
    }

    setLoading(true);
    load().finally(() => setLoading(false));
  }, [group, build, path]);

  useEffect(() => {
    if (!compareWith || !group) {
      setCompareXml("");
      return;
    }

    async function loadCompare() {
      const engine = await createEngine(group);
      const rawXml = await engine.getBinaryXML(compareWith!, path!);
      const prettified = normalizePlist(rawXml);
      setCompareXml(prettified);
    }

    setCompareLoading(true);
    loadCompare()
      .catch(() => setCompareXml(""))
      .finally(() => setCompareLoading(false));
  }, [group, compareWith, path]);

  // Shown and copied: the original, only indented. The diff compares
  // normalized (key-sorted) XML on both sides instead.
  const xml = useMemo(() => indentPlist(rawXml), [rawXml]);
  const normalizedXml = useMemo(() => {
    if (!compareWith || !rawXml) return "";
    try {
      return normalizePlist(rawXml);
    } catch {
      return rawXml;
    }
  }, [compareWith, rawXml]);

  const availableHistory = history.filter((h) => h.available);

  const groupedHistory = useMemo(() => {
    const groups: { [major: string]: typeof availableHistory } = {};
    for (const h of availableHistory) {
      const major = h.os.version.split(".")[0];
      if (!groups[major]) groups[major] = [];
      groups[major].push(h);
    }
    return Object.entries(groups).sort(([a], [b]) => Number(b) - Number(a));
  }, [availableHistory]);

  const switchVersion = (versionTag: string) => {
    navigate(
      router,
      `/os/bin?os=${encodeURIComponent(group + "/" + versionTag)}&path=${encodeURIComponent(path!)}`
    );
  };

  const hasVersionHistory = availableHistory.length > 1;

  return (
    <div className="flex flex-col lg:flex-row gap-6">
      {/* Version history sidebar - on right */}
      {hasVersionHistory && (
        <aside className="lg:w-64 shrink-0 order-2 lg:order-last">
          {/* Below the sticky header (as on the keys page), scrolling on
              its own when the history is taller than the window. */}
          <div className="lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
            <h3 className="text-sm font-semibold mb-3 text-muted-foreground">
              Version History ({availableHistory.length})
            </h3>
            <div className="space-y-1" onKeyDown={disclosureListKeyDown}>
              {groupedHistory.map(([major, versions]) => (
                <details
                  key={major}
                  open={versions.some(
                    (h) =>
                      h.os.build === build ||
                      `${h.os.version}_${h.os.build}` === build
                  )}
                  className="group"
                >
                  <summary className="cursor-pointer text-sm font-medium text-muted-foreground hover:text-foreground flex items-center gap-2 py-1.5 px-2 rounded hover:bg-accent">
                    <span className="group-open:rotate-90 transition-transform text-xs">
                      ▶
                    </span>
                    <span className="flex-1">{group === "iOS" ? "iOS" : group} {major}.x</span>
                    <span className="text-xs text-muted-foreground">
                      {versions.length}
                    </span>
                  </summary>
                  <div className="ml-4 mt-1 space-y-0.5 border-l border-border pl-3">
                    {versions.map((h) => {
                      const isCurrent =
                        h.os.build === build ||
                        `${h.os.version}_${h.os.build}` === build;
                      const versionTag = `${h.os.version}_${h.os.build}`;
                      const isComparing = compareWith === versionTag;

                      return (
                        <div
                          key={h.os.build}
                          className={`flex items-center gap-1 px-2 py-1 text-sm rounded transition-colors ${
                            isCurrent
                              ? "relative bg-primary/10 text-primary font-medium before:absolute before:inset-y-1 before:-left-[13.5px] before:w-0.5 before:rounded-full before:bg-primary"
                              : isComparing
                                ? "bg-yellow-100 dark:bg-yellow-900/50"
                                : "hover:bg-accent"
                          }`}
                        >
                          <button
                            onClick={() => !isCurrent && switchVersion(versionTag)}
                            disabled={isCurrent}
                            className={`flex-1 text-left ${
                              isCurrent
                                ? ""
                                : "text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            <span className={isCurrent ? "" : "cursor-pointer"}>
                              {h.os.version}
                            </span>
                            {isCurrent && (
                              <span className="ml-1 text-xs opacity-85">
                                (current)
                              </span>
                            )}
                            {isComparing && (
                              <span className="ml-1 text-xs text-yellow-700 dark:text-yellow-300">
                                (diff)
                              </span>
                            )}
                          </button>
                          {!isCurrent && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setCompareWith(isComparing ? null : versionTag);
                              }}
                              className={`p-1 rounded transition-colors ${
                                isComparing
                                  ? "text-yellow-700 dark:text-yellow-300 hover:bg-yellow-200 dark:hover:bg-yellow-800"
                                  : "text-muted-foreground hover:text-foreground hover:bg-accent"
                              }`}
                              title={isComparing ? "Close diff" : `Compare with ${h.os.version}`}
                            >
                              <GitCompare className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </details>
              ))}
            </div>
          </div>
        </aside>
      )}

      {/* Main content */}
      <main className="flex-1 min-w-0 space-y-4">
        {/* The path, with the XML's actions on its row: floating over the
            code block they pushed its first line down. */}
        <div className="flex items-center gap-3">
          <p
            className="min-w-0 flex-1 truncate text-muted-foreground"
            title={path || ""}
          >
            <code className="text-sm">{path}</code>
          </p>
          {!loading && !compareWith && xml && (
            <div className="flex shrink-0 gap-1">
              <CopyButton text={xml} label="Copy XML" />
              <DownloadButton
                content={rawXml}
                filename={`${path?.split("/").pop() || "entitlements"}.plist`}
              />
            </div>
          )}
        </div>

        {loading && (
          <div className="space-y-2">
            <div className="h-6 w-32 bg-muted rounded animate-pulse" />
            <div className="h-64 bg-muted rounded animate-pulse" />
          </div>
        )}

        {!loading && compareWith && compareLoading && (
          <div className="h-64 bg-muted rounded animate-pulse" />
        )}

        {!loading && compareWith && !compareLoading && compareXml && (
          <DiffViewer
            oldXml={compareXml}
            newXml={normalizedXml}
            oldLabel={compareWith}
            newLabel={build}
          />
        )}

        {!loading && !compareWith && xml && (
          <div>
            <SyntaxHighlighter
              language="xml"
              showLineNumbers={true}
              // Colored by .plist-code in globals.css, from the site's tokens.
              useInlineStyles={false}
              // Otherwise <code> keeps the default theme's inline color/shadow.
              codeTagProps={{ style: {} }}
              className="plist-code"
              renderer={({ rows, stylesheet, useInlineStyles }) => {
                function addLink(
                  node: rendererNode,
                  linkable: boolean,
                  inTag = false,
                ): rendererNode {
                  if (
                    inTag &&
                    node.type === "text" &&
                    (node.value === "true" || node.value === "false")
                  ) {
                    return {
                      type: "element",
                      tagName: "span",
                      children: [node],
                      properties: { className: ["token", "boolean"] },
                    } as rendererNode;
                  }
                  if (
                    linkable &&
                    !inTag &&
                    node.type === "text" &&
                    xmlKeys.has(node.value as string)) {
                    return {
                      type: "element",
                      tagName: "span",
                      children: [
                        {
                          type: "element",
                          tagName: "a",
                          children: [
                            {
                              type: "text",
                              value: node.value as string,
                            } as rendererNode,
                          ],
                          properties: {
                            className: ["hover:underline"],
                            href: withBase(
                              `/os/find?key=${encodeURIComponent(
                                node.value as string,
                              )}&os=${encodeURIComponent(os!)}`,
                            ),
                          },
                        } as rendererNode,
                      ],
                      properties: { className: ["linked-key"] },
                    } as rendererNode;
                  }

                  if (node.children) {
                    const tag =
                      inTag ||
                      (node.properties?.className as string[] | undefined)?.includes("tag");
                    node.children = node.children.map((child) => addLink(child, linkable, tag));
                  }
                  return node;
                }

                // Only <key> lines link, so a string value that happens to
                // equal a key name stays a value.
                function textOf(node: rendererNode): string {
                  if (node.type === "text") return String(node.value ?? "");
                  return (node.children ?? []).map(textOf).join("");
                }

                return rows.map((row, i) => {
                  const isKeyLine = /^\s*(?:\d+)?\s*<key>/.test(textOf(row));
                  return createElement({
                    node: addLink(row, isKeyLine),
                    stylesheet,
                    useInlineStyles,
                    key: `code-segment-${i}`,
                  });
                });
              }}
            >
              {xml}
            </SyntaxHighlighter>
          </div>
        )}

        {!loading && !xml && (
          <div className="text-center py-12 text-muted-foreground">
            <p>No entitlement data found for this binary.</p>
          </div>
        )}
      </main>
    </div>
  );
}
