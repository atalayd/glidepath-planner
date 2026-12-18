"use client";

import { useAppData } from "@/components/layout/app-shell";
import { slotVar } from "@/lib/colors";
import { cn } from "@/lib/utils";

const OWNER_DOT: Record<string, string> = {
  joint: "bg-owner-joint",
};

/** Person label with its identity dot. Owner colors live on chips only. */
export function OwnerChip({ owner, className }: { owner: string; className?: string }) {
  const { household } = useAppData();
  const slot = household.ownerColors?.[owner];
  const dot = OWNER_DOT[owner.toLowerCase()] ?? "bg-muted-foreground";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium text-muted-foreground",
        className,
      )}
    >
      <span
        aria-hidden
        className={cn("size-1.5 rounded-full", slot === undefined && dot)}
        {...(slot !== undefined ? { style: { background: slotVar(slot) } } : {})}
      />
      {owner}
    </span>
  );
}
