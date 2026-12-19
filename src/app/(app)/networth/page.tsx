"use client";

import { Plus } from "lucide-react";
import { useEffect, useMemo, useState, type ReactElement } from "react";
import { useAppData } from "@/components/layout/app-shell";
import { AccountSheet } from "@/components/networth/account-sheet";
import { NetWorthChart } from "@/components/networth/networth-chart";
import { DemoBankSync, PlaidConnect } from "@/components/networth/plaid-connect";
import { OwnerChip } from "@/components/owner-chip";
import { StatTile } from "@/components/stat-tile";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Button } from "@/components/ui/button";
import { useCollection } from "@/hooks/useCollection";
import { useToday } from "@/hooks/useToday";
import { writeSnapshot } from "@/lib/db";
import { demoMode } from "@/lib/firebase";
import { formatCents, formatCentsWhole } from "@/lib/money";
import { netWorthSummary } from "@/lib/net-worth";
import { snapshotConverter, type Account } from "@/lib/schemas";

const TYPE_LABEL: Record<Account["type"], string> = {
  checking: "Checking",
  savings: "Savings",
  investment: "Investment",
  property: "Property",
  credit: "Credit card",
  loan: "Loan",
  other: "Other",
};

function AccountRow({ account, onEdit }: { account: Account; onEdit: () => void }): ReactElement {
  return (
    <button
      type="button"
      onClick={onEdit}
      className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border px-4 py-3 text-left transition-colors hover:bg-secondary/40"
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{account.name}</p>
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs text-muted-foreground">{TYPE_LABEL[account.type]}</p>
          {/* On phones the chip sits under the name so the name keeps the row's width. */}
          <OwnerChip owner={account.owner} className="sm:hidden" />
        </div>
      </div>
      <OwnerChip owner={account.owner} className="hidden sm:inline-flex" />
      <p className="tnum w-28 text-right text-sm font-semibold">
        {formatCents(account.balanceCents)}
      </p>
    </button>
  );
}

export default function NetWorthPage(): ReactElement {
  const { household, debts, accounts } = useAppData();
  const snapshots = useCollection(household.id, "snapshots", snapshotConverter);
  const [editing, setEditing] = useState<Account | null>(null);
  const [open, setOpen] = useState(false);

  const {
    assetAccounts, liabilityAccounts, inactiveAccounts, planDebts,
    assets, accountLiabilities, liabilities, netWorth,
  } = netWorthSummary(accounts, debts);

  const owners = useMemo(
    () =>
      [...new Set([...debts.map((d) => d.owner), ...accounts.map((a) => a.owner)])].sort(),
    [debts, accounts],
  );

  // Update the same daily point after edits, including deletion of the last balance.
  const today = useToday();
  const [saveFailed, setSaveFailed] = useState(false);
  const shouldSave = accounts.length + debts.length > 0 || snapshots.data.some((s) => s.id === today);
  useEffect(() => {
    if (!shouldSave) return;
    let cancelled = false;
    void writeSnapshot(household.id, today, { assetsCents: assets, liabilitiesCents: liabilities })
      .then(() => { if (!cancelled) setSaveFailed(false); })
      .catch(() => { if (!cancelled) setSaveFailed(true); });
    return () => { cancelled = true; };
  }, [household.id, today, shouldSave, assets, liabilities]);

  const edit = (account: Account | null): void => {
    setEditing(account);
    setOpen(true);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Net Worth</h1>
          <p className="text-sm text-muted-foreground">
            Everything you own minus everything you owe.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {demoMode ? (
            <DemoBankSync />
          ) : (
            <PlaidConnect
              householdId={household.id}
              hasLinkedAccounts={accounts.some((a) => a.plaidItemId !== null)}
            />
          )}
          <Button onClick={() => edit(null)}>
            <Plus data-icon="inline-start" /> Add account
          </Button>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatTile
          label="Net worth"
          value={<AnimatedNumber value={netWorth} format={formatCentsWhole} />}
          hint="assets minus liabilities"
          hero={netWorth >= 0}
        />
        <StatTile
          label="Assets"
          value={<AnimatedNumber value={assets} format={formatCentsWhole} />}
          hint={`${assetAccounts.length} account${assetAccounts.length === 1 ? "" : "s"}`}
        />
        <StatTile
          label="Liabilities"
          value={<AnimatedNumber value={liabilities} format={formatCentsWhole} />}
          hint={
            [
              planDebts.length > 0 &&
                `${planDebts.length} debt${planDebts.length === 1 ? "" : "s"} from your plan`,
              liabilityAccounts.length > 0 &&
                `${liabilityAccounts.length} account${liabilityAccounts.length === 1 ? "" : "s"}`,
            ]
              .filter(Boolean)
              .join(" and ") || "nothing owed"
          }
        />
      </div>

      <section className="rounded-2xl border bg-card p-6">
        <h2 className="text-sm font-medium">Over time</h2>
        <p className="text-xs text-muted-foreground">One snapshot per day, taken when you visit.</p>
        <div className="mt-4">
          {saveFailed && (
            <p role="alert" className="text-sm text-destructive">
              Couldn&apos;t save today&apos;s snapshot. Reload to try again.
            </p>
          )}
          {snapshots.error ? (
            <p role="alert" className="text-sm text-destructive">{snapshots.error}</p>
          ) : snapshots.loading ? (
            <p role="status" className="text-sm text-muted-foreground">Loading history…</p>
          ) : (
            <NetWorthChart snapshots={snapshots.data} currentCents={netWorth} />
          )}
        </div>
      </section>

      {accounts.length === 0 ? (
        <div className="rounded-2xl border border-dashed p-10 text-center">
          <p className="text-sm text-muted-foreground">
            Add your checking, savings, investments and property to see your full picture.
          </p>
          <Button className="mt-4" onClick={() => edit(null)}>
            <Plus data-icon="inline-start" /> Add account
          </Button>
        </div>
      ) : (
        <>
          {assetAccounts.length > 0 && (
            <section className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <p className="text-[13px] font-medium text-muted-foreground">What you own</p>
                <span className="tnum text-xs text-muted-foreground">{formatCents(assets)}</span>
              </div>
              {assetAccounts.map((account) => (
                <AccountRow key={account.id} account={account} onEdit={() => edit(account)} />
              ))}
            </section>
          )}

          {liabilityAccounts.length > 0 && (
            <section className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <p className="text-[13px] font-medium text-muted-foreground">Liability accounts</p>
                <span className="tnum text-xs text-muted-foreground">
                  {formatCents(accountLiabilities)}
                </span>
              </div>
              <p className="px-1 text-xs text-muted-foreground">
                Linked debts count once. If you entered a card or loan manually under Debts,
                avoid adding it again here.
              </p>
              {liabilityAccounts.map((account) => (
                <AccountRow key={account.id} account={account} onEdit={() => edit(account)} />
              ))}
            </section>
          )}

          {inactiveAccounts.length > 0 && (
            <section className="space-y-2">
              <p className="px-1 text-[13px] font-medium text-muted-foreground">Inactive</p>
              {inactiveAccounts.map((account) => (
                <AccountRow key={account.id} account={account} onEdit={() => edit(account)} />
              ))}
            </section>
          )}
        </>
      )}

      <AccountSheet
        householdId={household.id}
        owners={owners}
        account={editing}
        open={open}
        onClose={() => setOpen(false)}
      />
    </div>
  );
}
