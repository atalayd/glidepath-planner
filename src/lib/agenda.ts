import { isoAddDays } from "@/engine/day";
import type { IsoDate, ScheduleEvent, ScheduleResult } from "@/engine/schedule";
import type { Cents } from "@/engine/types";
import { dayLabel, daysBetween } from "@/lib/format";
import { planTransfers, type PlannedTransfer } from "@/lib/transfer-plan";

export type AgendaFilter = { accountId: string | null; kind: "all" | "income" };

export type AgendaRow =
  | { type: "event"; date: IsoDate; event: ScheduleEvent }
  | { type: "transfer"; date: IsoDate; transfer: PlannedTransfer };

export type AgendaGroup = {
  /** The bucket's first day. */
  id: string;
  from: IsoDate;
  to: IsoDate;
  label: string;
  rows: AgendaRow[];
  /** Event rows only; suggested transfers never count. */
  inCents: Cents;
  /** Positive. */
  outCents: Cents;
};

export type Agenda = {
  /** Past events (dated before today): assumed to have happened since balances were read. */
  assumed: ScheduleEvent[];
  assumedNetCents: Cents;
  groups: AgendaGroup[];
  inCents: Cents;
  outCents: Cents;
};

const BUCKET_DAYS = 7;

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0);

function passesFilter(event: ScheduleEvent, filter: AgendaFilter): boolean {
  if (filter.accountId !== null && event.accountId !== filter.accountId) return false;
  return filter.kind === "all" || event.kind === "income";
}

function transferVisible(transfer: PlannedTransfer, filter: AgendaFilter): boolean {
  if ((transfer.cents <= 0 && transfer.shortCents <= 0) || filter.kind !== "all") return false;
  return (
    filter.accountId === null ||
    transfer.fromAccountId === filter.accountId ||
    transfer.toAccountId === filter.accountId
  );
}

// Income lands first, a suggested transfer follows it, outflows come last.
const rowRank = (row: AgendaRow): number => {
  if (row.type === "transfer") return 1;
  return row.event.cents > 0 ? 0 : 2;
};

function sortRows(rows: AgendaRow[]): AgendaRow[] {
  return rows
    .map((row, index) => ({ row, index }))
    .sort(
      (a, b) =>
        a.row.date.localeCompare(b.row.date) ||
        rowRank(a.row) - rowRank(b.row) ||
        a.index - b.index,
    )
    .map(({ row }) => row);
}

export function buildAgenda(
  result: ScheduleResult,
  today: IsoDate,
  filter: AgendaFilter,
): Agenda {
  const visible = result.events.filter((event) => passesFilter(event, filter));
  const assumed = visible.filter((event) => event.past);
  const upcoming = visible.filter((event) => !event.past);
  const transfers = planTransfers(result.transfers).filter((transfer) => transferVisible(transfer, filter));

  const lastDay = result.days[result.days.length - 1]?.date;
  const groups: AgendaGroup[] = [];

  if (lastDay !== undefined) {
    const bucketCount = Math.floor(daysBetween(today, lastDay) / BUCKET_DAYS) + 1;
    const rows: AgendaRow[] = [
      ...upcoming.map((event): AgendaRow => ({ type: "event", date: event.date, event })),
      ...transfers.map((transfer): AgendaRow => ({ type: "transfer", date: transfer.date, transfer })),
    ];

    for (let index = 0; index < bucketCount; index += 1) {
      const from = isoAddDays(today, index * BUCKET_DAYS);
      const to = isoAddDays(from, BUCKET_DAYS - 1);
      const bucketRows = sortRows(rows.filter((row) => row.date >= from && row.date <= to));
      if (bucketRows.length === 0) continue;
      const amounts = bucketRows.flatMap((row) => (row.type === "event" ? [row.event.cents] : []));
      groups.push({
        id: from,
        from,
        to,
        label: index === 0 ? "Next 7 days" : `${dayLabel(from)} – ${dayLabel(to)}`,
        rows: bucketRows,
        inCents: sum(amounts.filter((cents) => cents > 0)),
        outCents: sum(amounts.filter((cents) => cents < 0).map((cents) => -cents)),
      });
    }
  }

  return {
    assumed,
    assumedNetCents: sum(assumed.map((event) => event.cents)),
    groups,
    inCents: sum(groups.map((group) => group.inCents)),
    outCents: sum(groups.map((group) => group.outCents)),
  };
}

/** Monthly total of money going out among the items the calendar could not place. */
export function unscheduledTotalCents(result: ScheduleResult): Cents {
  return sum(result.unscheduled.filter((item) => item.kind !== "income").map((item) => item.amountCents));
}
