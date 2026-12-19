"use client";

import {
  ArrowDownLeft,
  ArrowRightLeft,
  ChevronDown,
  CreditCard,
  Receipt,
  type LucideIcon,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useMemo, useState, type ReactElement, type ReactNode } from "react";
import type { IsoDate, ScheduleEvent, ScheduleInput, ScheduleResult } from "@/engine";
import { OwnerChip } from "@/components/owner-chip";
import { Collapse, CollapsibleSection, useCollapse } from "@/components/ui/collapsible-section";
import { Segmented } from "@/components/ui/segmented";
import {
  buildAgenda,
  unscheduledTotalCents,
  type AgendaFilter,
  type AgendaRow,
} from "@/lib/agenda";
import { dayLabel, shortAccountName, weekdayLabel } from "@/lib/format";
import { formatCents, formatSignedCents } from "@/lib/money";
import type { Debt } from "@/lib/schemas";
import type { PlannedTransfer } from "@/lib/transfer-plan";
import { cn } from "@/lib/utils";

type UpcomingPaymentsProps = {
  input: ScheduleInput;
  result: ScheduleResult;
  today: IsoDate;
  /** 30 | 60 | 90, for the subtitle. */
  horizon: number;
  debts: Debt[];
  hoverDate: IsoDate | null;
  onHoverDate: (date: IsoDate | null) => void;
  onEditDebt: (debtId: string) => void;
};

const ALL = "all";
const MONEY_IN = "money-in";
const ACCOUNT_PREFIX = "account:";
const UNSCHEDULED_VISIBLE = 8;
const EASE = [0.16, 1, 0.3, 1] as const;

const KIND_ICON: Record<ScheduleEvent["kind"], LucideIcon> = {
  income: ArrowDownLeft,
  debt: CreditCard,
  expense: Receipt,
};

const REASON_LABEL = { "no-account": "no paying account", "no-date": "no due day" } as const;

const DESKTOP_COLUMNS =
  "lg:grid-cols-[4.5rem_minmax(0,1fr)_6rem_7.5rem_7.5rem] xl:grid-cols-[4.5rem_minmax(0,1fr)_9rem_7.5rem_7.5rem]";
const DESKTOP_COLUMNS_NO_BALANCE =
  "lg:grid-cols-[4.5rem_minmax(0,1fr)_6rem_7.5rem] xl:grid-cols-[4.5rem_minmax(0,1fr)_9rem_7.5rem]";
const FOCUS_RING = "focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:outline-none";

const toFilter = (value: string): AgendaFilter => {
  if (value === MONEY_IN) return { accountId: null, kind: "income" };
  if (value.startsWith(ACCOUNT_PREFIX)) {
    return { accountId: value.slice(ACCOUNT_PREFIX.length), kind: "all" };
  }
  return { accountId: null, kind: "all" };
};

function Pill({ children, title }: { children: ReactNode; title?: string }): ReactElement {
  return (
    <span
      {...(title !== undefined ? { title } : {})}
      className="shrink-0 rounded-full bg-secondary px-1.5 py-px text-[0.6875rem] leading-4 text-muted-foreground"
    >
      {children}
    </span>
  );
}

type RowContext = {
  today: IsoDate;
  accountNames: Map<string, string>;
  ownerByDebt: Map<string, string>;
  showBalance: boolean;
  hoverDate: IsoDate | null;
  onHoverDate: (date: IsoDate | null) => void;
  onEditDebt: (debtId: string) => void;
};

const accountName = (ctx: RowContext, id: string): string => ctx.accountNames.get(id) ?? id;

function DateCell({ date, today }: { date: IsoDate; today: IsoDate }): ReactElement {
  return (
    <div className="leading-tight">
      <div className="text-xs text-muted-foreground">{weekdayLabel(date)}</div>
      <div className="text-sm">{date === today ? "Today" : dayLabel(date)}</div>
    </div>
  );
}

function EventLabel({ event, owner }: { event: ScheduleEvent; owner?: string | undefined }): ReactElement {
  const Icon = KIND_ICON[event.kind];
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Icon
        aria-hidden
        className={cn(
          "size-4 shrink-0",
          event.kind === "income" ? "text-primary" : "text-muted-foreground",
        )}
      />
      <span className="truncate text-sm">{event.label}</span>
      {owner !== undefined && <OwnerChip owner={owner} className="shrink-0" />}
      {event.estimated && (
        <Pill title="Typical-month estimate: the known balance is already paid">est.</Pill>
      )}
    </span>
  );
}

