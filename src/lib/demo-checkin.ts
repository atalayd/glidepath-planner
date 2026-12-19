import { ymAdd, type YearMonth } from "@/engine";
import { isoAddDays, isoOnDay } from "@/engine/day";
import { sumCents } from "@/lib/checkin";
import { formatCentsWhole } from "@/lib/money";
import { monthLabel } from "@/lib/format";
import type { Checkin, CheckinTxn, Debt } from "@/lib/schemas";

type Row = [day: number, merchant: string, cents: number, category: string, verdict: CheckinTxn["verdict"], reason: string, account?: string];

const ROWS: Row[] = [
  [2, "Neighborhood grocer", 11_240, "Food", "need", "Groceries"],
  [4, "Corner cafe", 1_450, "Food", "cut", "Dining out"],
  [6, "City transit", 9_000, "Transport", "need", "Commute"],
  [8, "Neighborhood grocer", 9_870, "Food", "need", "Groceries"],
  [9, "Streaming service", 1_599, "Fun", "cut", "Subscriptions", "Travel card"],
  [11, "Hardware store", 6_420, "Home", "oneoff", "Repairs", "Furniture card"],
  [13, "Noodle bar", 3_860, "Food", "cut", "Dining out", "Travel card"],
  [15, "Neighborhood grocer", 12_310, "Food", "need", "Groceries"],
  [18, "Gas station", 4_750, "Transport", "need", "Fuel"],
  [20, "Bookshop", 2_299, "Fun", "cut", "Treats"],
  [22, "Pharmacy", 1_875, "Health", "need", "Medicine"],
  [23, "Pizza place", 3_200, "Food", "cut", "Dining out"],
  [25, "Neighborhood grocer", 10_460, "Food", "need", "Groceries"],
  [26, "Gift shop", 5_500, "Gifts", "oneoff", "Birthday gift"],
  [27, "Corner cafe", 1_150, "Food", "cut", "Dining out"],
  [28, "Hardware store", -1_200, "Home", "oneoff", "Repairs", "Furniture card"],
];

/** Last month's review for the demo household, so Check-ins opens on a real report. */
export function demoCheckin(month: YearMonth, debts: readonly Debt[], createdAt: number): Checkin {
  const reviewed = ymAdd(month, -1);
  const transactions: CheckinTxn[] = ROWS.map(([day, merchant, amountCents, category, verdict, reason, account]) => ({
    date: isoOnDay(reviewed, day),
    merchant, amountCents, category, verdict, reason,
    account: account ?? "Everyday checking",
    pending: false,
  }));
  const spent = sumCents(transactions);
  const purchases = transactions.filter((t) => t.amountCents > 0).length;
  const diningOut = transactions.filter((t) => t.reason === "Dining out");
  const food = sumCents(transactions.filter((t) => t.category === "Food"));
  const monthName = new Date(`${isoOnDay(month, 1)}T12:00:00`).toLocaleString("en-US", { month: "long" });

  return {
    id: reviewed,
    month: reviewed,
    title: `${monthLabel(reviewed)} check-in`,
    asOf: isoAddDays(isoOnDay(month, 1), -1),
    summary: `The household spent ${formatCentsWhole(spent)} across ${purchases} purchases. Food ran a little over plan, mostly from dining out, and the Moving card needs a bigger payment before its 0% rate ends.`,
    wins: ["Transport came in under budget.", "Every card payment went out on time."],
    kpis: [
      { label: "Spent", valueCents: spent, suffix: "", hint: `${purchases} purchases` },
      { label: "Food", valueCents: food, suffix: "", hint: "plan $500" },
      { label: "Dining out", valueCents: sumCents(diningOut), suffix: "", hint: `${diningOut.length} visits` },
    ],
    actions: [
      { title: "Raise the Moving card payment", body: "At the current payment a balance is still there when the 0% rate ends. The forecast shows the amount that clears it." },
      { title: "Keep dining out under $80", body: "It was the biggest group of purchases you could have skipped." },
    ],
    transactions,
    caps: [{ reason: "Groceries", capCents: 40_000 }],
    budget: [
      { category: "Food", label: "Food", planCents: 50_000, realisticCents: 56_000, note: "Groceries and dining out" },
      { category: "Transport", label: "Transport", planCents: 15_000, realisticCents: 15_000, note: "Transit pass and fuel" },
      { category: "Home", label: "Home", planCents: 5_000, realisticCents: 8_000, note: "Repairs and supplies" },
      { category: "Fun", label: "Fun", planCents: 5_000, realisticCents: 6_000, note: "Streaming, books, small treats" },
    ],
    moneyIn: [
      { label: "Paycheck", cents: 315_000, oneTime: false },
      { label: "Midmonth paycheck", cents: 315_000, oneTime: false },
    ],
    moneyOut: [
      { label: "Rent", cents: 178_000 },
      { label: "Card payments", cents: 98_500 },
      { label: "Car loan", cents: 32_000 },
      { label: "Bills and insurance", cents: 42_600 },
      { label: "Everyday spending", cents: spent },
    ],
    outlook: {
      startCents: 436_250,
      monthName,
      events: [
        { day: 1, label: "Paycheck", cents: 315_000 },
        { day: 3, label: "Groceries", cents: -14_000 },
        { day: 8, label: "Moving card", cents: -28_000 },
        { day: 10, label: "Groceries", cents: -14_000 },
        { day: 12, label: "Car loan", cents: -32_000 },
        { day: 15, label: "Midmonth paycheck", cents: 315_000 },
        { day: 16, label: "Furniture card", cents: -25_000 },
        { day: 17, label: "Groceries", cents: -14_000 },
        { day: 20, label: "Travel card", cents: -22_500 },
        { day: 24, label: "Groceries", cents: -14_000 },
        { day: 25, label: "Laptop card", cents: -23_000 },
      ],
    },
    promos: debts.flatMap((d) =>
      d.kind === "card" && d.promoEndMonth
        ? [{
            when: monthLabel(d.promoEndMonth),
            name: d.name,
            cents: d.balanceCents,
            // The Moving card is the sample's one tight deadline; the forecast agrees.
            status: d.id === "moving" ? ("crit" as const) : ("good" as const),
            note: d.id === "moving"
              ? "Needs about $450 a month to clear in time."
              : `On track at ${formatCentsWhole(d.paymentCents)} a month.`,
          }]
        : [],
    ),
    changes: [
      { group: "Cards", name: "Laptop card payment", beforeCents: 20_000, afterCents: 23_000, note: "Raised so the card clears before its 0% rate ends." },
    ],
    insights: [],
    openQuestions: [
      { title: "Is the hardware store charge a one-off?", detail: "It went in as a repair. If it comes back next month, it belongs in the Home budget." },
    ],
    answered: [
      { title: "Why did food run over?", detail: "Four grocery runs instead of three, plus dining out on most weekends." },
    ],
    notes: {
      spending: "",
      sorted: "Groceries above **$400** count as could cut.",
      budget: "",
      cashflow: "",
      outlook: "",
      changes: "",
      method: "Sample data for the demo household. The totals, splits and pace on this page are computed from the purchases listed above.",
    },
    createdAt,
  };
}
