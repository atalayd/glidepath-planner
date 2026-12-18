import * as XLSX from "xlsx";
import { ymAdd, type YearMonth } from "@/engine";
import type { Debt, Expense } from "@/lib/schemas";

export type ParsedWorkbook = {
  cards: Omit<Debt, "id" | "createdAt">[];
  expenses: Omit<Expense, "id" | "createdAt">[];
};

const cents = (v: unknown): number => (typeof v === "number" ? Math.round(v * 100) : 0);

const paidFrom = (v: unknown): "my" | "joint" | "card" | null => {
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  if (s === "my") return "my";
  if (s === "joint") return "joint";
  if (s === "credit card") return "card";
  return null;
};

const CATEGORY: Record<string, string> = {
  "car insurance": "insurance",
  "auto loan": "transport",
  travel: "travel",
  phone: "utilities",
  internet: "utilities",
  gas: "utilities",
  water: "utilities",
  electric: "utilities",
  "student loan": "debt",
  solar: "housing",
  sewer: "utilities",
  subscriptions: "subscriptions",
  mortgage: "housing",
};

/**
 * Parses the budget sheet layout: cards in columns A-H, liabilities in J-M,
 * each table ending at its "Total …" row; everything below the totals is the
 * sheet's known-wrong math and is ignored. Reads input values only — the
 * engine recomputes all derived numbers. "0 APR Months" means months
 * remaining as of `asOfMonth`.
 */
export function parseWorkbook(buffer: ArrayBuffer, asOfMonth: YearMonth): ParsedWorkbook {
  const workbook = XLSX.read(buffer, { type: "array" });
  const sheetName = workbook.SheetNames[0];
  const sheet = sheetName ? workbook.Sheets[sheetName] : undefined;
  if (!sheet) throw new Error("Workbook has no sheets");

  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: true,
    defval: null,
  });

  const cards: ParsedWorkbook["cards"] = [];
  const expenses: ParsedWorkbook["expenses"] = [];
  let cardsDone = false;
  let expensesDone = false;

  for (const row of rows.slice(1)) {
    const [cardName, balance, promoMonths, limit, owner, from, dueDay, payment] = row;
    if (typeof cardName === "string" && cardName.startsWith("Total")) cardsDone = true;
    if (!cardsDone && typeof cardName === "string" && cardName.trim()) {
      const promo = Number(promoMonths);
      cards.push({
        name: cardName.trim(),
        kind: "card",
        owner: typeof owner === "string" && owner.trim() ? owner.trim() : "Me",
        balanceCents: cents(balance),
        limitCents: cents(limit),
        promoEndMonth:
          Number.isFinite(promo) && promo > 0 ? ymAdd(asOfMonth, promo - 1) : null,
        apr: null,
        deferredInterest: false,
        paymentCents: cents(payment),
        paidFrom: paidFrom(from),
        dueDay: typeof dueDay === "number" && dueDay >= 1 && dueDay <= 31 ? dueDay : null,
        active: true,
      });
    }

    const [liabilityName, liabilityFrom, liabilityDue, amount] = row.slice(9);
    if (typeof liabilityName === "string" && liabilityName.startsWith("Total")) {
      expensesDone = true;
    }
    if (!expensesDone && typeof liabilityName === "string" && liabilityName.trim()) {
      const name = liabilityName.trim();
      expenses.push({
        name,
        amountCents: cents(amount),
        category: CATEGORY[name.toLowerCase()] ?? "other",
        paidFrom: paidFrom(liabilityFrom),
        dueDay:
          typeof liabilityDue === "number" && liabilityDue >= 1 && liabilityDue <= 31
            ? liabilityDue
            : null,
      });
    }
  }

  if (cards.length === 0) throw new Error("No cards found — is this the right sheet layout?");
  return { cards, expenses };
}
