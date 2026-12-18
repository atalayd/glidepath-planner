"use client";

import { Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { useAppData } from "@/components/layout/app-shell";
import { AccountSheet } from "@/components/networth/account-sheet";
import { NetWorthChart } from "@/components/networth/networth-chart";
import { PlaidConnect } from "@/components/networth/plaid-connect";
import { OwnerChip } from "@/components/owner-chip";
import { StatTile } from "@/components/stat-tile";
import { Button } from "@/components/ui/button";
import { useCollection } from "@/hooks/useCollection";
import { writeSnapshot } from "@/lib/db";
import { formatCents, formatCentsWhole } from "@/lib/money";
import { snapshotConverter, type Account } from "@/lib/schemas";

const ASSET_TYPES = new Set<Account["type"]>([
  "checking",
  "savings",
  "investment",
  "property",
  "other",
]);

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
        <p className="text-xs text-muted-foreground">{TYPE_LABEL[account.type]}</p>
      </div>
      <OwnerChip owner={account.owner} />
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

  const activeAccounts = accounts.filter((a) => a.active);
  const assetAccounts = activeAccounts
    .filter((a) => ASSET_TYPES.has(a.type))
    .sort((a, b) => b.balanceCents - a.balanceCents);
  const liabilityAccounts = activeAccounts
    .filter((a) => !ASSET_TYPES.has(a.type))
    .sort((a, b) => b.balanceCents - a.balanceCents);
  const inactiveAccounts = accounts.filter((a) => !a.active);
  const activeDebts = debts.filter((d) => d.active);

  const assets = assetAccounts.reduce((s, a) => s + a.balanceCents, 0);
  const accountLiabilities = liabilityAccounts.reduce((s, a) => s + a.balanceCents, 0);
  const debtLiabilities = activeDebts.reduce((s, d) => s + d.balanceCents, 0);
  const liabilities = accountLiabilities + debtLiabilities;
  const netWorth = assets - liabilities;

  const owners = useMemo(
    () =>
      [...new Set([...debts.map((d) => d.owner), ...accounts.map((a) => a.owner)])].sort(),
    [debts, accounts],
  );

  // Upsert today's snapshot at most once per mount; setDoc keeps repeat visits idempotent.
  const wrote = useRef(false);
  useEffect(() => {
    if (wrote.current || accounts.length + debts.length === 0) return;
    wrote.current = true;
    const now = new Date();
    const dayId = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
      now.getDate(),
    ).padStart(2, "0")}`;
    void writeSnapshot(household.id, dayId, { assetsCents: assets, liabilitiesCents: liabilities });
  }, [household.id, accounts.length, debts.length, assets, liabilities]);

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
          <PlaidConnect
            householdId={household.id}
            hasLinkedAccounts={accounts.some((a) => a.plaidItemId !== null)}
          />
          <Button onClick={() => edit(null)}>
            <Plus data-icon="inline-start" /> Add account
          </Button>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatTile
          label="Net worth"
          value={formatCentsWhole(netWorth)}
          hint="assets minus liabilities"
          hero={netWorth >= 0}
        />
        <StatTile
          label="Assets"
          value={formatCentsWhole(assets)}
          hint={`${assetAccounts.length} account${assetAccounts.length === 1 ? "" : "s"}`}
        />
        <StatTile
          label="Liabilities"
          value={formatCentsWhole(liabilities)}
          hint={`${liabilityAccounts.length} account${
            liabilityAccounts.length === 1 ? "" : "s"
          } + ${activeDebts.length} debt${activeDebts.length === 1 ? "" : "s"} from your plan`}
        />
      </div>

      <section className="rounded-2xl border bg-card p-6">
        <h2 className="text-sm font-medium">Over time</h2>
        <p className="text-xs text-muted-foreground">One snapshot per day, taken when you visit.</p>
        <div className="mt-4">
          {!snapshots.loading && (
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
                <p className="text-[13px] font-medium text-muted-foreground">What you owe</p>
                <span className="tnum text-xs text-muted-foreground">
                  {formatCents(accountLiabilities)}
                </span>
              </div>
              <p className="px-1 text-xs text-muted-foreground">
                Cards and loans tracked in Debts are counted automatically — don&apos;t add them
                twice.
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
