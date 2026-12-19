"use client";

import { ChartArea, ChartColumn, ChartLine, TrendingDown } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ChartSwitcher, useChartChoice } from "@/components/charts/chart-switcher";
import { FreedCashChart, NetCashFlowChart } from "@/components/charts/freed-cash-chart";
import { GlidepathChart } from "@/components/charts/glidepath-chart";
import { TimelinePanel } from "@/components/charts/timeline-panel";
import { CashSection } from "@/components/dashboard/cash-section";
import { PromoDeadlines } from "@/components/dashboard/promo-deadlines";
import { DebtSheet } from "@/components/debts/debt-sheet";
import { useAppData } from "@/components/layout/app-shell";
import type { Debt } from "@/lib/schemas";
import { StatTile } from "@/components/stat-tile";
import { AnimatedMonth, AnimatedNumber } from "@/components/ui/animated-number";
import { Button } from "@/components/ui/button";
import { useForecast } from "@/hooks/useForecast";
import { monthLabel, monthsBetween } from "@/lib/format";
import { formatCents, formatCentsWhole } from "@/lib/money";
import { cn } from "@/lib/utils";

const CASH_VIEWS = [
  {
    id: "glidepath",
    label: "Glidepath",
    icon: ChartArea,
    title: "The glidepath",
    subtitle: "card balances by owner, month by month until they reach zero",
  },
  {
    id: "freed",
    label: "Freed cash",
    icon: ChartLine,
    title: "Freed-up cash over time",
    subtitle: "each payoff frees its payment for the next card, and then for you",
  },
  {
    id: "net",
    label: "Net cash flow",
    icon: ChartColumn,
    title: "Net cash flow",
    subtitle: "income minus expenses and card payments, month by month",
  },
] as const;

export default function DashboardPage() {
  const { debts, household, tags, accounts, incomes, expenses } = useAppData();
  const { plan, result } = useForecast();
  const [ownerFilter, setOwnerFilter] = useState<string | null>(null);
  const [editing, setEditing] = useState<Debt | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [cashViz, setCashViz] = useChartChoice("dash-cash-viz", "glidepath");
  const cashView = CASH_VIEWS.find((v) => v.id === cashViz) ?? CASH_VIEWS[0];

  const owners = useMemo(
    () => [...new Set(debts.filter((d) => d.kind === "card").map((d) => d.owner))].sort(),
    [debts],
  );
  const allOwners = useMemo(() => [...new Set(debts.map((d) => d.owner))].sort(), [debts]);

  const editCard = (cardId: string) => {
    const debt = debts.find((d) => d.id === cardId);
    if (!debt) return;
    setEditing(debt);
    setSheetOpen(true);
  };

  const totalDebt = plan.cards.reduce((s, c) => s + c.balanceCents, 0);
  const budget =
    plan.cards.reduce((s, c) => s + c.plannedPaymentCents, 0) + (plan.extraMonthlyCents ?? 0);
  const freedNow = result.months[0]?.recurringFreedCents ?? 0;
  const debtSpark = result.months.map((m) => m.totalBalanceCents);
  const freedSpark = result.months.map((m) => m.recurringFreedCents);

  const hasCashData = accounts.length > 0 || incomes.length > 0 || expenses.length > 0;
  const hasCardDebt = plan.cards.some((c) => c.balanceCents > 0);

  if (debts.length === 0 && !hasCashData) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center justify-center gap-4 py-24 text-center">
        <TrendingDown className="size-10 text-primary" />
        <h1 className="text-2xl font-semibold tracking-tight">Welcome to Glidepath</h1>
        <p className="text-muted-foreground">
          Add your income, expenses and 0% APR cards, or import them from your
          Excel sheet, and your payoff plan appears here.
        </p>
        <div className="flex gap-2">
          <Button nativeButton={false} render={<Link href="/import" />}>
            Import from Excel
          </Button>
          <Button variant="outline" nativeButton={false} render={<Link href="/debts" />}>
            Add cards manually
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            {household.name} · plan starts {monthLabel(plan.startMonth)}
          </p>
        </div>
        {owners.length > 1 && (
          <div className="flex rounded-lg border p-0.5">
            {[null, ...owners].map((o) => (
              <button
                key={o ?? "all"}
                type="button"
                onClick={() => setOwnerFilter(o)}
                className={cn(
                  "rounded-md px-3 py-1 text-sm text-muted-foreground transition-colors",
                  ownerFilter === o && "bg-secondary text-foreground",
                )}
              >
                {o ?? "All"}
              </button>
            ))}
          </div>
        )}
      </header>

      <CashSection onEditDebt={editCard} />

      {!hasCardDebt ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed p-10 text-center">
          <TrendingDown className="size-8 text-primary" />
          <p className="max-w-sm text-sm text-muted-foreground">
            No card balances to pay down. Add a card and its payoff plan shows up here.
          </p>
          <Button variant="outline" nativeButton={false} render={<Link href="/debts" />}>
            Add a card
          </Button>
        </div>
      ) : (
        <>
          <div className="pt-2">
            <h2 className="text-lg font-semibold tracking-tight">Payoff plan</h2>
            <p className="text-sm text-muted-foreground">
              how the cards get paid off from here, and when each 0% window closes
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatTile
              label="Total card debt"
              value={<AnimatedNumber value={totalDebt} format={formatCentsWhole} />}
              hint={`across ${plan.cards.filter((c) => c.balanceCents > 0).length} cards`}
              spark={debtSpark}
            />
            <StatTile
              label="Monthly card budget"
              value={<AnimatedNumber value={budget} format={formatCents} />}
              hint={`of ${formatCentsWhole(plan.incomeCents)} income`}
            />
            <StatTile
              label="Freed up this month"
              value={<AnimatedNumber value={freedNow} format={(v) => `${formatCents(v)}/mo`} />}
              hint="payments from cards you already cleared"
              spark={freedSpark}
            />
            <StatTile
              label="Card payoff date"
              value={result.debtFreeMonth ? <AnimatedMonth month={result.debtFreeMonth} /> : "—"}
              hint={
                result.debtFreeMonth
                  ? `in ${monthsBetween(plan.startMonth, result.debtFreeMonth)} months`
                  : "not within plan horizon"
              }
            />
          </div>

          <div className="grid items-start gap-6 lg:grid-cols-5">
            <PromoDeadlines
              plan={plan}
              result={result}
              ownerFilter={ownerFilter}
              onEditCard={editCard}
              className="lg:col-span-2"
            />
            <section className="rounded-2xl border bg-card p-5 lg:col-span-3">
              <div className="mb-3 flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-medium">{cashView.title}</h2>
                  <p className="mt-1 text-xs text-muted-foreground">{cashView.subtitle}</p>
                </div>
                <ChartSwitcher options={CASH_VIEWS} value={cashView.id} onChange={setCashViz} />
              </div>
              {cashView.id === "glidepath" && <GlidepathChart plan={plan} result={result} />}
              {cashView.id === "freed" && <FreedCashChart result={result} />}
              {cashView.id === "net" && <NetCashFlowChart result={result} />}
            </section>
          </div>

          <TimelinePanel plan={plan} result={result} onEditCard={editCard} ownerFilter={ownerFilter} />
        </>
      )}

      <DebtSheet
        householdId={household.id}
        owners={allOwners}
        tags={tags}
        debt={editing}
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
      />
    </div>
  );
}
