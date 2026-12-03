import { cn } from "@/lib/utils";

/**
 * Keys added and removed, as "+60 −23": additions green, removals red (the
 * site's gained/lost colours). The signs carry the meaning too, so colour is
 * never the only cue.
 */
export function Delta({
  added,
  removed,
  className,
}: {
  added: number;
  removed: number;
  className?: string;
}) {
  return (
    <span className={cn("tabular-nums", className)}>
      <span className="text-emerald-600 dark:text-emerald-400">+{added}</span>{" "}
      <span className="text-red-600 dark:text-red-400">−{removed}</span>
    </span>
  );
}
