import type { YearMonth } from "@/engine";
import { ymIndex } from "@/engine";

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

/** "2029-05" → "May 2029" */
export function monthLabel(ym: YearMonth): string {
  const [year, month] = ym.split("-");
  return `${MONTHS[Number(month) - 1] ?? "?"} ${year}`;
}

/** "2029-05" → "May '29" for tight chart axes. */
export function monthLabelShort(ym: YearMonth): string {
  const [year, month] = ym.split("-");
  return `${MONTHS[Number(month) - 1] ?? "?"} '${(year ?? "").slice(2)}`;
}

/** Whole months from `from` to `to`; 0 when same month. */
export function monthsBetween(from: YearMonth, to: YearMonth): number {
  return ymIndex(to) - ymIndex(from);
}

/** "2026-10-14" → "Oct 14" */
export function dayLabel(isoDate: string): string {
  return `${MONTHS[Number(isoDate.slice(5, 7)) - 1] ?? "?"} ${Number(isoDate.slice(8, 10))}`;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

function utcDay(isoDate: string): number {
  return Date.UTC(
    Number(isoDate.slice(0, 4)),
    Number(isoDate.slice(5, 7)) - 1,
    Number(isoDate.slice(8, 10)),
  );
}

/** "2026-12-07" → "Mon" */
export function weekdayLabel(isoDate: string): string {
  return WEEKDAYS[new Date(utcDay(isoDate)).getUTCDay()] ?? "?";
}

/** "2026-12-07" → "Mon, Dec 7" */
export function dayLabelLong(isoDate: string): string {
  return `${weekdayLabel(isoDate)}, ${dayLabel(isoDate)}`;
}

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((utcDay(to) - utcDay(from)) / 86_400_000);
}

/** "Bank Checking 1111" → "••1111"; names without a 4-digit suffix stay as they are. */
export function shortAccountName(name: string): string {
  const digits = name.match(/\b\d{4}\b/g);
  const last = digits?.[digits.length - 1];
  return last ? `••${last}` : name;
}
