"use client";

import { useState, type ReactElement } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { addItem, deleteItem, updateItem } from "@/lib/db";
import { isValidIsoDate } from "@/engine";
import { formatCents, parseDollarsToCents } from "@/lib/money";
import type { Account } from "@/lib/schemas";
import { currentIsoDate } from "@/lib/toSchedule";

type AccountType = Account["type"];

/** Like parseDollarsToCents, but accepts a leading minus for overdrawn balances. */
function parseSignedDollarsToCents(input: string): number | null {
  const trimmed = input.trim();
  if (!trimmed.startsWith("-")) return parseDollarsToCents(trimmed);
  const cents = parseDollarsToCents(trimmed.slice(1));
  // "-0" must not become -0, which Intl formats as "-$0.00".
  return cents === null || cents === 0 ? cents : -cents;
}

const TYPE_OPTIONS: [AccountType, string][] = [
  ["checking", "Checking"],
  ["savings", "Savings"],
  ["investment", "Investment"],
  ["property", "Property"],
  ["credit", "Credit card"],
  ["loan", "Loan"],
  ["other", "Other"],
];

type AccountFormProps = {
  householdId: string;
  owners: string[];
  /** null = create */
  account: Account | null;
  onClose: () => void;
};

export function AccountSheet({ open, ...props }: AccountFormProps & { open: boolean }): ReactElement {
  return (
    <Sheet open={open} onOpenChange={(next) => !next && props.onClose()}>
      <SheetContent className="flex w-full flex-col gap-0 sm:max-w-md">
        <AccountForm key={props.account?.id} {...props} />
      </SheetContent>
    </Sheet>
  );
}

function AccountForm({ householdId, owners, account, onClose }: AccountFormProps): ReactElement {
  const [name, setName] = useState(account?.name ?? "");
  const [type, setType] = useState<AccountType>(account?.type ?? "checking");
  const [owner, setOwner] = useState(account?.owner ?? owners[0] ?? "");
  const [balance, setBalance] = useState(account ? (account.balanceCents / 100).toFixed(2) : "");
  const [balanceAsOf, setBalanceAsOf] = useState(() => account?.balanceAsOf ?? currentIsoDate());
  const [asOfTouched, setAsOfTouched] = useState(false);
  const [active, setActive] = useState(account?.active ?? true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const isLiability = type === "credit" || type === "loan";

  const submit = async (): Promise<void> => {
    const balanceCents = parseSignedDollarsToCents(balance || "0");
    const today = currentIsoDate();
    const missing = [!name.trim() && "a name", !owner.trim() && "an owner"].filter(Boolean);
    if (missing.length) return setError(`Add ${missing.join(" and ")}.`);
    if (balanceCents === null) return setError("Balance must be a number like 1234.56 or -123.45.");
    const balanceChanged = account !== null && balanceCents !== account.balanceCents;
    const asOf =
      balanceChanged && !asOfTouched ? today : balanceAsOf || today;
    if (!isValidIsoDate(asOf)) return setError("Balance as-of date isn't a valid date.");
    if (asOf > today) return setError("Balance as-of date can't be in the future.");
    setBusy(true);
    setError(null);
    try {
      if (account) {
        await updateItem(householdId, "accounts", account.id, {
          name: name.trim(),
          type,
          owner: owner.trim(),
          balanceCents,
          balanceAsOf: asOf,
          active,
        });
      } else {
        await addItem(householdId, "accounts", {
          name: name.trim(),
          type,
          owner: owner.trim(),
          balanceCents,
          plaidItemId: null,
          plaidAccountId: null,
          balanceAsOf: asOf,
          active: true,
        });
      }
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (): Promise<void> => {
    if (!account) return;
    setBusy(true);
    try {
      await deleteItem(householdId, "accounts", account.id);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
        <SheetHeader>
          <SheetTitle>{account ? `Edit ${account.name}` : "Add account"}</SheetTitle>
          <SheetDescription>
            {isLiability
              ? "A balance you owe. It counts against your net worth."
              : "Something you own. It counts toward your net worth."}
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-1 flex-col gap-4 px-4 py-2">
          <div className="grid gap-1.5">
            <Label htmlFor="account-name">Name</Label>
            <Input
              id="account-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Main checking"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="account-type">Type</Label>
              <select
                id="account-type"
                value={type}
                onChange={(e) => setType(e.target.value as AccountType)}
                className="h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
              >
                {TYPE_OPTIONS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="account-owner">Owner</Label>
              <Input
                id="account-owner"
                value={owner}
                onChange={(e) => setOwner(e.target.value)}
                placeholder="Your name"
                list="account-owners"
              />
              <datalist id="account-owners">
                {owners.map((o) => (
                  <option key={o} value={o} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="account-balance">Balance $</Label>
            <Input
              id="account-balance"
              inputMode="decimal"
              value={balance}
              onChange={(e) => setBalance(e.target.value)}
              placeholder="12500.00"
            />
            {isLiability && (
              <p className="text-xs text-muted-foreground">
                Enter what&apos;s owed as a positive amount.
              </p>
            )}
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="account-asof">Balance as of</Label>
            <Input
              id="account-asof"
              type="date"
              max={currentIsoDate()}
              value={balanceAsOf}
              onChange={(e) => {
                setBalanceAsOf(e.target.value);
                setAsOfTouched(true);
              }}
            />
          </div>

          {account && (
            <div className="flex items-center justify-between rounded-lg border px-3 py-2.5">
              <div>
                <Label htmlFor="account-active">Active</Label>
                <p className="text-xs text-muted-foreground">
                  inactive accounts are excluded from net worth
                </p>
              </div>
              <Switch
                id="account-active"
                checked={active}
                onCheckedChange={(v) => setActive(v)}
              />
            </div>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>

        <SheetFooter>
          {account && (
            <Button variant="destructive" disabled={busy} onClick={() => setConfirmDelete(true)}>
              Delete
            </Button>
          )}
          <Button disabled={busy} onClick={() => void submit()}>
            {busy ? "Saving…" : account ? "Save changes" : "Add account"}
          </Button>
        </SheetFooter>

        <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
          <DialogContent>
            <DialogTitle>Delete {account?.name}?</DialogTitle>
            <DialogDescription>
              This removes the account
              {account ? ` (${formatCents(account.balanceCents)})` : ""} from your net worth.
              There is no undo.
            </DialogDescription>
            <DialogFooter>
              <Button variant="outline" onClick={() => setConfirmDelete(false)}>
                Keep it
              </Button>
              <Button variant="destructive" disabled={busy} onClick={() => void remove()}>
                Delete
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
    </>
  );
}
