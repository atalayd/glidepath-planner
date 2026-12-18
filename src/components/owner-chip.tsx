"use client";

import { useAppData } from "@/components/layout/app-shell";
import { ownerColor } from "@/lib/colors";
import { cn } from "@/lib/utils";

/** Person label with its identity dot. Names and colors come from the household's own data. */
export function OwnerChip({ owner, className }: { owner: string; className?: string }) {
  const { household, debts, accounts } = useAppData();
  const owners = [...new Set([...debts, ...accounts, { owner }].map((item) => item.owner))].sort();
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium text-muted-foreground",
        className,
      )}
    >
      <span
        aria-hidden
        className="size-1.5 rounded-full"
        style={{ background: ownerColor(household, owner, owners.indexOf(owner)) }}
      />
      {owner}
    </span>
  );
}
