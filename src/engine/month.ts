import type { YearMonth } from "./types";

/** Zero-based month count since year 0; total ordering for YearMonth. */
export function ymIndex(ym: YearMonth): number {
  const [year, month] = ym.split("-");
  return Number(year) * 12 + (Number(month) - 1);
}

export function ymFromIndex(index: number): YearMonth {
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function ymAdd(ym: YearMonth, months: number): YearMonth {
  return ymFromIndex(ymIndex(ym) + months);
}
