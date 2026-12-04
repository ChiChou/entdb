"use client";
import { Folder, Key, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";
import {
  HEADER_PORTAL_END_ID,
  HEADER_PORTAL_ID,
  HEADER_PORTAL_LEFT_ID,
} from "./header-portal";
import { KeyboardShortcuts } from "./keyboard-shortcuts";
import { VersionSwitcher } from "./version-switcher";

/**
 * Glass, no border: content scrolling under it shows through, blurred,
 * which marks the edge; nearly opaque where blur isn't supported.
 */
const HEADER =
  "sticky top-0 z-50 shrink-0 bg-background/95 supports-[backdrop-filter]:bg-background/70 supports-[backdrop-filter]:backdrop-blur-xl supports-[backdrop-filter]:backdrop-saturate-150";

function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return <div className="w-8 h-8" />;
  }

  return (
    <button
      type="button"
      onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
      className="p-2 rounded-md hover:bg-accent text-muted-foreground hover:text-foreground transition-colors shrink-0"
      title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
    >
      {theme === "dark" ? (
        <Sun className="h-4 w-4" />
      ) : (
        <Moon className="h-4 w-4" />
      )}
    </button>
  );
}

function OSBreadcrumb({
  os,
  currentPage,
}: { os: string; currentPage: string }) {
  const [platform] = os.split("/");

  return (
    <div className="flex items-center gap-2 sm:gap-4 text-sm min-w-0">
      <div className="flex items-center gap-1 sm:gap-2 shrink-0">
        {/* A fixed width ("iOS", "mac", "osx"): the controls after it stay
            put across platforms. */}
        <span className="hidden w-7 text-muted-foreground sm:inline-block">
          {platform}
        </span>
        <VersionSwitcher currentOs={os} />
      </div>

      <div className="inline-flex h-9 shrink-0 items-stretch rounded-lg border border-border bg-muted/30 p-[3px]">
        <Link
          href={`/os/keys?os=${os}`}
          aria-label="Keys"
          title="Entitlement keys"
          className={`flex items-center gap-1 px-2 text-sm rounded-md transition-colors whitespace-nowrap ${
            currentPage === "keys"
              ? "bg-background text-foreground shadow-sm font-medium"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Key className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">Keys</span>
        </Link>
        <Link
          href={`/os/files?os=${os}`}
          aria-label="Files"
          title="Binaries by path"
          className={`flex items-center gap-1 px-2 text-sm rounded-md transition-colors whitespace-nowrap ${
            currentPage === "files"
              ? "bg-background text-foreground shadow-sm font-medium"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Folder className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">Files</span>
        </Link>
      </div>
    </div>
  );
}

export function NavTop() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const isHome = pathname === "/";
  const isSearch = pathname === "/search";

  const isOSPage = pathname.startsWith("/os/");
  const os = searchParams.get("os") || "";

  const currentPage = pathname.includes("/files")
    ? "files"
    : pathname.includes("/bin")
      ? "bin"
      : pathname.includes("/find")
        ? "find"
        : "keys";

  const showHeaderControls =
    isOSPage &&
    (currentPage === "keys" ||
      currentPage === "files" ||
      currentPage === "find");

  // Home and /search: the search box centred, in the same place on both
  // (opening search moves nothing); each page's other controls on the left
  // by the logo, the home's Time Machine on the right by the icons (from
  // 2xl / xl: below, the pages put them in a row under the header). On a
  // phone: the logo, the box across, the icons.
  if (isHome || isSearch)
    return (
      <header className={HEADER}>
        <div className="flex items-center gap-4 px-4 py-3 sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,32rem)_minmax(0,1fr)] md:px-6">
          <div className="flex min-w-0 items-center gap-4">
            <h1 className="shrink-0 text-xl font-bold">
              <Link
                href="/"
                className="transition-colors hover:text-muted-foreground"
              >
                entdb
              </Link>
            </h1>
            <div
              id={HEADER_PORTAL_LEFT_ID}
              className="flex min-w-0 items-center gap-2"
            />
          </div>
          <div
            id={HEADER_PORTAL_ID}
            className="flex min-w-0 flex-1 items-center"
          />
          <div className="flex shrink-0 items-center gap-2 justify-self-end">
            <div id={HEADER_PORTAL_END_ID} className="flex items-center" />
            <div className="flex items-center">
              <KeyboardShortcuts os={os} />
              <ThemeToggle />
            </div>
          </div>
        </div>
      </header>
    );

  return (
    <header className={HEADER}>
      {/*
        Four pieces: the logo, the page's controls (a release's version and
        Keys/Files), the filter, the icons.
        - Below lg: row 1 is the logo, the filter across, the icons (the
          theme toggle in the corner); row 2, the page's controls.
        - lg: one row, logo and page controls, the filter, the icons.
        - 2xl: three columns, the filter centred.
        The logo and page controls share a wrapper that is only a box from
        lg ("contents" below, so each takes its own place in the rows).
        Controls share one height (h-9) so everything lines up.
      */}
      <div
        className={cn(
          "flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 md:px-6 lg:flex-nowrap",
          // On 2xl, the filter centred.
          "2xl:grid 2xl:grid-cols-[minmax(0,1fr)_minmax(0,40rem)_minmax(0,1fr)]",
        )}
      >
        <div className="contents lg:flex lg:min-w-0 lg:items-center lg:gap-4 2xl:col-start-1">
          <h1 className="order-1 shrink-0 text-xl font-bold lg:order-none">
            <Link
              href="/"
              className="transition-colors hover:text-muted-foreground"
            >
              entdb
            </Link>
          </h1>
          {/* Hidden when the page has none, so no empty row. */}
          <div className="order-4 flex w-full min-w-0 items-center gap-2 empty:hidden lg:order-none lg:w-auto">
            {isOSPage && os && (
              <OSBreadcrumb os={os} currentPage={currentPage} />
            )}
          </div>
        </div>

        {showHeaderControls && (
          <div
            id={HEADER_PORTAL_ID}
            className="order-2 flex min-w-0 flex-1 items-center gap-2 lg:max-w-xl 2xl:col-start-2 2xl:max-w-none 2xl:flex-none 2xl:justify-self-center"
          />
        )}

        <div className="order-3 ml-auto flex shrink-0 items-center 2xl:col-start-3 2xl:justify-self-end">
          <KeyboardShortcuts os={os} />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