function EventRowBody({
  event,
  showDate,
  ctx,
}: {
  event: ScheduleEvent;
  showDate: boolean;
  ctx: RowContext;
}): ReactElement {
  const income = event.cents > 0;
  const owner = event.kind === "debt" ? ctx.ownerByDebt.get(event.itemId) : undefined;
  const account = accountName(ctx, event.accountId);
  const accountText = income ? `→ ${account}` : `${account} →`;
  const amount = (
    <span className={cn("tnum font-medium", income && "text-primary")}>
      {formatSignedCents(event.cents)}
    </span>
  );
  const balanceClass = cn("tnum", event.balanceAfterCents < 0 ? "text-status-crit" : "text-muted-foreground");
  return (
    <>
      <span
        className={cn(
          "hidden items-center gap-x-3 lg:grid",
          ctx.showBalance ? DESKTOP_COLUMNS : DESKTOP_COLUMNS_NO_BALANCE,
        )}
      >
        <span>{showDate && <DateCell date={event.date} today={ctx.today} />}</span>
        <EventLabel event={event} owner={owner} />
        <span className="tnum truncate text-xs text-muted-foreground">{accountText}</span>
        <span className="text-right">{amount}</span>
        {ctx.showBalance && (
          <span className={cn("text-right text-sm", balanceClass)}>
            {formatCents(event.balanceAfterCents)}
          </span>
        )}
      </span>
      <span className="block lg:hidden">
        <span className="flex items-center justify-between gap-3">
          <EventLabel event={event} />
          <span className="shrink-0 text-sm">{amount}</span>
        </span>
        {/* The owner chip sits with the details here, so the name keeps the row's width. */}
        <span className="tnum mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
          {owner !== undefined && <OwnerChip owner={owner} className="mr-0.5" />}
          <span>
            {event.date === ctx.today ? "Today" : `${weekdayLabel(event.date)} ${dayLabel(event.date)}`}
          </span>
          <span aria-hidden>·</span>
          <span>{accountText}</span>
          {ctx.showBalance && (
            <>
              <span aria-hidden>·</span>
              <span className={event.balanceAfterCents < 0 ? "text-status-crit" : undefined}>
                cash after {formatCents(event.balanceAfterCents)}
              </span>
            </>
          )}
        </span>
      </span>
    </>
  );
}

function EventRow({
  event,
  showDate,
  ctx,
}: {
  event: ScheduleEvent;
  showDate: boolean;
  ctx: RowContext;
}): ReactElement {
  const className = cn(
    "block w-full rounded-lg px-2 py-2 text-left transition-colors",
    ctx.hoverDate === event.date ? "bg-secondary/60" : "hover:bg-secondary/40",
    FOCUS_RING,
  );
  const hover = {
    onMouseEnter: () => ctx.onHoverDate(event.date),
    onFocus: () => ctx.onHoverDate(event.date),
    onMouseLeave: () => ctx.onHoverDate(null),
    onBlur: () => ctx.onHoverDate(null),
  };
  const body = <EventRowBody event={event} showDate={showDate} ctx={ctx} />;
  if (event.kind === "debt") {
    return (
      <button type="button" className={className} onClick={() => ctx.onEditDebt(event.itemId)} {...hover}>
        {body}
      </button>
    );
  }
  return (
    <Link href="/cashflow" className={className} {...hover}>
      {body}
    </Link>
  );
}

function TransferRow({
  transfer,
  showDate,
  ctx,
}: {
  transfer: PlannedTransfer;
  showDate: boolean;
  ctx: RowContext;
}): ReactElement {
  const noMove = transfer.cents <= 0;
  return (
    <div className="grid items-center gap-x-3 px-2 py-1 lg:grid-cols-[4.5rem_minmax(0,1fr)]">
      <div className="hidden lg:block">
        {showDate && <DateCell date={transfer.date} today={ctx.today} />}
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-primary/[0.06] px-3 py-2 text-sm">
        <ArrowRightLeft aria-hidden className="size-4 shrink-0 text-primary" />
        {noMove ? (
          <span className="tnum font-medium text-status-crit">{formatCents(transfer.shortCents)} short</span>
        ) : (
          <span className="tnum font-medium">Move {formatCents(transfer.cents)}</span>
        )}
        <span className="tnum text-xs text-muted-foreground">
          {accountName(ctx, transfer.fromAccountId)} {"→"} {accountName(ctx, transfer.toAccountId)}
        </span>
        <Pill>suggested</Pill>
        <span className="text-xs text-muted-foreground">
          {!noMove && <>covers bills through {dayLabel(transfer.coversThrough)}</>}
          {transfer.overdrawn ? (
            <>
              {!noMove && " · "}
              <span className="text-status-warn">
                {accountName(ctx, transfer.toAccountId)} is already below zero
              </span>
            </>
          ) : (
            transfer.sameDayLabel !== null && (
              <>
                {!noMove && " · "}
                <span className="text-status-warn">{transfer.sameDayLabel} drafts the same day</span>
              </>
            )
          )}
          {!noMove && transfer.shortCents > 0 && (
            <>
              {" · "}
              <span className="tnum text-status-crit">{formatCents(transfer.shortCents)} short</span>
            </>
          )}
        </span>
      </div>
    </div>
  );
}

