import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { parseWorkbook } from "./parse-workbook";

const headers = [
  "Card", "Balance", "Promo", "Limit", "Owner", "Source", "Day", "Payment",
  null, "Expense", "Source", "Day", "Amount",
];
const row = [
  "Travel card", 151.21, 3, 500, "Alex", "Checking", 1, 20,
  null, "Phone", "Credit card", 10, 42.49,
];

function book(rows: unknown[][], bookType: "xlsx" | "xls" = "xlsx"): ArrayBuffer {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "Budget");
  return XLSX.write(workbook, { type: "array", bookType });
}

describe("Excel budget import", () => {
  it("handles year rollover and independent totals without importing calculated rows", () => {
    const result = parseWorkbook(book([
      headers, row,
      ["TOTAL CARDS", null, null, null, null, null, null, null, null, "Rent", "Checking", 15, 650],
      ["Calculated", 500, null, null, null, null, null, 100, null, "Total expenses"],
      row,
    ]), "2026-12");
    expect(result.cards).toHaveLength(1);
    expect(result.cards[0]).toMatchObject({
      balanceCents: 15121, paymentCents: 2000, promoEndMonth: "2027-02", paidFrom: "Checking",
    });
    expect(result.expenses).toMatchObject([
      { amountCents: 4249, category: "utilities", paidFrom: "card" },
      { name: "Rent", paidFrom: "Checking", dueDay: 15 },
    ]);
  });

  it("allows a single card with no optional fields in an older workbook", () => {
    const result = parseWorkbook(book([headers, ["Backup", 0, null, null, null, null, null, 0]], "xls"), "2026-12");
    expect(result.cards[0]).toMatchObject({ balanceCents: 0, promoEndMonth: null, dueDay: null });
    expect(result.expenses).toHaveLength(0);
  });

  it("imports the sample workbook that ships for the Import page", () => {
    const file = readFileSync(new URL("../../public/sample-budget.xlsx", import.meta.url));
    const buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
    const result = parseWorkbook(buffer, "2026-12");
    expect(result.cards.map((c) => c.name)).toEqual(["Sofa store card", "Phone upgrade card", "Holiday card"]);
    expect(result.cards[0]).toMatchObject({ balanceCents: 1850_00, paymentCents: 210_00, promoEndMonth: "2027-08" });
    expect(result.expenses).toHaveLength(5);
    expect(result.expenses.filter((e) => e.paidFrom === "card").map((e) => e.name)).toEqual(["Internet", "Subscriptions"]);
  });

  it("rejects empty, corrupt, headerless and heading-only files", () => {
    const text = new TextEncoder().encode("Name,Balance\nCorrupt,123");
    for (const data of [new ArrayBuffer(0), text.buffer, book([row, row]), book([headers])]) {
      expect(() => parseWorkbook(data, "2026-12")).toThrow();
    }
  });

  it.each([
    [0, null, "A3"], [1, "unknown", "B3"], [2, 1.5, "C3"], [3, -1, "D3"],
    [6, 32, "G3"], [7, null, "H3"], [11, 2.5, "L3"], [12, -5, "M3"],
  ] as const)("rejects an invalid cell at column index %i instead of importing partial data", (index, value, cell) => {
    const bad = [...row];
    bad[index] = value;
    expect(() => parseWorkbook(book([headers, row, bad]), "2026-12")).toThrow(cell);
  });
});
