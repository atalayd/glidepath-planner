import type { ReactElement } from "react";
import { formatCentsWhole } from "@/lib/money";
import type { Checkin } from "@/lib/schemas";

type BudgetRow = Checkin["budget"][number];

/**
 * Plan vs realistic vs the month's actual, per everyday category. The bar is
 * the actual; the two ticks mark plan (dotted) and realistic (solid).
 */
export function BudgetCompare({
  budget,
  actualByCategory,
  monthShort,
}: {
  budget: readonly BudgetRow[];
  actualByCategory: ReadonlyMap<string, number>;
  monthShort: string;
}): ReactElement {
  const actual = (category: string): number => actualByCategory.get(category) ?? 0;
  const max = Math.max(
    1,
    ...budget.flatMap((b) => [b.planCents, b.realisticCents, actual(b.category)]),
  );
  const pct = (cents: number): string => `${Math.min((cents / max) * 100, 100)}%`;
  const totals = budget.reduce(
    (t, b) => ({
      plan: t.plan + b.planCents,
      realistic: t.realistic + b.realisticCents,
      actual: t.actual + actual(b.category),
    }),
    { plan: 0, realistic: 0, actual: 0 },
  );
  const outside = [...actualByCategory.entries()].filter(
    ([category, cents]) => cents !== 0 && !budget.some((b) => b.category === category),
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-2 w-4 rounded-full bg-[var(--chart-1)]" /> {monthShort} actual
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-3 w-0 border-l-2 border-dotted border-foreground/70" /> Plan
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-3 w-0.5 bg-[var(--chart-2)]" /> Realistic
        </span>
      </div>
      <ul className="divide-y">
        {budget.map((b) => {
          const spent = actual(b.category);
          return (
            <li key={b.label} className="py-3">
              <div className="flex items-baseline gap-2">
                <p className="min-w-0 flex-1 text-sm font-medium">{b.label}</p>
                <p className="tnum shrink-0 text-sm font-semibold">{formatCentsWhole(spent)}</p>
              </div>
              <div className="relative mt-1.5 h-2.5 rounded-full bg-secondary">
                <div
                  className="h-full rounded-full bg-[var(--chart-1)]"
                  style={{ width: pct(spent) }}
                />
                <span
                  aria-hidden
                  className="absolute -top-1 -bottom-1 border-l-2 border-dotted border-foreground/70"
                  style={{ left: pct(b.planCents) }}
                />
                <span
                  aria-hidden
                  className="absolute -top-1 -bottom-1 w-0.5 bg-[var(--chart-2)]"
                  style={{ left: pct(b.realisticCents) }}
                />
              </div>
              <div className="tnum mt-1.5 flex gap-3 text-xs text-muted-foreground">
                <span>plan {formatCentsWhole(b.planCents)}</span>
                <span>
                  realistic{" "}
                  <span className="font-medium text-foreground">{formatCentsWhole(b.realisticCents)}</span>
                </span>
                {spent > b.realisticCents && (
                  <span className="ml-auto font-medium text-foreground">
                    +{formatCentsWhole(spent - b.realisticCents)} over
                  </span>
                )}
              </div>
              {b.note && <p className="mt-1 text-xs text-muted-foreground">{b.note}</p>}
            </li>
          );
        })}
      </ul>
      <div className="tnum grid grid-cols-3 gap-2 rounded-xl bg-secondary/50 p-3 text-center">
        {[
          ["Plan", totals.plan],
          ["Realistic", totals.realistic],
          [monthShort, totals.actual],
        ].map(([label, cents]) => (
          <div key={label}>
            <p className="text-[11px] text-muted-foreground">{label}</p>
            <p className="text-base font-semibold">{formatCentsWhole(Number(cents))}</p>
          </div>
        ))}
      </div>
      {outside.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Also spent, budgeted elsewhere:{" "}
          {outside.map(([category, cents]) => `${category} ${formatCentsWhole(cents)}`).join(" · ")}
        </p>
      )}
    </div>
  );
}
