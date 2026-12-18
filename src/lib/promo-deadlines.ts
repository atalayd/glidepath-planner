import type { Cents, ForecastResult, LotInput, PlanInput, YearMonth } from "@/engine";
import { ymIndex } from "@/engine";

export type PromoDeadline = {
  key: string;
  cardId: string;
  cardName: string;
  owner: string;
  /** Lot label; null for a card-level promo. */
  label: string | null;
  promoEndMonth: YearMonth;
  /** Whole months from plan.startMonth; 0 = ends this month; negative = already ended. */
  monthsLeft: number;
  balanceCents: Cents;
  status: "on-track" | "short" | "ended";
  /** Balance left when the 0% window closes (0 when on track). */
  residualCents: Cents;
};

type Outcome = { paidBeforePromoEnd: boolean | null; residualAtPromoEndCents: Cents | null };

/**
 * Lot balances after the engine's overage trim (initCards in src/engine/simulate.ts): when lots
 * add up to more than the card balance, the excess comes off earliest promo deadline first,
 * promo-less lots last, ties in input order. Same order as the input lots.
 */
function trimmedLotBalances(lots: LotInput[], balanceCents: Cents): Cents[] {
  const balances = lots.map((lot) => lot.principalCents);
  let overage = balances.reduce((sum, b) => sum + b, 0) - balanceCents;
  if (overage <= 0) return balances;
  const order = lots
    .map((lot, i) => ({ end: lot.promoEndMonth === null ? null : ymIndex(lot.promoEndMonth), i }))
    .sort((a, b) => {
      if (a.end !== null && b.end === null) return -1;
      if (a.end === null && b.end !== null) return 1;
      if (a.end !== null && b.end !== null && a.end !== b.end) return a.end - b.end;
      return a.i - b.i;
    });
  for (const { i } of order) {
    if (overage === 0) break;
    const cut = Math.min(balances[i] ?? 0, overage);
    balances[i] = (balances[i] ?? 0) - cut;
    overage -= cut;
  }
  return balances;
}

export function buildPromoDeadlines(plan: PlanInput, result: ForecastResult): PromoDeadline[] {
  const summaries = new Map(result.cards.map((summary) => [summary.cardId, summary]));
  const startIndex = ymIndex(plan.startMonth);
  const deadlines: PromoDeadline[] = [];

  for (const card of plan.cards) {
    const summary = summaries.get(card.id);
    const make = (
      key: string,
      label: string | null,
      promoEndMonth: YearMonth,
      balanceCents: Cents,
      outcome: Outcome | undefined,
    ): PromoDeadline => {
      const monthsLeft = ymIndex(promoEndMonth) - startIndex;
      return {
        key,
        cardId: card.id,
        cardName: card.name,
        owner: card.owner,
        label,
        promoEndMonth,
        monthsLeft,
        balanceCents,
        status: monthsLeft < 0 ? "ended" : outcome?.paidBeforePromoEnd === true ? "on-track" : "short",
        residualCents: outcome?.residualAtPromoEndCents ?? 0,
      };
    };

    if (card.lots !== undefined && card.lots.length > 0) {
      const lotOutcomes = new Map((summary?.lots ?? []).map((lot) => [lot.lotId, lot]));
      const balances = trimmedLotBalances(card.lots, card.balanceCents);
      for (const [i, lot] of card.lots.entries()) {
        const balance = balances[i] ?? 0;
        if (lot.promoEndMonth === null || balance <= 0) continue;
        deadlines.push(
          make(`${card.id}:${lot.id}`, lot.label, lot.promoEndMonth, balance, lotOutcomes.get(lot.id)),
        );
      }
      // The engine tracks balance beyond the lots as a "__rest" lot under the card-level promo.
      const remainder = card.balanceCents - balances.reduce((sum, b) => sum + b, 0);
      if (card.promoEndMonth !== null && remainder > 0) {
        deadlines.push(make(`${card.id}:__rest`, null, card.promoEndMonth, remainder, summary));
      }
    } else if (card.promoEndMonth !== null && card.balanceCents > 0) {
      deadlines.push(make(card.id, null, card.promoEndMonth, card.balanceCents, summary));
    }
  }

  return deadlines.sort(
    (a, b) =>
      a.promoEndMonth.localeCompare(b.promoEndMonth) || a.cardName.localeCompare(b.cardName),
  );
}
