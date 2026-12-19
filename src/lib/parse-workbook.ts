import * as XLSX from "xlsx";
import { ymAdd, type YearMonth } from "@/engine";
import type { Debt, Expense } from "@/lib/schemas";

export type ParsedWorkbook = {
  cards: Omit<Debt, "id" | "createdAt">[];
  expenses: Omit<Expense, "id" | "createdAt">[];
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

const blank = (v: unknown) => v == null || (typeof v === "string" && !v.trim());

function label(v: unknown, address: string): string {
  if (typeof v !== "string" || !v.trim()) throw new Error(`Enter a name in ${address}.`);
  return v.trim();
}

function cents(v: unknown, address: string): number {
  if (typeof v !== "number" || v < 0 || !Number.isSafeInteger(Math.round(v * 100))) {
    throw new Error(`Enter a nonnegative dollar amount as a number in ${address}.`);
  }
  return Math.round(v * 100);
}

function day(v: unknown, address: string): number | null {
  if (blank(v)) return null;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > 31) {
    throw new Error(`Enter a day from 1 to 31 in ${address}, or leave it blank.`);
  }
  return v;
}

function source(v: unknown, address: string): string | null {
  if (blank(v)) return null;
  const value = label(v, address);
  return /^(credit )?card$/i.test(value) ? "card" : value;
}

function readFirstSheet(buffer: ArrayBuffer): XLSX.WorkSheet {
  // SheetJS can also interpret plain text as a spreadsheet. Require an Excel container.
  const [a, b] = new Uint8Array(buffer);
  if ((a === 0x50 && b === 0x4b) || (a === 0xd0 && b === 0xcf)) {
    try {
      const book = XLSX.read(buffer, { type: "array", sheets: 0, cellDates: true });
      const first = book.SheetNames[0];
      if (first && book.Sheets[first]) return book.Sheets[first];
    } catch {
      // Show the same actionable message for corrupt and encrypted files.
    }
  }
  throw new Error("Choose a readable, unencrypted .xlsx or .xls workbook.");
}

/** Read fixed columns on the first sheet. Each table ends at its own Total row. */
export function parseWorkbook(buffer: ArrayBuffer, asOfMonth: YearMonth): ParsedWorkbook {
  const sheet = readFirstSheet(buffer);
  if (typeof sheet.A1?.v !== "string" || typeof sheet.B1?.v !== "string" ||
      typeof sheet.H1?.v !== "string") {
    throw new Error("Put headings for card name, balance and payment in A1, B1 and H1.");
  }
  const cards: ParsedWorkbook["cards"] = [];
  const expenses: ParsedWorkbook["expenses"] = [];
  let cardsDone = false;
  let expensesDone = false;

  // Visit populated rows only. Excel can report a huge range for formatted empty cells.
  const rows = new Set<number>();
  for (const key of Object.keys(sheet)) {
    if (/^[A-HJ-M]\d+$/.test(key)) rows.add(Number(key.slice(1)));
  }
  const isTotal = (v: unknown) => typeof v === "string" && /^totals?\b/i.test(v.trim());
  for (const n of [...rows].sort((a, b) => a - b)) {
    if (n === 1) continue;
    const value = (col: string) => {
      const address = col + n;
      const cell = sheet[address];
      if (cell?.t === "e" || (cell?.f && cell.v == null)) {
        throw new Error(`Check the formula in ${address} or paste its value.`);
      }
      return cell?.v;
    };
    if (!cardsDone && isTotal(value("A"))) cardsDone = true;
    if (!expensesDone && isTotal(value("J"))) expensesDone = true;
    if (cardsDone && expensesDone) break;

    if (!cardsDone && [..."ABCDEFGH"].some((col) => !blank(value(col)))) {
      const months = value("C");
      const promo = blank(months) ? 0 : Number(months);
      const end = promo > 0 ? ymAdd(asOfMonth, promo - 1) : null;
      if ((!blank(months) && !/^\d+$/.test(String(months))) || (end && end.length !== 7)) {
        throw new Error(`Enter the whole number of months left at 0% in C${n}.`);
      }
      cards.push({
        name: label(value("A"), "A" + n),
        kind: "card",
        owner: blank(value("E")) ? "Me" : label(value("E"), "E" + n),
        balanceCents: cents(value("B"), "B" + n),
        limitCents: blank(value("D")) ? 0 : cents(value("D"), "D" + n),
        promoEndMonth: end,
        apr: null,
        deferredInterest: false,
        paymentCents: cents(value("H"), "H" + n),
        paidFrom: source(value("F"), "F" + n),
        dueDay: day(value("G"), "G" + n),
        active: true,
      });
    }

    if (!expensesDone && [..."JKLM"].some((col) => !blank(value(col)))) {
      const name = label(value("J"), "J" + n);
      const key = name.toLowerCase();
      expenses.push({
        name,
        amountCents: cents(value("M"), "M" + n),
        category: Object.hasOwn(CATEGORY, key) ? CATEGORY[key]! : "other",
        paidFrom: source(value("K"), "K" + n),
        dueDay: day(value("L"), "L" + n),
      });
    }
  }

  if (!cards.length) throw new Error("Add at least one card below the headings on the first sheet.");
  return { cards, expenses };
}
