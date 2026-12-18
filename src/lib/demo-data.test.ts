import { expect, it } from "vitest";
import { buildSchedule, isValidIsoDate, simulate } from "@/engine";
import { createDemoData } from "@/lib/demo-data";
import { buildPromoDeadlines } from "@/lib/promo-deadlines";
import { currentYearMonth, toPlan } from "@/lib/toPlan";
import { currentIsoDate, toSchedule } from "@/lib/toSchedule";

it.each([new Date(2027, 0, 1), new Date(2028, 2, 31)])(
  "keeps the demo forecast and payment calendar useful across month boundaries (%s)",
  (now) => {
    const { household, debts, incomes, expenses, planned, accounts, snapshots } = createDemoData(now);
    const plan = toPlan(currentYearMonth(now), household, debts, incomes, expenses, planned);
    const result = simulate(plan);
    const deadlines = buildPromoDeadlines(plan, result);
    expect(result.debtFreeMonth).not.toBeNull();
    expect(new Set(deadlines.map((d) => d.status))).toEqual(new Set(["short", "on-track"]));

    const today = currentIsoDate(now);
    const calendar = buildSchedule(toSchedule(today, 60, debts, incomes, expenses, accounts));
    expect(calendar.unscheduled).toEqual([]);
    expect(calendar.transfers.some((t) => t.cents > 0 && t.shortCents === 0)).toBe(true);
    expect(snapshots.length).toBeGreaterThan(1);
    expect(snapshots.every((s) => isValidIsoDate(s.id) && s.id < today)).toBe(true);
  },
);
