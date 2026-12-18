import { ymFromIndex, ymIndex } from "./month";
import type {
  Alert,
  CardSummary,
  Cents,
  EventInput,
  ForecastResult,
  LotSummary,
  MonthSnapshot,
  PlanInput,
  YearMonth,
} from "./types";

export const HORIZON_MONTHS = 120;
/** Promo deadlines and events can push the simulation past the base horizon, capped here. */
const MAX_HORIZON_MONTHS = 600;

/** Standard amortized monthly payment, ceiled to the cent. aprBps: 799 = 7.99%. */
export function loanPaymentCents(
  principalCents: Cents,
  aprBps: number,
  termMonths: number,
): Cents {
  if (aprBps === 0) return Math.ceil(principalCents / termMonths);
  const r = aprBps / 10000 / 12;
  return Math.ceil((principalCents * r) / (1 - (1 + r) ** -termMonths));
}

type SimLot = {
  id: string;
  label: string;
  /** Explicit lots surface per-lot summaries and alerts; the implicit remainder stays card-level. */
  explicit: boolean;
  balance: Cents;
  promoEndIndex: number | null;
  payoffIndex: number | null;
  residualAtPromoEnd: Cents | null;
};

type SimCard = {
  id: string;
  plannedPayment: Cents;
  startIndex: number;
  lots: SimLot[];
  payoffIndex: number | null;
  cardPromoEndIndex: number | null;
};

const cardBalance = (c: SimCard): Cents => c.lots.reduce((s, l) => s + l.balance, 0);

/** Earliest active-lot deadline; the card's urgency for cross-card allocation. */
const cardDeadline = (c: SimCard): number | null =>
  c.lots.reduce<number | null>(
    (min, l) =>
      l.balance > 0 && l.promoEndIndex !== null && (min === null || l.promoEndIndex < min)
        ? l.promoEndIndex
        : min,
    null,
  );

