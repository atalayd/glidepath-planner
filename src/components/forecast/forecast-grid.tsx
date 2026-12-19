"use client";

import { Check, Download, Maximize2, Minimize2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { ForecastResult, PlanInput } from "@/engine";
import { Button } from "@/components/ui/button";
import { monthLabel } from "@/lib/format";
import { formatCents } from "@/lib/money";
import { cn } from "@/lib/utils";

function toCsv(plan: PlanInput, result: ForecastResult): string {
  const header = [
    "Month",
    ...plan.cards.map((c) => `${c.name} payment`),
    ...plan.cards.map((c) => `${c.name} balance`),
    "Total paid",
    "Total remaining",
    "Freed/mo",
  ];
  const rows = result.months.map((m) => {
    const byId = new Map(m.cards.map((c) => [c.cardId, c]));
    const cents = (v: number | undefined) => ((v ?? 0) / 100).toFixed(2);
    return [
      m.month,
      ...plan.cards.map((c) => cents(byId.get(c.id)?.paymentCents)),
      ...plan.cards.map((c) => cents(byId.get(c.id)?.balanceCents)),
      cents(m.paymentsCents),
      cents(m.totalBalanceCents),
      cents(m.recurringFreedCents),
    ].join(",");
  });
  return [header.join(","), ...rows].join("\n");
}

function downloadCsv(plan: PlanInput, result: ForecastResult): void {
  const blob = new Blob([toCsv(plan, result)], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "glidepath-forecast.csv";
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * The Excel replacement: months as rows, cards as columns, every number
 * computed by the engine — nothing in the grid can silently break.
 */
export function ForecastGrid({
  plan,
  result,
}: {
  plan: PlanInput;
  result: ForecastResult;
}) {
  const [expanded, setExpanded] = useState(false);
  const cards = plan.cards.filter((c) => c.balanceCents > 0);
  const planned = new Map(cards.map((c) => [c.id, c.plannedPaymentCents]));
  const promoEnd = new Map(cards.map((c) => [c.id, c.promoEndMonth]));
  const cumulativePaid = result.months.reduce((sum, month) => sum + month.paymentsCents, 0);
  const paidByCard = new Map<string, number>();
  for (const month of result.months) {
    for (const c of month.cards) paidByCard.set(c.cardId, (paidByCard.get(c.cardId) ?? 0) + c.paymentCents);
  }

  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [expanded]);

  return (
    <>
      {expanded && (
        <div
          aria-hidden
          className="fixed inset-0 z-40 bg-background/70 backdrop-blur-sm"
          onClick={() => setExpanded(false)}
        />
      )}
    <div
      className={cn(
        // overflow-hidden keeps the footer row's square cells inside the rounded corners.
        "min-w-0 overflow-hidden rounded-2xl border bg-card",
        expanded && "fixed inset-2 z-50 flex flex-col shadow-2xl md:inset-6",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3">
        <div>
          <h2 className="font-medium">Month by month</h2>
          <p className="text-xs text-muted-foreground">
            payment → remaining balance · <span className="text-primary">↷ includes freed cash</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => downloadCsv(plan, result)}>
            <Download data-icon="inline-start" /> CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            aria-label={expanded ? "Exit full screen" : "View full screen"}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? <Minimize2 /> : <Maximize2 />}
          </Button>
        </div>
      </div>
      <div className={cn("overflow-auto", expanded ? "flex-1" : "max-h-[70vh]")}>
        <table className="w-full border-separate border-spacing-0 text-xs">
          <thead className="sticky top-0 z-20">
            <tr>
              <th className="sticky left-0 z-10 border-b bg-card px-4 py-2.5 text-left font-medium text-muted-foreground">
                Month
              </th>
              {cards.map((c) => (
                <th
                  key={c.id}
                  className="min-w-28 border-b bg-card px-3 py-2.5 text-right font-medium"
                >
                  <span className="block truncate max-w-32">{c.name}</span>
                  <span className="tnum block font-normal text-muted-foreground">
                    {formatCents(c.plannedPaymentCents)}/mo
                  </span>
                </th>
              ))}
              <th className="min-w-24 border-b bg-card px-3 py-2.5 text-right font-medium text-muted-foreground">
                Remaining
              </th>
              <th className="min-w-24 border-b bg-card px-3 py-2.5 text-right font-medium text-muted-foreground">
                Freed/mo
              </th>
            </tr>
          </thead>
          <tbody>
            {result.months.map((m) => {
              const byId = new Map(m.cards.map((c) => [c.cardId, c]));
              return (
                <tr key={m.month} className="group">
                  <td className="tnum sticky left-0 z-10 whitespace-nowrap border-b border-[var(--grid-hairline)] bg-card px-4 py-2 font-medium text-muted-foreground group-hover:text-foreground">
                    {monthLabel(m.month)}
                  </td>
                  {cards.map((c) => {
                    const state = byId.get(c.id);
                    if (!state) return <td key={c.id} className="border-b border-[var(--grid-hairline)]" />;
                    const isPayoff = state.balanceCents === 0 && state.paymentCents > 0;
                    const afterPayoff = state.balanceCents === 0 && state.paymentCents === 0;
                    const gotFreedCash = state.paymentCents > (planned.get(c.id) ?? 0);
                    const isPromoEnd = promoEnd.get(c.id) === m.month;
                    const missedPromo = isPromoEnd && state.balanceCents > 0;
                    return (
                      <td
                        key={c.id}
                        className={cn(
                          "tnum border-b border-[var(--grid-hairline)] px-3 py-2 text-right transition-colors group-hover:bg-secondary/40",
                          isPayoff && "bg-status-good/10",
                          isPromoEnd && "border-t-2 border-t-status-crit/60",
                        )}
                      >
                        {afterPayoff ? (
                          <span className="text-muted-foreground/40">—</span>
                        ) : isPayoff ? (
                          <span className="inline-flex items-center gap-1 font-medium text-status-good">
                            <Check className="size-3" />
                            paid off
                          </span>
                        ) : (
                          <>
                            <span className={cn("text-muted-foreground", gotFreedCash && "text-primary")}>
                              {gotFreedCash && "↷ "}
                              {formatCents(state.paymentCents)}
                            </span>
                            <span className={cn("block font-medium", missedPromo && "text-status-crit")}>
                              {formatCents(state.balanceCents)}
                            </span>
                          </>
                        )}
                      </td>
                    );
                  })}
                  <td className="tnum border-b border-[var(--grid-hairline)] px-3 py-2 text-right font-medium">
                    {formatCents(m.totalBalanceCents)}
                  </td>
                  <td
                    className={cn(
                      "tnum border-b border-[var(--grid-hairline)] px-3 py-2 text-right",
                      m.recurringFreedCents > 0 ? "font-medium text-primary" : "text-muted-foreground",
                    )}
                  >
                    {formatCents(m.recurringFreedCents)}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td className="sticky left-0 bg-card px-4 py-2.5 text-left">
                <span className="block font-medium">Total paid</span>
                <span className="tnum block font-semibold">{formatCents(cumulativePaid)}</span>
              </td>
              {cards.map((c) => (
                <td key={c.id} className="tnum bg-card px-3 py-2.5 text-right align-bottom font-medium">
                  {formatCents(paidByCard.get(c.id) ?? 0)}
                </td>
              ))}
              <td colSpan={2} className="bg-card" />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
    </>
  );
}
