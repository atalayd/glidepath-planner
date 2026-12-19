"use client";

import { useState, type ReactElement } from "react";
import { CheckinReport } from "@/components/checkins/checkin-report";
import { ImportCheckin } from "@/components/checkins/import-checkin";
import { useAppData } from "@/components/layout/app-shell";
import { useCollection } from "@/hooks/useCollection";
import { monthLabel } from "@/lib/format";
import { checkinConverter } from "@/lib/schemas";
import { cn } from "@/lib/utils";

export default function CheckinsPage(): ReactElement {
  const { household } = useAppData();
  const checkins = useCollection(household.id, "checkins", checkinConverter);
  const [month, setMonth] = useState<string | null>(null);

  const sorted = [...checkins.data].sort((a, b) => b.month.localeCompare(a.month));
  const current = sorted.find((c) => c.month === month) ?? sorted[0];

  return (
    <div className="mx-auto max-w-4xl space-y-4 sm:space-y-6">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">Check-ins</h1>
          <p className="text-sm text-muted-foreground">
            Monthly spending review and what changed in the plan.
          </p>
        </div>
        <ImportCheckin householdId={household.id} onImported={setMonth} />
      </header>

      {sorted.length > 1 && (
        <div role="group" aria-label="Month" className="flex gap-1.5 overflow-x-auto pb-1">
          {sorted.map((c) => (
            <button
              key={c.month}
              type="button"
              aria-pressed={c.month === current?.month}
              onClick={() => setMonth(c.month)}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground",
                c.month === current?.month && "border-primary/40 bg-primary/10 text-foreground",
              )}
            >
              {monthLabel(c.month)}
            </button>
          ))}
        </div>
      )}

      {checkins.error ? (
        <p role="alert" className="text-sm text-destructive">{checkins.error}</p>
      ) : checkins.loading ? null : current ? (
        <CheckinReport key={current.month} checkin={current} />
      ) : (
        <p className="rounded-2xl border bg-card py-10 text-center text-sm text-muted-foreground">
          No check-ins yet. Import a check-in file to see the month&apos;s review.
        </p>
      )}
    </div>
  );
}
