"use client";

import { useEffect, useState } from "react";
import { useAppData } from "@/components/layout/app-shell";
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
import { addItem, deleteItem, updateItem } from "@/lib/db";
import { isValidIsoDate } from "@/engine";
import { parseDollarsToCents } from "@/lib/money";
import type { Expense, Income } from "@/lib/schemas";

const SELECT_CLASS =
  "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

export type Entry =
  | { type: "income"; item: Income | null }
  | { type: "expense"; item: Expense | null };

export function EntrySheet({
  householdId,
  categories,
  paidFromOptions,
  entry,
  open,
  onClose,
}: {
  householdId: string;
  categories: string[];
  paidFromOptions: string[];
  entry: Entry;
  open: boolean;
  onClose: () => void;
}) {
  const { accounts } = useAppData();
  const cashAccounts = accounts.filter(
    (a) => a.active && (a.type === "checking" || a.type === "savings"),
  );
  const isExpense = entry.type === "expense";
  const item = entry.item;
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("other");
  const [paidFrom, setPaidFrom] = useState("");
  const [dueDay, setDueDay] = useState("");
  const [accountId, setAccountId] = useState("");
  const [nextDate, setNextDate] = useState("");
  const [nextAmount, setNextAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(item?.name ?? "");
    setAmount(item ? (item.amountCents / 100).toFixed(2) : "");
    setCategory(item && "category" in item ? item.category : "other");
    setPaidFrom(item && "paidFrom" in item ? (item.paidFrom ?? "") : "");
    setDueDay(item?.dueDay?.toString() ?? "");
    setAccountId(
      (entry.type === "income"
        ? entry.item?.depositAccountId
        : entry.item?.payFromAccountId) ?? "",
    );
    const nextDue = item && "nextDue" in item ? item.nextDue : null;
    setNextDate(nextDue?.date ?? "");
    setNextAmount(nextDue ? (nextDue.amountCents / 100).toFixed(2) : "");
    setError(null);
    setConfirmDelete(false);
  }, [open, item]);

  const collection = isExpense ? ("expenses" as const) : ("incomes" as const);

  const submit = async () => {
    const amountCents = parseDollarsToCents(amount || "");
    if (!name.trim()) return setError("Name is required");
    if (amountCents === null) return setError("Amount must look like 1234.56");
    const due = dueDay ? Number(dueDay) : null;
    if (due !== null && (!Number.isInteger(due) || due < 1 || due > 31)) {
      return setError("Due day must be 1–31");
    }
    const nextAmountCents = nextAmount.trim() ? parseDollarsToCents(nextAmount) : null;
    if (nextAmount.trim() && nextAmountCents === null) {
      return setError("Next deposit amount must look like 1234.56");
    }
    if (!isExpense) {
      if ((nextDate === "") !== (nextAmountCents === null)) {
        return setError("Enter both a date and an amount for the next deposit, or clear both");
      }
      if (nextDate !== "" && !isValidIsoDate(nextDate)) {
        return setError("Next deposit date isn't a valid date");
      }
    }
    setBusy(true);
    setError(null);
    const data = isExpense
      ? {
          name: name.trim(),
          amountCents,
          category: category.trim().toLowerCase() || "other",
          paidFrom: paidFrom.trim() ? paidFrom.trim() : null,
          dueDay: due,
          payFromAccountId: accountId || null,
        }
      : {
          name: name.trim(),
          amountCents,
          dueDay: due,
          depositAccountId: accountId || null,
          nextDue:
            nextDate && nextAmountCents !== null
              ? { date: nextDate, amountCents: nextAmountCents }
              : null,
        };
    try {
      if (item) await updateItem(householdId, collection, item.id, data);
      else await addItem(householdId, collection, data);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!item) return;
    setBusy(true);
    try {
      await deleteItem(householdId, collection, item.id);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent className="flex w-full flex-col gap-0 sm:max-w-md">
        <SheetHeader>
          <SheetTitle>
            {item ? `Edit ${item.name}` : isExpense ? "Add expense" : "Add income"}
          </SheetTitle>
          <SheetDescription>
            {isExpense ? "A recurring monthly expense." : "A recurring monthly income."}
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-1 flex-col gap-4 px-4 py-2">
          <div className="grid gap-1.5">
            <Label htmlFor="entry-name">Name</Label>
            <Input
              id="entry-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={isExpense ? "Electric" : "Household income"}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="entry-amount">Amount $/mo</Label>
            <Input
              id="entry-amount"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="100.00"
            />
          </div>
          {isExpense && (
            <>
              <div className="grid gap-1.5">
                <Label htmlFor="entry-category">Category</Label>
                <Input
                  id="entry-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  list="expense-categories"
                />
                <datalist id="expense-categories">
                  {categories.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="entry-paidfrom">Paid from</Label>
                <Input
                  id="entry-paidfrom"
                  value={paidFrom}
                  onChange={(e) => setPaidFrom(e.target.value)}
                  placeholder="my · joint · any account name"
                  list="entry-paidfrom-options"
                />
                <datalist id="entry-paidfrom-options">
                  {paidFromOptions.map((o) => (
                    <option key={o} value={o} />
                  ))}
                </datalist>
                <p className="text-xs text-muted-foreground">
                  Type &quot;card&quot; for expenses charged to a credit card — they&apos;re
                  excluded from cash flow so nothing is double-counted.
                </p>
              </div>
            </>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="entry-due">Due day (optional)</Label>
            <Input
              id="entry-due"
              inputMode="numeric"
              value={dueDay}
              onChange={(e) => setDueDay(e.target.value)}
              placeholder="1"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="entry-account">
              {isExpense ? "Account it's paid from" : "Deposited to"}
            </Label>
            <select
              id="entry-account"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className={SELECT_CLASS}
            >
              <option value="">Not set</option>
              {cashAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          {!isExpense && (
            <div className="grid gap-1.5">
              <Label>Next deposit (optional)</Label>
              <div className="grid grid-cols-2 gap-3">
                <Input
                  aria-label="Next deposit date"
                  type="date"
                  max="9999-12-31"
                  value={nextDate}
                  onChange={(e) => setNextDate(e.target.value)}
                />
                <Input
                  aria-label="Next deposit amount $"
                  inputMode="decimal"
                  value={nextAmount}
                  onChange={(e) => setNextAmount(e.target.value)}
                  placeholder="1500.00"
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Only if the next deposit differs from the usual amount or day.
              </p>
            </div>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>

        <SheetFooter>
          {item && (
            <Button variant="destructive" disabled={busy} onClick={() => setConfirmDelete(true)}>
              Delete
            </Button>
          )}
          <Button disabled={busy} onClick={() => void submit()}>
            {busy ? "Saving…" : item ? "Save changes" : "Add"}
          </Button>
        </SheetFooter>

        <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
          <DialogContent>
            <DialogTitle>Delete {item?.name}?</DialogTitle>
            <DialogDescription>This removes it from your plan. There is no undo.</DialogDescription>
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
      </SheetContent>
    </Sheet>
  );
}
