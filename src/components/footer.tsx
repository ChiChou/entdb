const BUILD_TIME =
  process.env.NEXT_PUBLIC_BUILD_TIME || new Date().toISOString();

/**
 * Unambiguous and the same everywhere ("Dec 4, 2026"): a numeric date reads
 * differently by region, and a locale-dependent one could differ between
 * the static build and the browser.
 */
const builtOn = new Date(BUILD_TIME).toLocaleDateString("en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

/** The project's repositories, then where to find its author. */
const LINKS = [
  { href: "https://github.com/ChiChou/entdb", label: "Source" },
  { href: "https://github.com/ChiChou/entdb-indexer", label: "Indexer" },
  { href: "https://github.com/ChiChou/entdb-data", label: "Data" },
];
const AUTHOR = {
  href: "https://infosec.exchange/@codecolorist",
  label: "Mastodon",
};

/**
 * Site footer: one centred line, as the header's centre holds together:
 * what the site is, its repositories and its author, then when it was built
 * (its version), quieter. Not split to the edges (on a wide screen they'd be
 * thousands of pixels apart), no tinted band (it read as a status bar), no
 * border (spacing ends the page; the header has none either).
 */
export function Footer() {
  return (
    <footer className="mt-auto pt-4">
      <nav
        aria-label="Project"
        // Spacing separates, no dot connectors (AGENTS.md): wider between
        // the description and the links than between links.
        className="flex flex-wrap items-center justify-center gap-x-8 gap-y-1 px-4 py-5 text-sm text-muted-foreground md:px-6"
      >
        <span>Entitlements across iOS and macOS releases</span>
        <span className="flex flex-wrap items-center justify-center gap-x-4">
          {[...LINKS, AUTHOR].map((link) => (
            <ExternalLink key={link.href} {...link} />
          ))}
        </span>
        {/* The site's version: when it was built (the exact time on hover). */}
        <span className="text-xs text-muted-foreground/70">
          Built{" "}
          <time dateTime={BUILD_TIME} title={BUILD_TIME}>
            {builtOn}
          </time>
        </span>
      </nav>
    </footer>
  );
}

function ExternalLink({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="underline-offset-4 transition-colors hover:text-foreground hover:underline"
    >
      {label}
    </a>
  );
}
