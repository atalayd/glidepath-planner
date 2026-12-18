import type { CardSummary, ForecastResult, IsoDate, PlanInput, ScheduleInput, ScheduleResult } from "@/engine";
import { dayLabel, dayLabelLong, daysBetween, shortAccountName } from "@/lib/format";
import { formatCents } from "@/lib/money";
import { planTransfers } from "@/lib/transfer-plan";

export type NextMove = {
  id: string;
  tone: "action" | "warn" | "crit" | "info";
  /** Day the move applies to; null when it is not tied to a day. */
  date: IsoDate | null;
  title: string;
  detail: string | null;
  href: string | null;
  hrefLabel: string | null;
};

const MAX_MOVES = 5;
const MAX_TRANSFER_MOVES = 2;
const TRANSFER_WINDOW_DAYS = 14;
const STALE_AFTER_DAYS = 7;
const MAX_NAMED_CARDS = 3;

type Args = {
  today: IsoDate;
  input: ScheduleInput;
  result: ScheduleResult;
  forecast: ForecastResult;
  /** Monthly plan the forecast was simulated from; tells which 0% deadlines are still ahead. */
  plan: PlanInput;
  /** card id → display name, for promo alerts */
  cardNames: Map<string, string>;
};

function transferMoves({ today, input, result }: Args): NextMove[] {
  const nameOf = (id: string): string => {
    const account = input.accounts.find((a) => a.id === id);
    return account ? shortAccountName(account.name) : id;
  };
  const moves: NextMove[] = [];
  for (const t of planTransfers(result.transfers)) {
    const away = daysBetween(today, t.date);
    if (away < 0 || away > TRANSFER_WINDOW_DAYS) continue;
    const route = `from ${nameOf(t.fromAccountId)} to ${nameOf(t.toAccountId)}`;
    const target = nameOf(t.toAccountId);
    const isToday = t.date === today;
    const moveTitle = `Move ${formatCents(t.cents)} ${route}`;
    const base = {
      id: `transfer:${t.fromAccountId}:${t.toAccountId}:${t.date}`,
      date: t.date,
      href: null,
      hrefLabel: null,
    };
    if (t.shortCents > 0) {
      moves.push({
        ...base,
        tone: "crit",
        title: t.cents > 0 ? moveTitle : `${target} runs short on ${dayLabel(t.firstShortDate)}`,
        detail: `Still ${formatCents(t.shortCents)} short for bills through ${dayLabel(t.coversThrough)}.`,
      });
    } else if (t.overdrawn) {
      moves.push({
        ...base,
        tone: "warn",
        title: moveTitle,
        detail: isToday
          ? `${target} is already below zero. Move it today.`
          : `${target} is already below zero. Move it the moment the paycheck shows.`,
      });
    } else if (t.sameDayLabel !== null) {
      moves.push({
        ...base,
        tone: "warn",
        title: moveTitle,
        detail: isToday
          ? `${t.sameDayLabel} drafts today. Move it now.`
          : `${t.sameDayLabel} drafts that same day. Move it the moment the paycheck shows.`,
      });
    } else {
      moves.push({
        ...base,
        tone: "action",
        title: moveTitle,
        detail: `Covers bills through ${dayLabel(t.coversThrough)}.`,
      });
    }
  }
  return moves.slice(0, MAX_TRANSFER_MOVES);
}

function shortfallMove({ result }: Args): NextMove[] {
  const { firstNegativeDate, lowPoint } = result;
  if (firstNegativeDate === null) return [];
  const payday = result.events.find((e) => e.cents > 0 && e.date > lowPoint.date);
  const nextPaycheck = payday ? ` Next paycheck: ${dayLabel(payday.date)}.` : "";
  return [
    {
      id: "shortfall",
      tone: "crit",
      date: firstNegativeDate,
      title: `Cash drops below zero on ${dayLabelLong(firstNegativeDate)}`,
      detail: `Lowest point ${formatCents(lowPoint.balanceCents)} on ${dayLabel(lowPoint.date)}.${nextPaycheck}`,
      href: null,
      hrefLabel: null,
    },
  ];
}

function overspendMove({ forecast }: Args): NextMove[] {
  for (const alert of forecast.alerts) {
    if (alert.type !== "negative-cash-flow") continue;
    return [
      {
        id: "overspend",
        tone: "warn",
        date: null,
        title: `The monthly plan overspends by ${formatCents(alert.monthlyShortfallCents)}`,
        detail: "Income does not cover expenses plus debt payments.",
        href: "/forecast",
        hrefLabel: "Open Forecast",
      },
    ];
  }
  return [];
}

const promoAhead = (promoEndMonth: string | null, startMonth: string): boolean =>
  promoEndMonth !== null && promoEndMonth >= startMonth;

// Alerts also cover promos that already ended and cards without any promo; only a deadline
// still ahead that the forecast misses counts.
function missesFutureDeadline(summary: CardSummary, plan: PlanInput): boolean {
  const card = plan.cards.find((c) => c.id === summary.cardId);
  // Cards and lots that events create start at or after the plan start, so their promo is still ahead.
  const restAhead = card === undefined || promoAhead(card.promoEndMonth, plan.startMonth);
  if (summary.paidBeforePromoEnd === false && restAhead) return true;
  return (summary.lots ?? []).some((lot) => {
    if (lot.paidBeforePromoEnd !== false) return false;
    const input = card?.lots?.find((l) => l.id === lot.lotId);
    return input === undefined || promoAhead(input.promoEndMonth, plan.startMonth);
  });
}

function deadlineMove({ forecast, plan, cardNames }: Args): NextMove[] {
  const ids = forecast.cards.filter((c) => missesFutureDeadline(c, plan)).map((c) => c.cardId);
  if (ids.length === 0) return [];
  const names = ids.map((id) => cardNames.get(id) ?? "Unnamed card");
  const shown = names.slice(0, MAX_NAMED_CARDS).join(", ");
  const rest = names.length - MAX_NAMED_CARDS;
  return [
    {
      id: "deadlines",
      tone: "warn",
      date: null,
      title: `${ids.length} card${ids.length === 1 ? "" : "s"} will miss a 0% deadline at current payments`,
      detail: rest > 0 ? `${shown} and ${rest} more` : shown,
      href: "/forecast",
      hrefLabel: "Fix in Forecast",
    },
  ];
}

function staleMove({ today, input }: Args): NextMove[] {
  const oldest = input.accounts.map((a) => a.asOf).sort()[0];
  if (oldest === undefined) return [];
  const age = daysBetween(oldest, today);
  if (age <= STALE_AFTER_DAYS) return [];
  return [
    {
      id: "stale-balances",
      tone: "info",
      date: null,
      title: `Balances are ${age} days old`,
      detail: "Update them so the calendar starts from the right number.",
      href: "/networth",
      hrefLabel: "Update balances",
    },
  ];
}

export function buildNextMoves(args: Args): NextMove[] {
  return [
    ...transferMoves(args),
    ...shortfallMove(args),
    ...overspendMove(args),
    ...deadlineMove(args),
    ...staleMove(args),
  ].slice(0, MAX_MOVES);
}
