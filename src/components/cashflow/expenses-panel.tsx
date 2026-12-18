"use client";

import { CreditCard, GripVertical, Plus } from "lucide-react";
import { useMemo, useState, type ReactElement } from "react";
import { EntrySheet, type Entry } from "@/components/cashflow/entry-sheet";
import { useAppData } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { CollapsibleSection } from "@/components/ui/collapsible-section";
import { updateItem } from "@/lib/db";
import { formatCents } from "@/lib/money";
import type { Expense } from "@/lib/schemas";
import { cn } from "@/lib/utils";

/** sortIndex asc (unset sinks to the end), then amount desc. */
function byDisplayOrder(a: Expense, b: Expense): number {
  const ai = a.sortIndex ?? Number.POSITIVE_INFINITY;
  const bi = b.sortIndex ?? Number.POSITIVE_INFINITY;
  if (ai !== bi) return ai - bi;
  return b.amountCents - a.amountCents;
}

/**
 * Self-contained Expenses panel: category groups as collapsible sections,
 * drag-to-reorder rows within a category, and its own EntrySheet for
 * add/edit — drops onto any page that lives inside AppShell.
 */
export function ExpensesPanel({
  storagePrefix,
  className,
}: {
  storagePrefix: string;
  className?: string;
}): ReactElement {
  const { household, debts, expenses } = useAppData();
  const [entry, setEntry] = useState<Entry>({ type: "expense", item: null });
  const [open, setOpen] = useState(false);
  const [drag, setDrag] = useState<{ category: string; id: string } | null>(null);
  const [dropId, setDropId] = useState<string | null>(null);

  const categories = useMemo(
    () => [...new Set(expenses.map((e) => e.category))].sort(),
    [expenses],
  );

  const paidFromOptions = useMemo(
    () =>
      [
        ...new Set([
          "card",
          ...expenses.flatMap((e) => (e.paidFrom ? [e.paidFrom] : [])),
          ...debts.flatMap((d) => (d.paidFrom ? [d.paidFrom] : [])),
        ]),
      ].sort(),
    [expenses, debts],
  );

  const grouped = useMemo(() => {
    const groups = new Map<string, Expense[]>();
    for (const e of expenses) groups.set(e.category, [...(groups.get(e.category) ?? []), e]);
    return [...groups.entries()]
      .map(([category, list]) => ({
        category,
        list: [...list].sort(byDisplayOrder),
        subtotal: list.reduce((s, e) => s + e.amountCents, 0),
      }))
      .sort((a, b) => b.subtotal - a.subtotal);
  }, [expenses]);

  const openEntry = (item: Expense | null): void => {
    setEntry({ type: "expense", item });
    setOpen(true);
  };

  /** Move the dragged row to the target row's slot, then persist spaced indexes. */
  const reorder = (list: Expense[], fromId: string, toId: string): void => {
    const ids = list.map((e) => e.id);
    const from = ids.indexOf(fromId);
    const to = ids.indexOf(toId);
    if (from < 0 || to < 0 || from === to) return;
    ids.splice(to, 0, ...ids.splice(from, 1));
    void Promise.all(
      ids.map((id, i) => updateItem(household.id, "expenses", id, { sortIndex: i * 10 })),
    );
  };

  return (
    <section className={cn("rounded-2xl border bg-card p-5", className)}>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-medium">Expenses</h2>
        <Button size="sm" variant="outline" onClick={() => openEntry(null)}>
          <Plus data-icon="inline-start" /> Add expense
        </Button>
      </div>

      {grouped.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          No expenses yet. Add rent, utilities, insurance and the like.
        </p>
      ) : (
        <div className="space-y-3">
          {grouped.map(({ category, list, subtotal }) => (
            <CollapsibleSection
              key={category}
              storageKey={`${storagePrefix}-cat-${category}`}
              title={
                <p className="text-[13px] font-medium capitalize text-muted-foreground">
                  {category}
                </p>
              }
              right={
                <span className="tnum text-xs text-muted-foreground">
                  {formatCents(subtotal)}
                </span>
              }
            >
              <ul className="space-y-1.5 pt-1.5">
                {list.map((expense) => (
                  <li
                    key={expense.id}
                    onDragOver={(e) => {
                      if (!drag || drag.category !== category || drag.id === expense.id) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      setDropId(expense.id);
                    }}
                    onDragLeave={() => setDropId((v) => (v === expense.id ? null : v))}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (drag && drag.category === category) reorder(list, drag.id, expense.id);
                      setDrag(null);
                      setDropId(null);
                    }}
                    className={cn(
                      "group flex items-center rounded-xl border transition-colors hover:bg-secondary/40",
                      dropId === expense.id &&
                        drag?.category === category &&
                        "border-primary/60 bg-primary/5",
                      drag?.id === expense.id && "opacity-50",
                    )}
                  >
                    <span
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", expense.id);
                        setDrag({ category, id: expense.id });
                      }}
                      onDragEnd={() => {
                        setDrag(null);
                        setDropId(null);
                      }}
                      title="Drag to reorder"
                      className="flex cursor-grab items-center self-stretch pl-2 text-muted-foreground opacity-0 transition-opacity active:cursor-grabbing group-hover:opacity-100"
                    >
                      <GripVertical className="size-4" />
                    </span>
                    <button
                      type="button"
                      onClick={() => openEntry(expense)}
                      className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pl-1 pr-4 text-left"
                    >
                      <span className="min-w-0 flex-1 truncate text-sm">{expense.name}</span>
                      {expense.paidFrom === "card" && (
                        <span
                          className="flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[11px] text-muted-foreground"
                          title="Charged to a card, so it's left out of cash flow. The card payment covers it."
                        >
                          <CreditCard className="size-3" /> on card · not cash
                        </span>
                      )}
                      <span className="tnum text-sm font-medium">
                        {formatCents(expense.amountCents)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </CollapsibleSection>
          ))}
        </div>
      )}

      <EntrySheet
        householdId={household.id}
        categories={categories}
        paidFromOptions={paidFromOptions}
        entry={entry}
        open={open}
        onClose={() => setOpen(false)}
      />
    </section>
  );
}
