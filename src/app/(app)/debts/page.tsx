"use client";

import { Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { DebtSheet } from "@/components/debts/debt-sheet";
import { PayoffOrder } from "@/components/debts/payoff-order";
import { useAppData } from "@/components/layout/app-shell";
import { OwnerChip } from "@/components/owner-chip";
import { Button } from "@/components/ui/button";
import { CollapsibleSection } from "@/components/ui/collapsible-section";
import { useForecast } from "@/hooks/useForecast";
import { monthLabel } from "@/lib/format";
import { formatCents, formatCentsWhole } from "@/lib/money";
import type { Debt } from "@/lib/schemas";
import { cn } from "@/lib/utils";

function UtilizationBar({ balance, limit }: { balance: number; limit: number }) {
  if (limit <= 0) return null;
  const ratio = Math.min(balance / limit, 1);
  return (
    <div className="w-28">
      <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
        <div
          className={cn("h-full rounded-full", ratio >= 0.9 ? "bg-status-crit" : "bg-primary")}
          style={{ width: `${Math.max(ratio * 100, 2)}%` }}
        />
      </div>
      <p className="tnum mt-1 text-[11px] text-muted-foreground">
        {Math.round(ratio * 100)}% of {formatCentsWhole(limit)}
      </p>
    </div>
  );
}

function PromoChip({ debt }: { debt: Debt }) {
  const { result } = useForecast();
  if (debt.kind !== "card" || debt.balanceCents === 0) return null;
  if (!debt.promoEndMonth) {
    return <span className="text-xs text-muted-foreground">No 0% promo</span>;
  }
  const summary = result.cards.find((c) => c.cardId === debt.id);
  const alert = result.alerts.find(
    (a) => a.type !== "negative-cash-flow" && a.cardId === debt.id,
  );
  const onTrack = summary?.paidBeforePromoEnd !== false;
  const required =
    alert && alert.type !== "negative-cash-flow" ? alert.requiredPaymentCents : null;
  return (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 text-[11px] font-medium",
        onTrack ? "bg-status-good/10 text-status-good" : "bg-status-crit/10 text-status-crit",
      )}
    >
      0% ends {monthLabel(debt.promoEndMonth)} ·{" "}
      {onTrack ? "on track" : required !== null ? `needs ${formatCents(required)}/mo` : "off track"}
    </span>
  );
}

function LotStrip({ debt }: { debt: Debt }) {
  const { result } = useForecast();
  const lots = debt.lots ?? [];
  if (debt.kind !== "card" || lots.length === 0) return null;
  const summary = result.cards.find((c) => c.cardId === debt.id);
  return (
    <div className="flex w-full flex-wrap gap-1.5">
      {lots.map((lot) => {
        const status = summary?.lots?.find((l) => l.lotId === lot.id)?.paidBeforePromoEnd ?? null;
        const alert = result.alerts.find(
          (a) => a.type === "promo-miss" && a.cardId === debt.id && a.lotId === lot.id,
        );
        const required =
          alert && alert.type === "promo-miss" ? alert.requiredPaymentCents : null;
        return (
          <span
            key={lot.id}
            className={cn(
              "tnum rounded-full px-2 py-0.5 text-[11px] font-medium",
              status === true && "bg-status-good/10 text-status-good",
              status === false && "bg-status-crit/10 text-status-crit",
              status === null && "bg-secondary text-muted-foreground",
            )}
          >
            {lot.label}
            {lot.promoEndMonth ? ` · 0% ends ${monthLabel(lot.promoEndMonth)}` : ""}
            {status === false && required !== null
              ? ` · needs ${formatCents(required)}/mo`
              : ""}
          </span>
        );
      })}
    </div>
  );
}

function DebtRow({ debt, onEdit }: { debt: Debt; onEdit: () => void }) {
  return (
    <button
      type="button"
      onClick={onEdit}
      className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border px-4 py-3 text-left transition-colors hover:bg-secondary/40"
    >
      <div className="min-w-0 basis-full sm:flex-1">
        <p className="truncate text-sm font-medium">{debt.name}</p>
        <p className="text-xs text-muted-foreground">
          {debt.paymentCents > 0 ? `${formatCents(debt.paymentCents)}/mo` : "no payment set"}
          {debt.dueDay ? ` · due day ${debt.dueDay}` : ""}
          {debt.kind === "loan" && debt.startMonth ? ` · from ${monthLabel(debt.startMonth)}` : ""}
          {debt.kind === "loan" && debt.endMonth ? ` · ends ${monthLabel(debt.endMonth)}` : ""}
          {debt.apr !== null ? ` · ${debt.apr}% APR` : ""}
        </p>
      </div>
      <PromoChip debt={debt} />
      <UtilizationBar balance={debt.balanceCents} limit={debt.limitCents} />
      <p className="tnum ml-auto w-24 text-right text-sm font-semibold">
        {formatCents(debt.balanceCents)}
      </p>
      <LotStrip debt={debt} />
    </button>
  );
}

