"use client";

import { useMemo } from "react";
import { useAppData } from "@/components/layout/app-shell";
import { OwnerChip } from "@/components/owner-chip";
import { categoryColor, slotVar } from "@/lib/colors";
import { updateHousehold } from "@/lib/db";
import { cn } from "@/lib/utils";

const SLOTS = [1, 2, 3, 4, 5] as const;

function SwatchRow({
  name,
  selected,
  onPick,
  onAuto,
}: {
  name: string;
  selected: number | undefined;
  onPick: (slot: number) => void;
  onAuto: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-2">
      {SLOTS.map((n) => (
        <button
          key={n}
          type="button"
          aria-label={`${name} color ${n}`}
          aria-pressed={selected === n}
          onClick={() => onPick(n)}
          className={cn(
            "size-5 rounded-full transition-shadow",
            selected === n && "ring-2 ring-ring ring-offset-2 ring-offset-card",
          )}
          style={{ background: slotVar(n) }}
        />
      ))}
      <button
        type="button"
        aria-label={`${name} color auto`}
        aria-pressed={selected === undefined}
        onClick={onAuto}
        className={cn(
          "ml-1 text-xs transition-colors",
          selected === undefined
            ? "font-medium text-foreground"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        Auto
      </button>
    </div>
  );
}

export function ColorSettings() {
  const { household, debts, accounts, expenses } = useAppData();

  const owners = useMemo(
    () => [...new Set([...debts.map((d) => d.owner), ...accounts.map((a) => a.owner)])].sort(),
    [debts, accounts],
  );
  const categories = useMemo(
    () => [...new Set([...expenses.map((e) => e.category), "loans"])].sort(),
    [expenses],
  );

  const setOwnerSlot = (owner: string, slot: number | null) => {
    const next = { ...(household.ownerColors ?? {}) };
    if (slot === null) delete next[owner];
    else next[owner] = slot;
    void updateHousehold(household.id, { ownerColors: next });
  };

  const setCategorySlot = (category: string, slot: number | null) => {
    const next = { ...(household.categoryColors ?? {}) };
    if (slot === null) delete next[category];
    else next[category] = slot;
    void updateHousehold(household.id, { categoryColors: next });
  };

  return (
    <section className="rounded-2xl border bg-card p-5">
      <h2 className="font-medium">Colors</h2>
      <p className="mt-0.5 text-xs text-muted-foreground">
        Pick a palette slot for each owner and category, or leave on Auto for a stable default.
      </p>

      <div className="mt-4 space-y-5">
        {owners.length > 0 && (
          <div>
            <p className="text-[13px] font-medium text-muted-foreground">Owners</p>
            <div className="mt-2 space-y-2">
              {owners.map((owner) => (
                <div key={owner} className="flex flex-wrap items-center justify-between gap-2">
                  <OwnerChip owner={owner} />
                  <SwatchRow
                    name={owner}
                    selected={household.ownerColors?.[owner]}
                    onPick={(slot) => setOwnerSlot(owner, slot)}
                    onAuto={() => setOwnerSlot(owner, null)}
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        <div>
          <p className="text-[13px] font-medium text-muted-foreground">Categories</p>
          <div className="mt-2 space-y-2">
            {categories.map((category, i) => (
              <div key={category} className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ background: categoryColor(household, category, i) }}
                  />
                  <span className="truncate text-sm capitalize">{category}</span>
                </span>
                <SwatchRow
                  // Keys are stored lowercase; the label reads them the way the row shows them.
                  name={category.charAt(0).toUpperCase() + category.slice(1)}
                  selected={household.categoryColors?.[category]}
                  onPick={(slot) => setCategorySlot(category, slot)}
                  onAuto={() => setCategorySlot(category, null)}
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
