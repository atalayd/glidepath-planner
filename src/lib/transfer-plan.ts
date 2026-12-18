import type { Cents, IsoDate, TransferAdvice } from "@/engine";

export type PlannedTransfer = {
  date: IsoDate;
  fromAccountId: string;
  toAccountId: string;
  cents: Cents;
  coversThrough: IsoDate;
  shortCents: Cents;
  firstShortDate: IsoDate;
  firstShortLabel: string;
  /** A bill that drafts on the transfer day itself: the money has to move as soon as the deposit shows. */
  sameDayLabel: string | null;
  /** The receiving account is already below zero on the transfer day. */
  overdrawn: boolean;
};

/**
 * Turns the engine's transfer advice into the instructions to show. A transfer that cannot
 * fully cover a bill is merged with the later transfer on that bill's day, since both are
 * one move made the moment the paycheck lands.
 */
export function planTransfers(transfers: TransferAdvice[]): PlannedTransfer[] {
  const consumed = new Set<number>();
  const planned: PlannedTransfer[] = [];

  transfers.forEach((t, i) => {
    if (consumed.has(i)) return;

    const partnerIndex =
      t.shortCents > 0
        ? transfers.findIndex(
            (b, j) =>
              j > i &&
              !consumed.has(j) &&
              b.fromAccountId === t.fromAccountId &&
              b.toAccountId === t.toAccountId &&
              b.date === t.firstShortDate,
          )
        : -1;
    const partner = partnerIndex === -1 ? undefined : transfers[partnerIndex];

    if (partner) {
      consumed.add(partnerIndex);
      const source = partner.shortCents > 0 ? partner : t;
      planned.push({
        date: partner.date,
        fromAccountId: t.fromAccountId,
        toAccountId: t.toAccountId,
        cents: t.cents + partner.cents,
        coversThrough: partner.coversThrough,
        shortCents: partner.shortCents,
        firstShortDate: source.firstShortDate,
        firstShortLabel: source.firstShortLabel,
        sameDayLabel: partner.overdrawn ? null : t.firstShortLabel,
        overdrawn: partner.overdrawn,
      });
      return;
    }

    planned.push({
      date: t.date,
      fromAccountId: t.fromAccountId,
      toAccountId: t.toAccountId,
      cents: t.cents,
      coversThrough: t.coversThrough,
      shortCents: t.shortCents,
      firstShortDate: t.firstShortDate,
      firstShortLabel: t.firstShortLabel,
      sameDayLabel: t.tight && !t.overdrawn ? t.firstShortLabel : null,
      overdrawn: t.overdrawn,
    });
  });

  return planned
    .filter((p) => p.cents > 0 || p.shortCents > 0)
    .map((p, index) => ({ p, index }))
    .sort((a, b) => a.p.date.localeCompare(b.p.date) || a.index - b.index)
    .map(({ p }) => p);
}
