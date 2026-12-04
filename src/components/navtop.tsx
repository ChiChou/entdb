"use client";

import { goHome } from "@/lib/navigate";
import { Folder, History, Key, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { HEADER_PORTAL_ID, HEADER_PORTAL_LEFT_ID } from "./header-portal";
import { KeyboardShortcuts } from "./keyboard-shortcuts";
import { VersionSwitcher } from "./version-switcher";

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
        <span className="text-muted-foreground hidden sm:inline">
          {platform}
        </span>
        <VersionSwitcher currentOs={os} />
      </div>

      <div className="inline-flex rounded-lg border border-border p-1 bg-muted/30 shrink-0">
        <Link
          href={`/os/keys?os=${os}`}
          aria-label="Keys"
          title="Entitlement keys"
          className={`flex items-center gap-1 px-2 py-1 text-sm rounded-md transition-colors whitespace-nowrap ${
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
          className={`flex items-center gap-1 px-2 py-1 text-sm rounded-md transition-colors whitespace-nowrap ${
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

function HomeControls() {
  const searchParams = useSearchParams();
  const view = searchParams.get("view");
  const options = [
    { href: "/", label: "Major Releases", active: !view },
    { href: "/?view=all", label: "All Builds", active: view === "all" },
  ];

  return (
    // Very wide screens: the home page is a timeline with every build
    // either way (directory-tabs.tsx), so there's nothing to toggle.
    <div className="inline-flex rounded-lg border border-border p-1 bg-muted/30 min-[1800px]:hidden">
      {options.map(({ href, label, active }) => (
        <Link
          key={href}
          href={href}
          // "/" after a directly loaded /?view=…: see goHome().
          onClick={
            href === "/"
              ? (event) => {
                  if (goHome()) event.preventDefault();
                }
              : undefined
          }
          aria-current={active ? "page" : undefined}
          className={`px-3 py-1 text-sm rounded-md transition-colors ${
            active
              ? "bg-background text-foreground shadow-sm font-medium"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {label}
        </Link>
      ))}
    </div>
  );
}

export function NavTop() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const isHome = pathname === "/";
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
    isHome ||
    (isOSPage &&
      (currentPage === "keys" ||
        currentPage === "files" ||
        currentPage === "find"));

  return (
    <header className="sticky top-0 z-50 shrink-0 border-b border-border bg-background">
      {/* Large screens: three columns, the filter centred between the page
          controls (left) and the icons (right). */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 md:px-6 py-3 2xl:grid 2xl:grid-cols-[minmax(0,1fr)_minmax(0,36rem)_minmax(0,1fr)]">
        {/* Left group: logo + breadcrumb + left portal */}
        <div className="flex items-center gap-4 min-w-0 flex-wrap">
          <h1 className="text-xl font-bold shrink-0">
            <Link
              href="/"
              className="hover:text-muted-foreground transition-colors"
            >
              entdb
            </Link>
          </h1>
          {isHome && <HomeControls />}
          {isHome && (
            <div
              id={HEADER_PORTAL_LEFT_ID}
              className="hidden sm:flex items-center"
            />
          )}
          {isOSPage && os && <OSBreadcrumb os={os} currentPage={currentPage} />}
        </div>

        {/* Filter sits next to the page controls (not pushed to the far edge,
            which left a wide gap on large screens); the theme toggle takes
            the far right. Wraps to its own row when there's no room. */}
        {/* With a filter it needs room to be usable, so it takes its own
            row rather than shrinking to a few letters. */}
        <div
          className={`flex flex-1 items-center gap-2 2xl:contents ${showHeaderControls ? "min-w-[18rem]" : ""}`}
        >
          {showHeaderControls && (
            <div
              id={HEADER_PORTAL_ID}
              className="flex min-w-0 max-w-xl flex-1 items-center gap-2 2xl:col-start-2 2xl:max-w-none 2xl:justify-center"
            />
          )}
          <div className="ml-auto flex items-center 2xl:col-start-3 2xl:justify-self-end">
            <Link
              href="/time-machine"
              aria-label="Time Machine"
              title="Time Machine: entitlement history"
              className={`p-2 rounded-md transition-colors shrink-0 ${
                pathname.startsWith("/time-machine")
                  ? "text-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
            >
              <History className="h-4 w-4" />
            </Link>
            <KeyboardShortcuts os={os} />
            <ThemeToggle />
          </div>
        </div>
      </div>
    </header>
  );
}
