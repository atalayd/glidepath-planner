"use client";

import { useState, type ReactElement } from "react";
import { VERDICT_LABEL } from "@/components/checkins/verdict";
import { dayLabel } from "@/lib/format";
import { formatCents } from "@/lib/money";
import type { CheckinTxn } from "@/lib/schemas";
import { cn } from "@/lib/utils";

const PAGE = 12;

/** Compact transaction rows; long lists start at the first dozen. */
export function TxnList({ txns }: { txns: readonly CheckinTxn[] }): ReactElement {
  const [showAll, setShowAll] = useState(false);
  if (txns.length === 0) {
    return <p className="py-4 text-center text-sm text-muted-foreground">No matching purchases.</p>;
  }
  const visible = showAll ? txns : txns.slice(0, PAGE);
  return (
    <div>
      <ul className="divide-y">
        {visible.map((t, i) => (
          <li key={`${t.date}-${t.merchant}-${i}`} className="flex items-start gap-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">{t.merchant}</p>
              <p className="truncate text-xs text-muted-foreground">
                {dayLabel(t.date)} · {t.account} · {t.category}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className={cn("tnum text-sm font-medium", t.amountCents < 0 && "text-muted-foreground")}>
                {t.amountCents < 0 ? `refund ${formatCents(-t.amountCents)}` : formatCents(t.amountCents)}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {t.pending ? "pending · " : ""}
                {VERDICT_LABEL[t.verdict].toLowerCase()}
              </p>
            </div>
          </li>
        ))}
      </ul>
      {txns.length > PAGE && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="mt-2 w-full rounded-lg border py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary/40 hover:text-foreground"
        >
          {showAll ? "Show fewer" : `Show all ${txns.length}`}
        </button>
      )}
    </div>
  );
}
