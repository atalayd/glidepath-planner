/** Integer cents. The engine never sees floats or Date objects. */
export type Cents = number;

/** Absolute calendar month, e.g. "2026-07". */
export type YearMonth = string;

export type Strategy = "deadline-first" | "manual";

/**
 * One purchase (or balance chunk) with its own 0% window on a store card.
 * A card without explicit lots behaves as a single lot spanning the whole
 * balance with the card-level promo window.
 */
export type LotInput = {
  id: string;
  label: string;
  principalCents: Cents;
  /** Inclusive, like the card-level field. */
  promoEndMonth: YearMonth | null;
};

export type CardInput = {
  id: string;
  name: string;
  /** Display label (person name), decoupled from auth users. */
  owner: string;
  limitCents: Cents;
  balanceCents: Cents;
  /** Last month of the 0% promo, inclusive: paying off in this month is on time. null = no promo. */
  promoEndMonth: YearMonth | null;
  /** Fixed monthly payment the user committed to this card. */
  plannedPaymentCents: Cents;
  /** Month the card enters the plan; absent = active from plan start. */
  startMonth?: YearMonth | undefined;
  /**
   * Per-purchase promo windows. Any balance above Σ principals becomes a
   * remainder lot under the card-level promo window.
   */
  lots?: LotInput[] | undefined;
};

/** A future event the simulator applies at its start month. */
export type EventInput =
  | {
      kind: "purchase";
      id: string;
      label: string;
      startMonth: YearMonth;
      amountCents: Cents;
      /** Card the purchase lands on, as a new lot. */
      targetCardId: string;
      /** 0% window length in months; null = no promo. */
      promoMonths: number | null;
    }
  | {
      kind: "new-card";
      id: string;
      label: string;
      startMonth: YearMonth;
      amountCents: Cents;
      promoMonths: number | null;
      plannedPaymentCents: Cents;
    }
  | {
      kind: "new-loan";
      id: string;
      label: string;
      startMonth: YearMonth;
      amountCents: Cents;
      termMonths: number;
      /** Basis points, e.g. 799 = 7.99% APR. */
      aprBps: number;
    }
  | {
      kind: "extra-payment";
      id: string;
      label: string;
      startMonth: YearMonth;
      /** One-time lump added to that month's freed pool. */
      amountCents: Cents;
    }
  | {
      kind: "expense-change";
      id: string;
      label: string;
      startMonth: YearMonth;
      /** Monthly delta from startMonth on; may be negative. */
      amountCents: number;
    }
  | {
      kind: "income-change";
      id: string;
      label: string;
      startMonth: YearMonth;
      amountCents: number;
    };

export type PlanInput = {
  startMonth: YearMonth;
  /** Total monthly income. */
  incomeCents: Cents;
  /** Total monthly cash expenses, excluding card payments. */
  expenseCents: Cents;
  cards: CardInput[];
  strategy: Strategy;
  /** Card ids in payoff-priority order; used when strategy is "manual". */
  manualPriority?: string[];
  /** Extra cash committed to debt every month on top of planned payments. */
  extraMonthlyCents?: Cents;
  /** Future events applied at their start month. */
  events?: EventInput[];
};

export type CardMonthState = {
  cardId: string;
  /** Total paid to this card this month (planned + cascaded freed cash). */
  paymentCents: Cents;
  /** Balance at end of month. */
  balanceCents: Cents;
};

export type MonthSnapshot = {
  month: YearMonth;
  /** Plan cards first, then event-created cards, in creation order. */
  cards: CardMonthState[];
  totalBalanceCents: Cents;
  /** Total actually paid to all cards this month. */
  paymentsCents: Cents;
  /** Σ planned payments of active cards that entered this month already paid off. */
  recurringFreedCents: Cents;
  /** This month's income and cash expenses after event deltas. */
  incomeCents: Cents;
  expenseCents: Cents;
  /** incomeCents − expenseCents − paymentsCents. */
  netCashFlowCents: Cents;
};

export type LotSummary = {
  lotId: string;
  label: string;
  /** Last month this lot's balance reached zero. null = not within the horizon. */
  payoffMonth: YearMonth | null;
  paidBeforePromoEnd: boolean | null;
  residualAtPromoEndCents: Cents | null;
};

export type CardSummary = {
  cardId: string;
  /** Last month the card's balance reached zero (events can reopen a card). null = not within the horizon. */
  payoffMonth: YearMonth | null;
  /** null when the card has no promo. */
  paidBeforePromoEnd: boolean | null;
  /** Balance at end of promoEndMonth (0 when cleared on time). null when the card has no promo. */
  residualAtPromoEndCents: Cents | null;
  /** Per-lot outcomes; present only when the card has explicit lots. */
  lots?: LotSummary[];
};

export type Alert =
  | {
      type: "promo-miss";
      cardId: string;
      /** Present when the miss is a specific purchase lot. */
      lotId?: string;
      lotLabel?: string;
      residualCents: Cents;
      /** Minimum planned payment that would clear the card/lot by its promo end; null when the promo already expired. */
      requiredPaymentCents: Cents | null;
    }
  | {
      type: "unpayable";
      cardId: string;
      requiredPaymentCents: Cents | null;
    }
  | {
      type: "negative-cash-flow";
      /** Worst monthly shortfall within the horizon and the first month it occurs. */
      monthlyShortfallCents: Cents;
      month: YearMonth;
    };

export type ForecastResult = {
  debtFreeMonth: YearMonth | null;
  months: MonthSnapshot[];
  cards: CardSummary[];
  alerts: Alert[];
};
