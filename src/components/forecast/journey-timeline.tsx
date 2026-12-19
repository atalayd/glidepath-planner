"use client";

import {
  AlertTriangle,
  Banknote,
  CalendarClock,
  CircleCheck,
  Flag,
  PartyPopper,
  ShieldCheck,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import type { ReactElement } from "react";
import type { Cents, YearMonth } from "@/engine";
import { monthLabel } from "@/lib/format";
import { formatCents } from "@/lib/money";
import { cn } from "@/lib/utils";

/** One story beat on the road to debt-free; built by JourneyView from plan + result. */
export type Milestone =
  | { kind: "payoff"; month: YearMonth; cardName: string; freesCents: Cents }
  | { kind: "promo-ok"; month: YearMonth; cardName: string }
  | {
      kind: "promo-miss";
      month: YearMonth;
      label: string;
      residualCents: Cents;
      requiredCents: Cents | null;
    }
  | { kind: "loan-end"; month: YearMonth; label: string; freesCents: Cents }
  | { kind: "event"; month: YearMonth; label: string };

type Chip = { text: string; tone: "primary" | "crit" } | null;

type Entry = {
  icon: ReactElement;
  dot: string;
  title: string;
  sub: string | null;
  chip: Chip;
};

function entryFor(m: Milestone, debtFreeMonth: YearMonth | null): Entry {
  switch (m.kind) {
    case "payoff":
      return {
        icon: <CircleCheck className="size-4 text-primary" />,
        dot: "bg-primary",
        title: `${m.cardName} paid off`,
        sub:
          m.month === debtFreeMonth
            ? "no cards are left, so its payment returns to your cash flow"
            : "its payment moves to the next card",
        chip:
          m.freesCents > 0 ? { text: `+${formatCents(m.freesCents)}/mo`, tone: "primary" } : null,
      };
    case "promo-ok":
      return {
        icon: <ShieldCheck className="size-4 text-status-good" />,
        dot: "bg-status-good",
        title: `${m.cardName} 0% window closes`,
        sub: "cleared on time, no deferred interest",
        chip: null,
      };
    case "promo-miss":
      return {
        icon: <AlertTriangle className="size-4 text-status-crit" />,
        dot: "bg-status-crit",
        title: `${m.label} misses its 0% window`,
        sub:
          m.requiredCents !== null
            ? `${formatCents(m.residualCents)} would remain when the promo ends`
            : `${formatCents(m.residualCents)} remains and the window has already closed`,
        chip:
          m.requiredCents !== null
            ? { text: `needs ${formatCents(m.requiredCents)}/mo`, tone: "crit" }
            : { text: `${formatCents(m.residualCents)} residual`, tone: "crit" },
      };
    case "loan-end":
      return {
        icon: <Banknote className="size-4 text-primary" />,
        dot: "bg-primary",
        title: m.label,
        sub: "that payment returns to your cash flow",
        chip:
          m.freesCents > 0 ? { text: `+${formatCents(m.freesCents)}/mo`, tone: "primary" } : null,
      };
    case "event":
      return {
        icon: <CalendarClock className="size-4 text-muted-foreground" />,
        dot: "bg-muted-foreground/50",
        title: m.label,
        sub: null,
        chip: null,
      };
  }
}

/**
 * Vertical storytelling timeline: only the months where something happens,
 * ending in the debt-free finish line. Milestones arrive pre-sorted.
 */
export function JourneyTimeline({
  milestones,
  debtFreeMonth,
}: {
  milestones: Milestone[];
  debtFreeMonth: YearMonth | null;
}): ReactElement {
  const reduced = useReducedMotion();
  const viewport = { once: true, margin: "-32px 0px" } as const;
  // Rows inside a month don't repeat its label, and the finish line follows the same rule.
  const finishMonth =
    debtFreeMonth !== null && milestones.at(-1)?.month !== debtFreeMonth ? debtFreeMonth : null;

  return (
    <ol className="relative">
      {milestones.map((m, i) => {
        const e = entryFor(m, debtFreeMonth);
        const prev = milestones[i - 1];
        const showMonth = prev === undefined || prev.month !== m.month;
        return (
          <motion.li
            key={`${i}-${m.kind}-${m.month}`}
            initial={reduced ? false : { opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={viewport}
            transition={{ duration: 0.3, ease: "easeOut", delay: (i % 6) * 0.05 }}
            className="flex gap-3 pb-7"
          >
            <span className="tnum hidden w-20 shrink-0 text-right text-xs leading-5 text-muted-foreground sm:block">
              {showMonth ? monthLabel(m.month) : ""}
            </span>
            <span aria-hidden className="relative flex w-4 shrink-0 justify-center">
              <span className="absolute -bottom-7 top-4 w-px bg-border" />
              <span className={cn("mt-[5px] size-2.5 shrink-0 rounded-full", e.dot)} />
            </span>
            <div className="min-w-0 flex-1">
              {/* On a phone the month column would leave the text no room, so the month sits above. */}
              {showMonth && (
                <p className="tnum text-xs leading-5 text-muted-foreground sm:hidden">
                  {monthLabel(m.month)}
                </p>
              )}
              <div className="flex items-start gap-2">
                <span className="mt-0.5 shrink-0">{e.icon}</span>
                <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5 sm:flex-row sm:gap-2">
                  <div className="min-w-0 sm:flex-1">
                    <p className="text-sm font-medium leading-5">{e.title}</p>
                    {e.sub && <p className="mt-0.5 text-xs text-muted-foreground">{e.sub}</p>}
                  </div>
                  {e.chip && (
                    <span
                      className={cn(
                        "tnum shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium sm:mt-0.5",
                        e.chip.tone === "crit"
                          ? "bg-status-crit/10 text-status-crit"
                          : "bg-primary/10 text-primary",
                      )}
                    >
                      {e.chip.text}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </motion.li>
        );
      })}
      <motion.li
        initial={reduced ? false : { opacity: 0, y: 12 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={viewport}
        transition={{ duration: 0.3, ease: "easeOut" }}
        className="flex gap-3"
      >
        <span className="tnum hidden w-20 shrink-0 pt-1.5 text-right text-xs text-muted-foreground sm:block">
          {finishMonth ? monthLabel(finishMonth) : ""}
        </span>
        <span className="flex w-4 shrink-0 items-start justify-center">
          <span
            className={cn(
              "z-10 -mx-2 flex size-8 shrink-0 items-center justify-center rounded-full",
              debtFreeMonth
                ? "bg-primary text-primary-foreground"
                : "bg-secondary text-muted-foreground",
            )}
          >
            {debtFreeMonth ? <PartyPopper className="size-4" /> : <Flag className="size-4" />}
          </span>
        </span>
        <div className="min-w-0 flex-1 pt-0.5">
          {finishMonth && (
            <p className="tnum text-xs text-muted-foreground sm:hidden">{monthLabel(finishMonth)}</p>
          )}
          <p
            className={cn(
              "text-base font-semibold tracking-tight",
              debtFreeMonth && "text-primary",
            )}
          >
            {debtFreeMonth ? "Card payoff" : "Cards still have a balance"}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {debtFreeMonth
              ? "Projected balance on all cards is zero."
              : "Add extra monthly cash or raise a payment to bring the finish line into view."}
          </p>
        </div>
      </motion.li>
    </ol>
  );
}
