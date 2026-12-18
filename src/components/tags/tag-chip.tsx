import type { Tag } from "@/lib/schemas";
import { cn } from "@/lib/utils";

/** Tag identity dot uses the chart slot palette; text stays in ink tokens. */
export function TagChip({
  tag,
  selected,
  onClick,
  className,
}: {
  tag: Tag;
  selected?: boolean | undefined;
  onClick?: (() => void) | undefined;
  className?: string | undefined;
}) {
  const dot = { background: `var(--chart-${tag.colorSlot})` };
  const body = (
    <>
      <span aria-hidden className="size-1.5 rounded-full" style={dot} />
      {tag.name}
    </>
  );
  const classes = cn(
    "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium",
    selected ? "border-primary/60 bg-primary/10 text-foreground" : "text-muted-foreground",
    onClick && "cursor-pointer transition-colors hover:text-foreground",
    className,
  );
  if (!onClick) return <span className={classes}>{body}</span>;
  return (
    <button type="button" onClick={onClick} className={classes} aria-pressed={selected}>
      {body}
    </button>
  );
}
