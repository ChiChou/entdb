"use client";

import { Download } from "lucide-react";
import { Button } from "./ui/button";

export function DownloadButton({
  content,
  filename,
  label = "Download",
  type = "application/xml",
  title,
  iconOnly = false,
}: {
  /** The file's text, or a function that builds it when clicked. */
  content: string | (() => string);
  filename: string;
  label?: string;
  /** MIME type of the file. */
  type?: string;
  title?: string;
  /** Show only the icon; the label is still read by screen readers. */
  iconOnly?: boolean;
}) {
  const handleDownload = () => {
    const text = typeof content === "function" ? content() : content;
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={handleDownload}
      title={title ?? `Download ${filename}`}
      aria-label={iconOnly ? label : undefined}
      className={iconOnly ? "h-7 w-7 p-0" : "h-7 gap-1.5 px-2 text-xs"}
    >
      <Download className="h-3.5 w-3.5" />
      {!iconOnly && label}
    </Button>
  );
}
