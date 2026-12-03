import { ChevronsDownUp, ChevronsUpDown } from "lucide-react";

import { Button } from "@/components/ui/button";

/**
 * One labelled button above a file tree: "Expand all" until everything is
 * open, then "Collapse all". `expanded` is the tree's expandAll state (null,
 * the default view with only top-level folders open, counts as collapsed).
 */
export function ExpandAllToggle({
  expanded,
  onChange,
}: {
  expanded: boolean | null;
  onChange: (expanded: boolean) => void;
}) {
  const open = expanded === true;
  const Icon = open ? ChevronsDownUp : ChevronsUpDown;
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={() => onChange(!open)}
      className="h-7 gap-1.5 px-2 text-xs"
    >
      <Icon className="h-3.5 w-3.5" />
      {/* Both labels share one grid cell, the other one invisible, so the
          button keeps the longer label's width when toggled. */}
      <span className="grid text-left">
        <span
          className={`col-start-1 row-start-1 ${open ? "invisible" : ""}`}
          aria-hidden={open}
        >
          Expand all
        </span>
        <span
          className={`col-start-1 row-start-1 ${open ? "" : "invisible"}`}
          aria-hidden={!open}
        >
          Collapse all
        </span>
      </span>
    </Button>
  );
}
