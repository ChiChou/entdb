"use client";

import { type ReactNode, useEffect, useState } from "react";
import { createPortal } from "react-dom";

export const HEADER_PORTAL_ID = "header-controls-portal";
export const HEADER_PORTAL_LEFT_ID = "header-controls-portal-left";
/** Home and /search only: by the header's icons. */
export const HEADER_PORTAL_END_ID = "header-controls-portal-end";

interface HeaderPortalProps {
  children: ReactNode;
  /** left: by the logo; right (the default): the filter's place; end: by
   *  the icons. */
  position?: "left" | "right" | "end";
}

export function HeaderPortal({
  children,
  position = "right",
}: HeaderPortalProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;

  const targetId =
    position === "left"
      ? HEADER_PORTAL_LEFT_ID
      : position === "end"
        ? HEADER_PORTAL_END_ID
        : HEADER_PORTAL_ID;
  const target = document.getElementById(targetId);
  if (!target) return null;

  return createPortal(children, target);
}