function allocationOrder(active: SimCard[], plan: PlanInput): SimCard[] {
  const byDeadline = [...active].sort((a, b) => {
    const da = cardDeadline(a);
    const db = cardDeadline(b);
    if (da !== null && db === null) return -1;
    if (da === null && db !== null) return 1;
    if (da !== null && db !== null && da !== db) return da - db;
    const balA = cardBalance(a);
    const balB = cardBalance(b);
    // Same deadline: smaller balance first (clears sooner, frees its payment).
    // No deadline at all: biggest balance first.
    if (balA !== balB) return da !== null ? balA - balB : balB - balA;
    // Codepoint comparison: localeCompare would depend on the host locale.
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  if (plan.strategy !== "manual") return byDeadline;

  const rank = new Map((plan.manualPriority ?? []).map((id, i) => [id, i]));
  return [...byDeadline].sort((a, b) => {
    const ra = rank.get(a.id) ?? Number.MAX_SAFE_INTEGER;
    const rb = rank.get(b.id) ?? Number.MAX_SAFE_INTEGER;
    return ra - rb;
  });
}

/** Pay `amount` into the card, filling lots by earliest promo deadline. */
function payCard(card: SimCard, amount: Cents): Cents {
  let remaining = amount;
  const order = [...card.lots]
    .map((lot, i) => ({ lot, i }))
    .filter(({ lot }) => lot.balance > 0)
    .sort((a, b) => {
      const pa = a.lot.promoEndIndex;
      const pb = b.lot.promoEndIndex;
      if (pa !== null && pb === null) return -1;
      if (pa === null && pb !== null) return 1;
      if (pa !== null && pb !== null && pa !== pb) return pa - pb;
      return a.i - b.i;
    });
  for (const { lot } of order) {
    if (remaining === 0) break;
    const pay = Math.min(remaining, lot.balance);
    lot.balance -= pay;
    remaining -= pay;
  }
  return amount - remaining;
}

function initCards(plan: PlanInput, startIndex: number): SimCard[] {
  return plan.cards.map((c) => {
    const cardStart = c.startMonth ? Math.max(startIndex, ymIndex(c.startMonth)) : startIndex;
    const cardPromoEndIndex = c.promoEndMonth === null ? null : ymIndex(c.promoEndMonth);
    const lots: SimLot[] = [];
    let lotted = 0;
    for (const lot of c.lots ?? []) {
      const promoEndIndex = lot.promoEndMonth === null ? null : ymIndex(lot.promoEndMonth);
      lots.push({
        id: lot.id,
        label: lot.label,
        explicit: true,
        balance: lot.principalCents,
        promoEndIndex,
        payoffIndex: null,
        residualAtPromoEnd: null,
      });
      lotted += lot.principalCents;
    }

    // The card balance is authoritative: stale lots exceeding it (a balance
    // update, a Plaid sync) are trimmed in payment order — earliest deadline
    // first, since that's where past payments went.
    let overage = lotted - c.balanceCents;
    if (overage > 0) {
      const trimOrder = [...lots]
        .map((lot, i) => ({ lot, i }))
        .sort((a, b) => {
          const pa = a.lot.promoEndIndex;
          const pb = b.lot.promoEndIndex;
          if (pa !== null && pb === null) return -1;
          if (pa === null && pb !== null) return 1;
          if (pa !== null && pb !== null && pa !== pb) return pa - pb;
          return a.i - b.i;
        });
      for (const { lot } of trimOrder) {
        if (overage === 0) break;
        const cut = Math.min(lot.balance, overage);
        lot.balance -= cut;
        overage -= cut;
      }
    }

    const remainder = c.balanceCents - lots.reduce((s, l) => s + l.balance, 0);
    if (remainder > 0 || lots.length === 0) {
      lots.push({
        id: "__rest",
        label: c.name,
        explicit: false,
        balance: Math.max(remainder, 0),
        promoEndIndex: cardPromoEndIndex,
        payoffIndex: null,
        residualAtPromoEnd: null,
      });
    }

    for (const lot of lots) {
      if (lot.promoEndIndex !== null && lot.promoEndIndex < cardStart) {
        lot.residualAtPromoEnd = lot.balance;
      }
    }

    return {
      id: c.id,
      plannedPayment: c.plannedPaymentCents,
      startIndex: cardStart,
      lots,
      payoffIndex: null,
      cardPromoEndIndex,
    };
  });
}

type SimRun = {
  cards: SimCard[];
  months: MonthSnapshot[];
  debtFreeIndex: number | null;
  /** Monthly schedules over the full horizon (events applied). */
  income: Cents[];
  expense: Cents[];
  horizon: number;
};

function runSim(plan: PlanInput): SimRun {
  const startIndex = ymIndex(plan.startMonth);
  const extra = plan.extraMonthlyCents ?? 0;
  const events = plan.events ?? [];
  const cards = initCards(plan, startIndex);

  // Horizon must reach every promo deadline and event window.
  let maxOffset = 0;
  const consider = (index: number | null) => {
    if (index !== null) maxOffset = Math.max(maxOffset, index - startIndex);
  };
  for (const c of cards) {
    consider(c.cardPromoEndIndex);
    consider(c.startIndex);
    for (const lot of c.lots) consider(lot.promoEndIndex);
  }
  for (const e of events) {
    const eventStart = ymIndex(e.startMonth);
    consider(eventStart);
    if ((e.kind === "purchase" || e.kind === "new-card") && e.promoMonths !== null) {
      consider(eventStart + e.promoMonths - 1);
    }
  }
  const horizon = Math.min(Math.max(HORIZON_MONTHS, maxOffset + 1), MAX_HORIZON_MONTHS);

  // Income/expense schedules and lump payments are known up front.
  const income = new Array<Cents>(horizon).fill(plan.incomeCents);
  const expense = new Array<Cents>(horizon).fill(plan.expenseCents);
  const lump = new Map<number, Cents>();
  const debtEventOffsets: number[] = [];
  // A purchase can target a plan card or a card another event creates; anything
  // else (deleted/deactivated card) is ignored entirely so it can't block
  // termination with phantom months.
  const validTargets = new Set([
    ...plan.cards.map((c) => c.id),
    ...events.flatMap((e) => (e.kind === "new-card" ? [e.id] : [])),
  ]);
  const ignoredEvents = new Set(
    events.flatMap((e) =>
      e.kind === "purchase" && !validTargets.has(e.targetCardId) ? [e.id] : [],
    ),
  );
  for (const e of events) {
    if (ignoredEvents.has(e.id)) continue;
    const offset = ymIndex(e.startMonth) - startIndex;
    if (e.kind === "income-change") {
      for (let m = Math.max(offset, 0); m < horizon; m++) {
        income[m] = (income[m] ?? 0) + e.amountCents;
      }
    } else if (e.kind === "expense-change") {
      for (let m = Math.max(offset, 0); m < horizon; m++) {
        expense[m] = (expense[m] ?? 0) + e.amountCents;
      }
    } else if (e.kind === "new-loan") {
      const payment = loanPaymentCents(e.amountCents, e.aprBps, e.termMonths);
      for (let m = Math.max(offset, 0); m < Math.min(offset + e.termMonths, horizon); m++) {
        expense[m] = (expense[m] ?? 0) + payment;
      }
    } else if (e.kind === "extra-payment") {
      if (offset >= 0) lump.set(offset, (lump.get(offset) ?? 0) + e.amountCents);
    } else {
      debtEventOffsets.push(offset);
    }
  }

  const months: MonthSnapshot[] = [];
  let debtFreeIndex: number | null = null;

  for (let offset = 0; offset < horizon; offset++) {
    const monthIndex = startIndex + offset;

    // new-card first so a same-month purchase can land on it.
    for (const e of events) {
      if (e.kind !== "new-card" || ymIndex(e.startMonth) !== monthIndex) continue;
      cards.push({
        id: e.id,
        plannedPayment: e.plannedPaymentCents,
        startIndex: monthIndex,
        lots: [
          {
            id: "__rest",
            label: e.label,
            explicit: false,
            balance: e.amountCents,
            promoEndIndex: e.promoMonths === null ? null : monthIndex + e.promoMonths - 1,
            payoffIndex: null,
            residualAtPromoEnd: null,
          },
        ],
        payoffIndex: null,
        cardPromoEndIndex: e.promoMonths === null ? null : monthIndex + e.promoMonths - 1,
      });
    }
    for (const e of events) {
      if (e.kind !== "purchase" || ignoredEvents.has(e.id)) continue;
      if (ymIndex(e.startMonth) !== monthIndex) continue;
      const target = cards.find((c) => c.id === e.targetCardId);
      if (!target) continue;
      target.lots.push({
        id: e.id,
        label: e.label,
        explicit: true,
        balance: e.amountCents,
        promoEndIndex: e.promoMonths === null ? null : monthIndex + e.promoMonths - 1,
        payoffIndex: null,
        residualAtPromoEnd: null,
      });
      // The card owes again: its payoff date is unknown until it re-clears.
      if (e.amountCents > 0) target.payoffIndex = null;
    }

    const started = cards.filter((c) => c.startIndex <= monthIndex);
    const payments = new Map<string, Cents>();
    let pool = extra + (lump.get(offset) ?? 0);
    let recurringFreed = 0;

    for (const c of started) {
      if (cardBalance(c) === 0) {
        recurringFreed += c.plannedPayment;
        pool += c.plannedPayment;
      }
    }

    for (const c of started) {
      const balance = cardBalance(c);
      if (balance === 0) continue;
      const pay = payCard(c, Math.min(c.plannedPayment, balance));
      if (pay > 0) payments.set(c.id, pay);
      pool += c.plannedPayment - pay;
    }

    while (pool > 0) {
      const target = allocationOrder(started.filter((c) => cardBalance(c) > 0), plan)[0];
      if (!target) break;
      const pay = payCard(target, Math.min(pool, cardBalance(target)));
      pool -= pay;
      payments.set(target.id, (payments.get(target.id) ?? 0) + pay);
    }

    for (const c of cards) {
      for (const lot of c.lots) {
        if (lot.balance === 0 && lot.payoffIndex === null) lot.payoffIndex = monthIndex;
        if (lot.promoEndIndex === monthIndex) lot.residualAtPromoEnd = lot.balance;
      }
      // Reopening a card nulls its payoffIndex, so "null and zero" is exactly
      // "reached zero and not yet dated" — including same-month re-clears.
      if (cardBalance(c) === 0 && c.payoffIndex === null && c.startIndex <= monthIndex) {
        c.payoffIndex = monthIndex;
      }
    }

    const visible = cards.filter(
      (c) => c.startIndex <= monthIndex || plan.cards.some((p) => p.id === c.id),
    );
    const totalBalance = visible.reduce((s, c) => s + cardBalance(c), 0);
    const totalPayments = [...payments.values()].reduce((s, p) => s + p, 0);
    const monthIncome = income[offset] ?? plan.incomeCents;
    const monthExpense = expense[offset] ?? plan.expenseCents;
    months.push({
      month: ymFromIndex(monthIndex),
      cards: visible.map((c) => ({
        cardId: c.id,
        paymentCents: payments.get(c.id) ?? 0,
        balanceCents: cardBalance(c),
      })),
      totalBalanceCents: totalBalance,
      paymentsCents: totalPayments,
      recurringFreedCents: recurringFreed,
      incomeCents: monthIncome,
      expenseCents: monthExpense,
      netCashFlowCents: monthIncome - monthExpense - totalPayments,
    });

    const pendingDebt =
      debtEventOffsets.some((o) => o > offset) ||
      cards.some((c) => c.startIndex > monthIndex && cardBalance(c) > 0);
    if (totalBalance === 0 && !pendingDebt) {
      debtFreeIndex = monthIndex;
      break;
    }
  }

  for (const c of cards) {
    for (const lot of c.lots) {
      if (lot.promoEndIndex !== null && lot.residualAtPromoEnd === null) {
        lot.residualAtPromoEnd = lot.balance;
      }
    }
  }

  return { cards, months, debtFreeIndex, income, expense, horizon };
}

/**
 * Minimum planned monthly payment on the card that clears the card (or, when
 * lotId is given, that specific lot) by its promo end. Binary search over the
 * simulator itself, so freed cash from other cards is accounted for.
 */
export function requiredPaymentCents(
  plan: PlanInput,
  cardId: string,
  lotId?: string,
): Cents | null {
  const startIndex = ymIndex(plan.startMonth);
  const planCard = plan.cards.find((c) => c.id === cardId);
  const newCardEvent = (plan.events ?? []).find(
    (e): e is Extract<EventInput, { kind: "new-card" }> =>
      e.kind === "new-card" && e.id === cardId,
  );
  if (!planCard && !newCardEvent) throw new Error(`unknown card id: ${cardId}`);

  // Card-level questions are really about the promo-governed balance — the
  // "__rest" lot. Later purchases and later-window lots must not inflate the
  // answer, so the search always targets one specific lot.
  const effectiveLotId = lotId ?? "__rest";
  const probe = runSim(plan);
  const probeCard = probe.cards.find((c) => c.id === cardId);
  const probeLot = probeCard?.lots.find((l) => l.id === effectiveLotId);
  const promoEndIndex = probeLot?.promoEndIndex ?? null;
  if (promoEndIndex === null) return null;
  if (promoEndIndex < startIndex) return null;

  const withPayment = (paymentCents: Cents): PlanInput =>
    planCard
      ? {
          ...plan,
          cards: plan.cards.map((c) =>
            c.id === cardId ? { ...c, plannedPaymentCents: paymentCents } : c,
          ),
        }
      : {
          ...plan,
          events: (plan.events ?? []).map((e) =>
            e.kind === "new-card" && e.id === cardId
              ? { ...e, plannedPaymentCents: paymentCents }
              : e,
          ),
        };

  const clearsInTime = (paymentCents: Cents): boolean => {
    const run = runSim(withPayment(paymentCents));
    const lot = run.cards.find((c) => c.id === cardId)?.lots.find((l) => l.id === effectiveLotId);
    return lot !== undefined && lot.payoffIndex !== null && lot.payoffIndex <= promoEndIndex;
  };

  let low = 0;
  let high = planCard?.balanceCents ?? newCardEvent?.amountCents ?? 0;
  // Events can add balance later; make sure the upper bound actually clears.
  while (!clearsInTime(high)) {
    if (high >= Number.MAX_SAFE_INTEGER / 4) return null;
    high = Math.max(high * 2, 100);
  }
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (clearsInTime(mid)) high = mid;
    else low = mid + 1;
  }
  return low;
}

export function simulate(plan: PlanInput): ForecastResult {
  const run = runSim(plan);
  const startIndex = ymIndex(plan.startMonth);

  const summaries: CardSummary[] = run.cards.map((c) => {
    const explicitLots = c.lots.filter((l) => l.explicit);
    const lotSummaries: LotSummary[] = explicitLots.map((l) => ({
      lotId: l.id,
      label: l.label,
      payoffMonth: l.payoffIndex === null ? null : ymFromIndex(l.payoffIndex),
      paidBeforePromoEnd: l.promoEndIndex === null ? null : (l.residualAtPromoEnd ?? 0) === 0,
      residualAtPromoEndCents: l.promoEndIndex === null ? null : l.residualAtPromoEnd,
    }));
    // Card-level promo status covers only the promo-governed remainder lot;
    // explicit lots with later windows carry their own status.
    const rest = c.lots.find((l) => l.id === "__rest");
    const restHasPromo = rest !== undefined && rest.promoEndIndex !== null;
    return {
      cardId: c.id,
      payoffMonth: c.payoffIndex === null ? null : ymFromIndex(c.payoffIndex),
      paidBeforePromoEnd: restHasPromo ? (rest.residualAtPromoEnd ?? 0) === 0 : null,
      residualAtPromoEndCents: restHasPromo ? rest.residualAtPromoEnd : null,
      ...(explicitLots.length > 0 ? { lots: lotSummaries } : {}),
    };
  });

  const alerts: Alert[] = [];
  for (const c of run.cards) {
    if (c.payoffIndex === null) {
      alerts.push({
        type: "unpayable",
        cardId: c.id,
        requiredPaymentCents:
          c.cardPromoEndIndex === null ? null : requiredPaymentCents(plan, c.id),
      });
      continue;
    }
    for (const lot of c.lots) {
      if (lot.promoEndIndex === null || (lot.residualAtPromoEnd ?? 0) === 0) continue;
      if (lot.explicit) {
        alerts.push({
          type: "promo-miss",
          cardId: c.id,
          lotId: lot.id,
          lotLabel: lot.label,
          residualCents: lot.residualAtPromoEnd ?? 0,
          requiredPaymentCents:
            lot.promoEndIndex < startIndex ? null : requiredPaymentCents(plan, c.id, lot.id),
        });
      } else {
        alerts.push({
          type: "promo-miss",
          cardId: c.id,
          residualCents: lot.residualAtPromoEnd ?? 0,
          requiredPaymentCents:
            lot.promoEndIndex < startIndex ? null : requiredPaymentCents(plan, c.id),
        });
      }
    }
  }

  // Scan the FULL schedule horizon, not just the simulated months — a loan or
  // expense change starting after the debt-free month must still be flagged.
  // While debt remains, the committed budget is the planned payments of
  // started cards + extra; once debt-free, those commitments are freed and
  // only the income/expense schedule matters.
  let worstShortfall = 0;
  let worstMonth: YearMonth | null = null;
  for (let offset = 0; offset < run.horizon; offset++) {
    const monthIndex = startIndex + offset;
    const committed =
      offset < run.months.length
        ? (plan.extraMonthlyCents ?? 0) +
          run.cards.reduce(
            (s, c) => (c.startIndex <= monthIndex ? s + c.plannedPayment : s),
            0,
          )
        : 0;
    const shortfall =
      (run.income[offset] ?? plan.incomeCents) -
      (run.expense[offset] ?? plan.expenseCents) -
      committed;
    if (shortfall < -worstShortfall) {
      worstShortfall = -shortfall;
      worstMonth = ymFromIndex(monthIndex);
    }
  }
  if (worstMonth !== null && worstShortfall > 0) {
    alerts.push({
      type: "negative-cash-flow",
      monthlyShortfallCents: worstShortfall,
      month: worstMonth,
    });
  }

  return {
    debtFreeMonth: run.debtFreeIndex === null ? null : ymFromIndex(run.debtFreeIndex),
    months: run.months,
    cards: summaries,
    alerts,
  };
}
