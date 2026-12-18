import type { Household } from "@/lib/schemas";

/**
 * Every series/identity color in the app resolves through here so the
 * household's custom assignments (Settings) win everywhere at once.
 * Only the five CVD-validated chart slots are allowed — never raw hex.
 */
export function slotVar(slot: number): string {
  return `var(--chart-${Math.min(Math.max(slot, 1), 5)})`;
}

export const MUTED_SERIES = "var(--muted-foreground)";

/**
 * Owner → color. Explicit household override wins; otherwise the caller's
 * stable auto index (alphabetical position) maps to slots 1..5, and anything
 * past five folds to muted (fold, never cycle).
 */
export function ownerColor(
  household: Pick<Household, "ownerColors">,
  owner: string,
  autoIndex: number,
): string {
  const slot = household.ownerColors?.[owner];
  if (slot) return slotVar(slot);
  return autoIndex < 5 ? slotVar(autoIndex + 1) : MUTED_SERIES;
}

/** Expense category → color, same rules as ownerColor. */
export function categoryColor(
  household: Pick<Household, "categoryColors">,
  category: string,
  autoIndex: number,
): string {
  const slot = household.categoryColors?.[category];
  if (slot) return slotVar(slot);
  return autoIndex < 5 ? slotVar(autoIndex + 1) : MUTED_SERIES;
}