export default function DebtsPage() {
  const { household, debts, tags } = useAppData();
  const [editing, setEditing] = useState<Debt | null>(null);
  const [open, setOpen] = useState(false);

  const owners = useMemo(() => [...new Set(debts.map((d) => d.owner))].sort(), [debts]);
  const paidFromOptions = useMemo(
    () =>
      [...new Set(debts.flatMap((d) => (d.paidFrom ? [d.paidFrom] : [])))].sort(),
    [debts],
  );
  const cards = useMemo(() => debts.filter((d) => d.kind === "card" && d.active), [debts]);
  const activeCards = useMemo(() => cards.filter((c) => c.balanceCents > 0), [cards]);
  const paidOff = cards.filter((c) => c.balanceCents === 0);
  const loans = debts.filter((d) => d.kind === "loan" && d.active);
  const inactive = debts.filter((d) => !d.active);

  const totalBalance = activeCards.reduce((s, c) => s + c.balanceCents, 0);
  const totalPayment = cards.reduce((s, c) => s + c.paymentCents, 0);

  const byOwner = useMemo(() => {
    const groups = new Map<string, Debt[]>();
    for (const card of activeCards) {
      groups.set(card.owner, [...(groups.get(card.owner) ?? []), card]);
    }
    return [...groups.entries()]
      .map(([owner, list]) => ({
        owner,
        list: [...list].sort((a, b) => b.balanceCents - a.balanceCents),
        subtotal: list.reduce((s, c) => s + c.balanceCents, 0),
      }))
      .sort((a, b) => b.subtotal - a.subtotal);
  }, [activeCards]);

  const edit = (debt: Debt) => {
    setEditing(debt);
    setOpen(true);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Debts</h1>
          <p className="text-sm text-muted-foreground">
            <span className="tnum">{formatCentsWhole(totalBalance)}</span> across{" "}
            {activeCards.length} cards · <span className="tnum">{formatCents(totalPayment)}</span>
            /mo committed
          </p>
        </div>
        <Button
          onClick={() => {
            setEditing(null);
            setOpen(true);
          }}
        >
          <Plus data-icon="inline-start" /> Add debt
        </Button>
      </header>

      <PayoffOrder />

      {byOwner.map(({ owner, list, subtotal }) => (
        <CollapsibleSection
          key={owner}
          storageKey={`debts-owner-${owner}`}
          title={<OwnerChip owner={owner} />}
          right={
            <span className="tnum text-xs text-muted-foreground">
              {list.length} card{list.length > 1 ? "s" : ""} · {formatCents(subtotal)}
            </span>
          }
        >
          <div className="space-y-2 pt-2">
            {list.map((debt) => (
              <DebtRow key={debt.id} debt={debt} onEdit={() => edit(debt)} />
            ))}
          </div>
        </CollapsibleSection>
      ))}

      {activeCards.length === 0 && (
        <div className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          No cards yet — add your first 0% APR card to start the payoff plan.
        </div>
      )}

      {paidOff.length > 0 && (
        <CollapsibleSection
          storageKey="debts-paidoff"
          defaultOpen={false}
          title={
            <p className="text-[13px] font-medium text-muted-foreground">
              Paid off — payment freed
            </p>
          }
        >
          <div className="space-y-2 pt-2">
            {paidOff.map((debt) => (
              <button
                key={debt.id}
                type="button"
                onClick={() => edit(debt)}
                className="flex w-full items-center gap-4 rounded-xl border border-dashed px-4 py-2.5 text-left opacity-70 transition-opacity hover:opacity-100"
              >
                <span className="min-w-0 flex-1 truncate text-sm">{debt.name}</span>
                <OwnerChip owner={debt.owner} />
                {debt.paymentCents > 0 && (
                  <span className="tnum text-xs font-medium text-primary">
                    +{formatCents(debt.paymentCents)}/mo freed
                  </span>
                )}
              </button>
            ))}
          </div>
        </CollapsibleSection>
      )}

      {loans.length > 0 && (
        <CollapsibleSection
          storageKey="debts-loans"
          title={
            <p className="text-[13px] font-medium text-muted-foreground">
              Loans & fixed liabilities
            </p>
          }
        >
          <div className="space-y-2 pt-2">
            {loans.map((debt) => (
              <DebtRow key={debt.id} debt={debt} onEdit={() => edit(debt)} />
            ))}
          </div>
        </CollapsibleSection>
      )}

      {inactive.length > 0 && (
        <CollapsibleSection
          storageKey="debts-inactive"
          defaultOpen={false}
          title={<p className="text-[13px] font-medium text-muted-foreground">Inactive</p>}
        >
          <div className="space-y-2 pt-2">
            {inactive.map((debt) => (
              <DebtRow key={debt.id} debt={debt} onEdit={() => edit(debt)} />
            ))}
          </div>
        </CollapsibleSection>
      )}

      <DebtSheet
        householdId={household.id}
        owners={owners}
        paidFromOptions={paidFromOptions}
        tags={tags}
        debt={editing}
        open={open}
        onClose={() => setOpen(false)}
      />
    </div>
  );
}
