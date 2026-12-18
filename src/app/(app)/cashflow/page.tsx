"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { EntrySheet, type Entry } from "@/components/cashflow/entry-sheet";
import { ExpensesPanel } from "@/components/cashflow/expenses-panel";
import { MoneyMixPanel } from "@/components/cashflow/money-mix-panel";
import { useAppData } from "@/components/layout/app-shell";
import { StatTile } from "@/components/stat-tile";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Button } from "@/components/ui/button";
import { Reveal } from "@/components/ui/reveal";
import { formatCents, formatCentsWhole } from "@/lib/money";

export default function CashFlowPage() {
  const { household, debts, incomes, expenses } = useAppData();
  const [entry, setEntry] = useState<Entry>({ type: "income", item: null });
  const [open, setOpen] = useState(false);

  const incomeTotal = incomes.reduce((s, i) => s + i.amountCents, 0);
  const loanTotal = debts
    .filter((d) => d.kind === "loan" && d.active)
    .reduce((s, d) => s + d.paymentCents, 0);
  const cashExpenses =
    expenses.filter((e) => e.paidFrom !== "card").reduce((s, e) => s + e.amountCents, 0) +
    loanTotal;
  const cardBudget = debts
    .filter((d) => d.kind === "card" && d.active)
    .reduce((s, d) => s + d.paymentCents, 0);

  const openEntry = (next: Entry) => {
    setEntry(next);
    setOpen(true);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Cash Flow</h1>
        <p className="text-sm text-muted-foreground">
          Monthly income, expenses, and what&apos;s left for debt.
        </p>
      </header>

      <Reveal>
        <div className="grid gap-3 sm:grid-cols-3">
          <StatTile label="Monthly income" value={<AnimatedNumber value={incomeTotal} format={formatCentsWhole} />} />
          <StatTile
            label="Cash expenses"
            value={<AnimatedNumber value={cashExpenses} format={formatCentsWhole} />}
            hint={loanTotal > 0 ? `includes ${formatCents(loanTotal)} loan payments` : undefined}
          />
          <StatTile
            label="Left for debt"
            value={<AnimatedNumber value={incomeTotal - cashExpenses} format={formatCentsWhole} />}
            hint={`cards take ${formatCents(cardBudget)} + extra ${formatCents(household.extraMonthlyCents)}`}
            hero
          />
        </div>
      </Reveal>

      <Reveal delay={0.06}>
        <section className="rounded-2xl border bg-card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-medium">Income</h2>
            <Button
              size="sm"
              variant="outline"
              onClick={() => openEntry({ type: "income", item: null })}
            >
              <Plus data-icon="inline-start" /> Add income
            </Button>
          </div>
          {incomes.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No income yet. Add your monthly household income.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {incomes.map((income) => (
                <li key={income.id}>
                  <button
                    type="button"
                    onClick={() => openEntry({ type: "income", item: income })}
                    className="flex w-full items-center gap-3 rounded-xl border px-4 py-2.5 text-left transition-colors hover:bg-secondary/40"
                  >
                    <span className="min-w-0 flex-1 truncate text-sm">{income.name}</span>
                    <span className="tnum text-sm font-semibold">
                      {formatCents(income.amountCents)}/mo
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </Reveal>

      <Reveal delay={0.12}>
        <MoneyMixPanel storageKey="cashflow-mix-viz" />
      </Reveal>

      <Reveal delay={0.18}>
        <ExpensesPanel storagePrefix="cashflow" />
      </Reveal>

      {/* Income-only here — expense add/edit lives inside ExpensesPanel's own sheet. */}
      <EntrySheet
        householdId={household.id}
        categories={[]}
        paidFromOptions={[]}
        entry={entry}
        open={open}
        onClose={() => setOpen(false)}
      />
    </div>
  );
}
