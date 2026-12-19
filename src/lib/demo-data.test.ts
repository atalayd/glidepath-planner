import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { buildSchedule, isValidIsoDate, simulate, ymAdd } from "@/engine";
import { sumCents } from "@/lib/checkin";
import { createDemoData } from "@/lib/demo-data";
import { parseWorkbook } from "@/lib/parse-workbook";
import { checkinSchema } from "@/lib/schemas";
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

it.each([new Date(2027, 0, 1), new Date(2028, 2, 31)])(
  "has a sample planned event that moves the payoff date, so the Plan page shows an effect (%s)",
  (now) => {
    const { household, debts, incomes, expenses, planned } = createDemoData(now);
    const plan = toPlan(currentYearMonth(now), household, debts, incomes, expenses, planned);
    const withEvents = simulate(plan).debtFreeMonth;
    const withoutEvents = simulate({ ...plan, events: [] }).debtFreeMonth;
    expect(withEvents).not.toBeNull();
    expect(withoutEvents).not.toBeNull();
    expect((withEvents ?? "") < (withoutEvents ?? "")).toBe(true);
  },
);

it.each([new Date(2027, 0, 1), new Date(2028, 2, 31)])(
  "opens with last month's check-in, valid for the import schema (%s)",
  (now) => {
    const { checkins } = createDemoData(now);
    const lastMonth = ymAdd(currentYearMonth(now), -1);
    expect(checkins.map((c) => c.id)).toEqual([lastMonth]);
    const [checkin] = checkins;
    if (!checkin) throw new Error("missing demo check-in");
    expect(() => checkinSchema.parse(checkin)).not.toThrow();
    expect(checkin.month).toBe(lastMonth);
    expect(checkin.transactions.every((t) => t.date.startsWith(lastMonth))).toBe(true);
    const spent = checkin.kpis.find((k) => k.label === "Spent");
    expect(spent?.valueCents).toBe(sumCents(checkin.transactions));
  },
);

it("shares category names with the sample workbook, so importing it adds to the demo's groups", () => {
  const { expenses } = createDemoData(new Date(2027, 0, 1));
  const file = readFileSync(new URL("../../public/sample-budget.xlsx", import.meta.url));
  const buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
  const imported = parseWorkbook(buffer, "2027-01").expenses;
  const groups = new Set([...expenses, ...imported].map((e) => e.category));
  expect(groups.size).toBe(new Set([...groups].map((c) => c.toLowerCase())).size);
  const joined = imported.filter((e) => expenses.some((d) => d.category === e.category));
  expect(joined.map((e) => e.name)).toEqual(expect.arrayContaining(["Mortgage", "Electric", "Car insurance"]));
});