function BucketRows({ rows, ctx }: { rows: AgendaRow[]; ctx: RowContext }): ReactElement {
  const reduced = useReducedMotion();
  const transition = reduced ? { duration: 0 } : { duration: 0.18, ease: EASE };
  const rise = reduced ? 0 : 4;
  return (
    <ul className="pb-1">
      <AnimatePresence initial={false}>
        {rows.map((row, index) => {
          const showDate = rows[index - 1]?.date !== row.date;
          const key = row.type === "event" ? row.event.key : `transfer:${row.date}:${row.transfer.toAccountId}`;
          return (
            <motion.li
              key={key}
              layout="position"
              layoutDependency={rows}
              initial={{ opacity: 0, y: rise }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={transition}
            >
              {row.type === "event" ? (
                <EventRow event={row.event} showDate={showDate} ctx={ctx} />
              ) : (
                <TransferRow transfer={row.transfer} showDate={showDate} ctx={ctx} />
              )}
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ul>
  );
}

function ColumnHeader({ showBalance }: { showBalance: boolean }): ReactElement {
  return (
    <div
      aria-hidden
      className={cn(
        "mt-4 hidden gap-x-3 border-b px-2 pb-1.5 text-xs text-muted-foreground lg:grid",
        showBalance ? DESKTOP_COLUMNS : DESKTOP_COLUMNS_NO_BALANCE,
      )}
    >
      <span>Day</span>
      <span>Payment</span>
      <span>Account</span>
      <span className="text-right">Amount</span>
      {showBalance && <span className="text-right">Cash after</span>}
    </div>
  );
}

function AssumedGroup({
  events,
  netCents,
  ctx,
}: {
  events: ScheduleEvent[];
  netCents: number;
  ctx: RowContext;
}): ReactElement {
  return (
    <CollapsibleSection
      defaultOpen={false}
      className="mt-3"
      title={<span className="text-sm text-muted-foreground">Assumed paid since balances were read</span>}
      right={
        <span className="tnum text-xs text-muted-foreground">
          {events.length} {events.length === 1 ? "payment" : "payments"} {"·"} net {formatSignedCents(netCents)}
        </span>
      }
    >
      <ul className="pb-1 text-muted-foreground">
        {events.map((event) => (
          <li
            key={event.key}
            className="flex items-center justify-between gap-3 px-2 py-1.5 text-sm"
          >
            <span className="flex min-w-0 items-center gap-2">
              <span className="tnum w-14 shrink-0 text-xs">{dayLabel(event.date)}</span>
              <span className="truncate">{event.label}</span>
              <span className="tnum hidden shrink-0 text-xs sm:inline">
                {event.cents > 0
                  ? `→ ${accountName(ctx, event.accountId)}`
                  : `${accountName(ctx, event.accountId)} →`}
              </span>
            </span>
            <span className="tnum shrink-0">{formatSignedCents(event.cents)}</span>
          </li>
        ))}
      </ul>
    </CollapsibleSection>
  );
}

function UnscheduledGroup({ result }: { result: ScheduleResult }): ReactElement {
  const [showAll, setShowAll] = useState(false);
  const items = result.unscheduled;
  const visible = showAll ? items : items.slice(0, UNSCHEDULED_VISIBLE);
  return (
    <CollapsibleSection
      defaultOpen={false}
      className="mt-3 border-t pt-3"
      title={<span className="text-sm font-medium">Not on the calendar</span>}
      right={
        <span className="tnum text-xs text-muted-foreground">
          {items.length} {items.length === 1 ? "item" : "items"} {"·"}{" "}
          {formatCents(unscheduledTotalCents(result))}/mo
        </span>
      }
    >
      <ul className="pt-1">
        {visible.map((item) => (
          <li key={item.itemId} className="flex items-baseline justify-between gap-3 px-2 py-1.5 text-sm">
            <span className="flex min-w-0 items-baseline gap-2">
              <span className="truncate">{item.label}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{REASON_LABEL[item.reason]}</span>
            </span>
            {item.kind === "income" ? (
              <span className="tnum shrink-0 text-primary">{formatSignedCents(item.amountCents)}/mo</span>
            ) : (
              <span className="tnum shrink-0">{formatCents(item.amountCents)}/mo</span>
            )}
          </li>
        ))}
      </ul>
      {items.length > UNSCHEDULED_VISIBLE && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className={cn("mx-2 mt-1 rounded text-xs text-muted-foreground hover:text-foreground", FOCUS_RING)}
        >
          {showAll ? "Show fewer" : `Show all ${items.length}`}
        </button>
      )}
      <p className="mt-2 px-2 pb-1 text-xs text-muted-foreground">
        These still count in the monthly forecast. Everyday spending reaches checking through the cards you
        pay in full; their payments above are marked est. once the known balance is paid.
      </p>
    </CollapsibleSection>
  );
}

function BucketSection({
  label,
  from,
  to,
  hoverDate,
  inCents,
  outCents,
  defaultOpen,
  children,
}: {
  label: string;
  from: IsoDate;
  to: IsoDate;
  hoverDate: IsoDate | null;
  inCents: number;
  outCents: number;
  defaultOpen: boolean;
  children: ReactNode;
}): ReactElement {
  const { open, toggle } = useCollapse(undefined, defaultOpen);
  const hovered = hoverDate !== null && hoverDate >= from && hoverDate <= to;
  return (
    <section className="mt-3 first:mt-0">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className={cn(
          "flex w-full items-center gap-2 rounded-lg px-1 py-1 text-left transition-colors hover:bg-secondary/30",
          !open && hovered && "bg-secondary/60",
          FOCUS_RING,
        )}
      >
        <ChevronDown
          aria-hidden
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform duration-200",
            !open && "-rotate-90",
          )}
        />
        <span className="min-w-0 flex-1 text-sm font-medium">{label}</span>
        <span className="tnum flex shrink-0 gap-3 text-xs text-muted-foreground">
          {outCents > 0 && <span>out {formatCents(outCents)}</span>}
          {inCents > 0 && <span className="text-primary">in {formatCents(inCents)}</span>}
        </span>
      </button>
      <Collapse open={open}>{children}</Collapse>
    </section>
  );
}

export function UpcomingPayments({
  input,
  result,
  today,
  horizon,
  debts,
  hoverDate,
  onHoverDate,
  onEditDebt,
}: UpcomingPaymentsProps): ReactElement {
  const [view, setView] = useState<string>(ALL);
  const filter = useMemo(() => toFilter(view), [view]);
  const agenda = useMemo(() => buildAgenda(result, today, filter), [result, today, filter]);

  const accountNames = useMemo(
    () => new Map(input.accounts.map((a) => [a.id, shortAccountName(a.name)])),
    [input.accounts],
  );
  const ownerByDebt = useMemo(() => new Map(debts.map((d) => [d.id, d.owner])), [debts]);
  const options = [
    { value: ALL, label: "All" },
    ...input.accounts.map((a) => ({
      value: `${ACCOUNT_PREFIX}${a.id}`,
      label: shortAccountName(a.name),
    })),
    { value: MONEY_IN, label: "Money in" },
  ];

  const ctx: RowContext = {
    today,
    accountNames,
    ownerByDebt,
    showBalance: view === ALL,
    hoverDate,
    onHoverDate,
    onEditDebt,
  };
  const empty = agenda.groups.length === 0 && agenda.assumed.length === 0;

  return (
    <div className="rounded-2xl border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h2 className="font-medium">Upcoming payments</h2>
          <p className="text-sm text-muted-foreground">
            next {horizon} days {"·"} what leaves and lands, and from which account
          </p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          <Segmented options={options} value={view} onChange={setView} label="Filter payments" className="max-w-full flex-wrap" />
          <div className="tnum flex flex-wrap gap-x-4 text-sm">
            <span>
              <span className="text-muted-foreground">Out </span>
              {formatCents(agenda.outCents)}
            </span>
            <span>
              <span className="text-muted-foreground">In </span>
              {formatCents(agenda.inCents)}
            </span>
          </div>
        </div>
      </div>

      {agenda.assumed.length > 0 && (
        <AssumedGroup events={agenda.assumed} netCents={agenda.assumedNetCents} ctx={ctx} />
      )}

      {empty ? (
        <p className="mt-4 text-sm text-muted-foreground">Nothing scheduled in the next {horizon} days.</p>
      ) : (
        agenda.groups.length > 0 && (
          <>
            <ColumnHeader showBalance={ctx.showBalance} />
            <div className="mt-2">
              {agenda.groups.map((group, index) => (
                <BucketSection
                  key={group.id}
                  label={group.label}
                  from={group.from}
                  to={group.to}
                  hoverDate={hoverDate}
                  inCents={group.inCents}
                  outCents={group.outCents}
                  defaultOpen={index < 2}
                >
                  <BucketRows rows={group.rows} ctx={ctx} />
                </BucketSection>
              ))}
            </div>
          </>
        )
      )}

      {result.unscheduled.length > 0 && <UnscheduledGroup result={result} />}
    </div>
  );
}
