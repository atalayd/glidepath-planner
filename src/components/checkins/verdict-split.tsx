"use client";

import { ChevronDown } from "lucide-react";
import { useState, type ReactElement } from "react";
import { TxnList } from "@/components/checkins/txn-list";
import { VERDICT_COLOR, VERDICT_LABEL, VERDICTS } from "@/components/checkins/verdict";
import { Collapse } from "@/components/ui/collapsible-section";
import type { ReasonTotal, Verdict, VerdictSplit as Split } from "@/lib/checkin";
import { formatCentsWhole } from "@/lib/money";
import type { CheckinTxn } from "@/lib/schemas";
import { cn } from "@/lib/utils";

function ReasonRow({
  verdict,
  entry,
  txns,
}: {
  verdict: Verdict;
  entry: ReasonTotal;
  txns: readonly CheckinTxn[];
}): ReactElement {
  const [open, setOpen] = useState(false);
  const capped = entry.capCents !== null;
  const rows = txns
    .filter((t) => t.reason === entry.reason && (capped || t.verdict === verdict))
    .sort((a, b) => b.amountCents - a.amountCents);
  return (
    <li className="border-t first:border-t-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-start gap-2 py-2 text-left"
      >
        <ChevronDown
          aria-hidden
          className={cn(
            "mt-0.5 size-3.5 shrink-0 text-muted-foreground transition-transform duration-200",
            !open && "-rotate-90",
          )}
        />
        <span className="min-w-0 flex-1 text-sm">
          {capped && verdict === "cut" ? `${entry.reason} above ${formatCentsWhole(entry.capCents ?? 0)}` : entry.reason}
          <span className="block text-xs text-muted-foreground">
            {capped
              ? `${formatCentsWhole(entry.spentCents)} spent · ${formatCentsWhole(entry.capCents ?? 0)} counts as needed`
              : `${entry.count} ${entry.count === 1 ? "purchase" : "purchases"}`}
          </span>
        </span>
        <span className="tnum shrink-0 text-sm font-semibold">{formatCentsWhole(entry.cents)}</span>
      </button>
      <Collapse open={open}>
        <div className="pb-2 pl-5">
          <TxnList txns={rows} />
        </div>
      </Collapse>
    </li>
  );
}

/** Stacked needed / one-off / could-cut bar, then each verdict's reasons — tap one for its purchases. */
export function VerdictSplit({
  split,
  txns,
}: {
  split: Split;
  txns: readonly CheckinTxn[];
}): ReactElement {
  const total = VERDICTS.reduce((s, v) => s + split[v].cents, 0);
  return (
    <div className="space-y-4">
      <div>
        <div className="flex h-4 overflow-hidden rounded-full bg-secondary">
          {VERDICTS.map((v) =>
            split[v].cents > 0 ? (
              <div
                key={v}
                title={`${VERDICT_LABEL[v]} ${formatCentsWhole(split[v].cents)}`}
                style={{ flex: split[v].cents, background: VERDICT_COLOR[v] }}
              />
            ) : null,
          )}
        </div>
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {VERDICTS.map((v) => (
            <li key={v} className="flex items-center gap-1.5">
              <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: VERDICT_COLOR[v] }} />
              {VERDICT_LABEL[v]}
              <span className="tnum font-semibold text-foreground">{formatCentsWhole(split[v].cents)}</span>
              <span className="tnum">({total > 0 ? Math.round((split[v].cents / total) * 100) : 0}%)</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {VERDICTS.map((v) => (
          <div key={v} className="min-w-0 rounded-xl border p-3">
            <h3 className="flex items-center gap-2 text-sm font-medium">
              <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: VERDICT_COLOR[v] }} />
              {VERDICT_LABEL[v]}
              <span className="tnum ml-auto">{formatCentsWhole(split[v].cents)}</span>
            </h3>
            <ul className="mt-1">
              {split[v].reasons.map((entry) => (
                <ReasonRow key={entry.reason} verdict={v} entry={entry} txns={txns} />
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
