"use client";

import { ChartBar, ChartColumnDecreasing, ChartPie } from "lucide-react";
import { useMemo, type ReactElement } from "react";
import { CashWaterfall } from "@/components/charts/cash-waterfall";
import { CategoryBars, CategoryDonut } from "@/components/charts/category-donut";
import { ChartSwitcher, useChartChoice } from "@/components/charts/chart-switcher";
import { useAppData } from "@/components/layout/app-shell";
import { categoryColor } from "@/lib/colors";
import { cn } from "@/lib/utils";

const VIEWS = [
  { id: "waterfall", label: "Waterfall", icon: ChartColumnDecreasing },
  { id: "donut", label: "Donut", icon: ChartPie },
  { id: "bars", label: "Bars", icon: ChartBar },
] as const;

/**
 * "Where the money goes" panel: waterfall (income → left over), donut, or
 * bar mix of cash expense categories. Self-contained — reads app data itself
 * so it drops onto any page inside AppShell.
 */
export function MoneyMixPanel({
  storageKey,
  className,
}: {
  storageKey: string;
  className?: string;
}): ReactElement {
  const { household, debts, expenses } = useAppData();
  const [view, setView] = useChartChoice(storageKey, "waterfall");

  const categoryTotals = useMemo(() => {
    const loanTotal = debts
      .filter((d) => d.kind === "loan" && d.active)
      .reduce((s, d) => s + d.paymentCents, 0);
    const totals = new Map<string, number>();
    for (const e of expenses) {
      if (e.paidFrom === "card") continue;
      totals.set(e.category, (totals.get(e.category) ?? 0) + e.amountCents);
    }
    if (loanTotal > 0) totals.set("loans", (totals.get("loans") ?? 0) + loanTotal);
    return totals;
  }, [expenses, debts]);

  const colorFor = (category: string, autoIndex: number): string =>
    categoryColor(household, category, autoIndex);

  const subtitle =
    view === "donut"
      ? "Cash expense mix by category."
      : view === "bars"
        ? "Categories ranked by monthly cost."
        : "Income to left over, one step at a time.";

  return (
    <section className={cn("rounded-2xl border bg-card p-5", className)}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-medium">Where the money goes</h2>
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </div>
        <ChartSwitcher options={VIEWS} value={view} onChange={setView} />
      </div>
      {view === "donut" ? (
        <CategoryDonut totals={categoryTotals} colorFor={colorFor} />
      ) : view === "bars" ? (
        <CategoryBars totals={categoryTotals} colorFor={colorFor} />
      ) : (
        <CashWaterfall />
      )}
    </section>
  );
}
