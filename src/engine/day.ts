import type { IsoDate } from "./schedule";
import type { YearMonth } from "./types";

const isLeapYear = (year: number): boolean =>
  (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

const MONTH_LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

function parseYearMonth(ym: YearMonth): { year: number; month: number } {
  const [year, month] = ym.split("-");
  return { year: Number(year), month: Number(month) };
}

export function daysInMonth(ym: YearMonth): number {
  const { year, month } = parseYearMonth(ym);
  if (month === 2 && isLeapYear(year)) return 29;
  return MONTH_LENGTHS[month - 1] ?? 30;
}

export function isoMonth(date: IsoDate): YearMonth {
  return date.slice(0, 7);
}

/** Clamps `day` to the month's length, so day 31 in a 30-day month is the 30th. */
export function isoOnDay(ym: YearMonth, day: number): IsoDate {
  const clamped = Math.min(Math.max(day, 1), daysInMonth(ym));
  return `${ym}-${String(clamped).padStart(2, "0")}`;
}

/** Days since 1970-01-01 (proleptic Gregorian); integer-only, no Date. */
function daysFromCivil(year: number, month: number, day: number): number {
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

function civilFromDays(days: number): { year: number; month: number; day: number } {
  const z = days + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp < 10 ? mp + 3 : mp - 9;
  const year = yoe + era * 400 + (month <= 2 ? 1 : 0);
  return { year, month, day };
}

export function isoToOrdinal(date: IsoDate): number {
  const [year, month, day] = date.split("-");
  return daysFromCivil(Number(year), Number(month), Number(day));
}

export function isoFromOrdinal(ordinal: number): IsoDate {
  const { year, month, day } = civilFromDays(ordinal);
  const ym = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
  return `${ym}-${String(day).padStart(2, "0")}`;
}

export function isoAddDays(date: IsoDate, days: number): IsoDate {
  return isoFromOrdinal(isoToOrdinal(date) + days);
}

/** Strict YYYY-MM-DD: four-digit year, real month and a day that exists in that month. */
export function isValidIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (match === null) return false;
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) return false;
  return day >= 1 && day <= daysInMonth(`${match[1]}-${match[2]}`);
}
