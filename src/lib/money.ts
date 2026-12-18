import type { Cents } from "@/engine";

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

const usdWhole = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

export function formatCents(cents: Cents): string {
  return usd.format(cents / 100);
}

/** "+$1.00" / "−$1.00" (true minus sign); zero carries no sign. */
export function formatSignedCents(cents: Cents): string {
  if (cents > 0) return `+${formatCents(cents)}`;
  if (cents < 0) return `−${formatCents(-cents)}`;
  return formatCents(0);
}

/** Whole-dollar display for KPI tiles and chart axes. */
export function formatCentsWhole(cents: Cents): string {
  return usdWhole.format(Math.round(cents / 100));
}

/** "1,234.56" or "1234" → cents; null when not a parseable amount. */
export function parseDollarsToCents(input: string): Cents | null {
  const cleaned = input.replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}
