"use client";

import { Search, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { DownloadButton } from "@/components/download-button";
import { ExpandAllToggle } from "@/components/expand-all-toggle";
import FileSystem from "@/components/filesystem";
import { HeaderPortal } from "@/components/header-portal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useQueryFilter } from "@/hooks/use-query-filter";
import { createEngine } from "@/lib/engine";
import { exportFilename, plainList } from "@/lib/export";

export default function Files() {
  const params = useSearchParams();
  const os = params.get("os") as string;
  const [group, build] = os ? os.split("/") : ["", ""];

  const [loading, setLoading] = useState(true);
  const [files, setFiles] = useState<string[]>([]);
  const [expandAll, setExpandAll] = useState<boolean | null>(null);

  const { keyword, setKeyword, debouncedKeyword } = useQueryFilter("q", 200);

  useEffect(() => {
    setLoading(true);
    createEngine(group)
      .then((engine) => engine.getPaths(build))
      .then(setFiles)
      .finally(() => setLoading(false));
  }, [group, build]);

  const filtered = useMemo(
    () =>
      files.filter((path) =>
        path.toLowerCase().includes(debouncedKeyword.toLowerCase()),
      ),
    [debouncedKeyword, files],
  );

  const isFiltering = debouncedKeyword.length > 0;

  // Reset expandAll when filter changes
  useEffect(() => {
    setExpandAll(isFiltering ? true : null);
  }, [isFiltering]);

  const filterControls = (
    <>
      <div className="relative min-w-0 flex-1 2xl:w-[32rem] 2xl:flex-none">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          type="text"
          placeholder="Filter paths..."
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
            className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7 p-0"
          >
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>
    </>
  );

  return (
    <div className="flex flex-col h-full">
      <HeaderPortal>{filterControls}</HeaderPortal>

      {!loading && (
        <div className="mb-3 flex items-center gap-3 text-sm text-muted-foreground">
          {isFiltering ? (
            <span>
              {filtered.length} of {files.length} paths
            </span>
          ) : (
            <span>{files.length} paths</span>
          )}
          {filtered.length > 0 && (
            <ExpandAllToggle expanded={expandAll} onChange={setExpandAll} />
          )}
          {/* At the far end, so the toggle's changing label can't move it. */}
          {filtered.length > 0 && (
            <div className="ml-auto">
              <DownloadButton
                content={() => plainList(filtered)}
                filename={exportFilename(
                  [group, build, isFiltering && "filtered", "paths"],
                  "txt",
                )}
                type="text/plain"
                label="Export"
                iconOnly
                title={`Download ${filtered.length === 1 ? "this path" : `these ${filtered.length} paths`} as text`}
              />
            </div>
          )}
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-auto">
        {loading ? (
          <div className="space-y-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-2 py-1">
                <div className="h-4 w-4 bg-muted rounded animate-pulse" />
                <div
                  className="h-5 bg-muted rounded animate-pulse"
                  // Deterministic widths: Math.random() differs between the
                  // server render and hydration.
                  style={{ width: `${120 + ((i * 73) % 200)}px` }}
                />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            {files.length === 0 ? (
              <p>No paths found for this OS version.</p>
            ) : (
              <p>No paths match &quot;{keyword}&quot;</p>
            )}
          </div>
        ) : (
          <FileSystem os={os} list={filtered} expandAll={expandAll} />
        )}
      </div>
    </div>
  );
}
