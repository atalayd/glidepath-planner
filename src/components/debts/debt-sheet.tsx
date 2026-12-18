"use client";

import { Plus, X } from "lucide-react";
import { useState } from "react";
import { useAppData } from "@/components/layout/app-shell";
import { TagPicker } from "@/components/tags/tag-picker";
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
import type { Debt, Lot, Tag } from "@/lib/schemas";

type LotDraft = {
  id: string;
  label: string;
  principal: string;
  /** "" = null */
  promoStartMonth: string;
  promoEndMonth: string;
  deferredInterest: boolean;
  tagIds: string[];
};

type Draft = {
  name: string;
  owner: string;
  kind: "card" | "loan";
  balance: string;
  limit: string;
  payment: string;
  promoStartMonth: string;
  promoEndMonth: string;
  lots: LotDraft[];
  startMonth: string;
  endMonth: string;
  apr: string;
  dueDay: string;
  paidFrom: string;
  payFromAccountId: string;
  /** "" = not set */
  nextDueDate: string;
  nextDueAmount: string;
  typicalStatement: string;
  active: boolean;
};

const SELECT_CLASS =
  "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

const EMPTY: Draft = {
  name: "",
  owner: "",
  kind: "card",
  balance: "",
  limit: "",
  payment: "",
  promoStartMonth: "",
  promoEndMonth: "",
  lots: [],
  startMonth: "",
  endMonth: "",
  apr: "",
  dueDay: "",
  paidFrom: "",
  payFromAccountId: "",
  nextDueDate: "",
  nextDueAmount: "",
  typicalStatement: "",
  active: true,
};

/**
 * Live view of how the lots divide the card balance as amounts are typed —
 * the total stays authoritative; whatever isn't assigned to a lot is the
 * "everything else" remainder the engine treats as the card-level promo.
 */
function LotSplitSummary({ draft }: { draft: Draft }) {
  const balanceCents = parseDollarsToCents(draft.balance || "0") ?? 0;
  const lotTotalCents = draft.lots.reduce(
    (sum, lot) => sum + (parseDollarsToCents(lot.principal) ?? 0),
    0,
  );
  const remainderCents = balanceCents - lotTotalCents;
  const over = remainderCents < 0;

  return (
    <div className="space-y-1 rounded-md bg-secondary/50 px-2.5 py-2 text-xs">
      <div className="flex items-baseline justify-between">
        <span className="text-muted-foreground">Lots</span>
        <span className="tnum font-medium">{formatCents(lotTotalCents)}</span>
      </div>
      <div className="flex items-baseline justify-between">
        <span className="text-muted-foreground">Everything else</span>
        <span className={`tnum font-medium ${over ? "text-destructive" : ""}`}>
          {formatCents(remainderCents)}
        </span>
      </div>
      <div className="flex items-baseline justify-between border-t pt-1">
        <span className="text-muted-foreground">Card balance</span>
        <span className="tnum font-medium">{formatCents(balanceCents)}</span>
      </div>
      {over && (
        <p className="text-destructive">The purchases add up to more than the balance. Lower one of them.</p>
      )}
    </div>
  );
}

function toDraft(debt: Debt): Draft {
  return {
    name: debt.name,
    owner: debt.owner,
    kind: debt.kind,
    balance: (debt.balanceCents / 100).toFixed(2),
    limit: debt.limitCents > 0 ? (debt.limitCents / 100).toFixed(2) : "",
    payment: (debt.paymentCents / 100).toFixed(2),
    promoStartMonth: debt.promoStartMonth ?? "",
    promoEndMonth: debt.promoEndMonth ?? "",
    lots: (debt.lots ?? []).map((lot) => ({
      id: lot.id,
      label: lot.label,
      principal: (lot.principalCents / 100).toFixed(2),
      promoStartMonth: lot.promoStartMonth ?? "",
      promoEndMonth: lot.promoEndMonth ?? "",
      deferredInterest: lot.deferredInterest,
      tagIds: lot.tagIds,
    })),
    startMonth: debt.startMonth ?? "",
    endMonth: debt.endMonth ?? "",
    apr: debt.apr !== null ? String(debt.apr) : "",
    dueDay: debt.dueDay?.toString() ?? "",
    paidFrom: debt.paidFrom ?? "",
    payFromAccountId: debt.payFromAccountId ?? "",
    nextDueDate: debt.nextDue?.date ?? "",
    nextDueAmount: debt.nextDue ? (debt.nextDue.amountCents / 100).toFixed(2) : "",
    typicalStatement:
      debt.typicalStatementCents != null ? (debt.typicalStatementCents / 100).toFixed(2) : "",
    active: debt.active,
  };
}

type DebtFormProps = {
  householdId: string;
  owners: string[];
  paidFromOptions: string[];
  tags: Tag[];
  /** null = create */
  debt: Debt | null;
  onClose: () => void;
};

export function DebtSheet({ open, ...props }: DebtFormProps & { open: boolean }) {
  return (
    <Sheet open={open} onOpenChange={(next) => !next && props.onClose()}>
      <SheetContent className="flex w-full flex-col gap-0 overflow-y-auto sm:max-w-md">
        <DebtForm key={props.debt?.id} {...props} />
      </SheetContent>
    </Sheet>
  );
}

function DebtForm({ householdId, owners, paidFromOptions, tags, debt, onClose }: DebtFormProps) {
  const { accounts } = useAppData();
  const payFromAccounts = accounts.filter(
    (a) => a.active && (a.type === "checking" || a.type === "savings"),
  );
  const [draft, setDraft] = useState<Draft>(() => debt ? toDraft(debt) : EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  const setLot = (id: string, patch: Partial<LotDraft>) =>
    setDraft((d) => ({
      ...d,
      lots: d.lots.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    }));

  const addLot = () =>
    setDraft((d) => ({
      ...d,
      lots: [
        ...d.lots,
        {
          id: crypto.randomUUID(),
          label: "",
          principal: "",
          promoStartMonth: "",
          promoEndMonth: "",
          deferredInterest: true,
          tagIds: [],
        },
      ],
    }));

  const removeLot = (id: string) =>
    setDraft((d) => ({ ...d, lots: d.lots.filter((l) => l.id !== id) }));

  const submit = async () => {
    const balanceCents = parseDollarsToCents(draft.balance || "0");
    const paymentCents = parseDollarsToCents(draft.payment || "0");
    const limitCents = draft.limit ? parseDollarsToCents(draft.limit) : 0;
    if (!draft.name.trim()) return setError("Name is required");
    if (!draft.owner.trim()) return setError("Owner is required");
    if (balanceCents === null) return setError("Balance must be an amount like 1234.56");
    if (paymentCents === null) return setError("Payment must be an amount like 125.00");
    if (limitCents === null) return setError("Limit must be an amount like 10000");
    const dueDay = draft.dueDay ? Number(draft.dueDay) : null;
    if (dueDay !== null && (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31)) {
      return setError("Due day must be between 1 and 31.");
    }
    const apr = draft.apr.trim() ? Number(draft.apr) : null;
    if (apr !== null && (!Number.isFinite(apr) || apr < 0 || apr > 100)) {
      return setError("APR must be a percentage between 0 and 100");
    }
    if (
      draft.kind === "loan" &&
      draft.startMonth &&
      draft.endMonth &&
      draft.endMonth < draft.startMonth
    ) {
      return setError("Last payment can't be before the first payment");
    }

    const nextDueAmountCents = draft.nextDueAmount.trim()
      ? parseDollarsToCents(draft.nextDueAmount)
      : null;
    if (draft.nextDueAmount.trim() && nextDueAmountCents === null) {
      return setError("Next payment amount must be an amount like 125.00");
    }
    if ((draft.nextDueDate === "") !== (nextDueAmountCents === null)) {
      return setError("Enter both a date and an amount for the next payment, or clear both");
    }
    if (draft.nextDueDate !== "" && !isValidIsoDate(draft.nextDueDate)) {
      return setError("Next payment date isn't a valid date");
    }
    const typicalStatementCents = draft.typicalStatement.trim()
      ? parseDollarsToCents(draft.typicalStatement)
      : null;
    if (draft.typicalStatement.trim() && typicalStatementCents === null) {
      return setError("Typical statement must be an amount like 450.00");
    }

    const lots: Lot[] = [];
    if (draft.kind === "card") {
      for (const lot of draft.lots) {
        const label = lot.label.trim();
        const principalCents = parseDollarsToCents(lot.principal);
        if (!label) return setError("Every lot needs a label");
        if (principalCents === null) {
          return setError(`Lot "${label}" needs a principal like 1234.56`);
        }
        lots.push({
          id: lot.id,
          label,
          principalCents,
          promoStartMonth: lot.promoStartMonth || null,
          promoEndMonth: lot.promoEndMonth || null,
          deferredInterest: lot.deferredInterest,
          tagIds: lot.tagIds,
        });
      }
      const lotTotal = lots.reduce((s, l) => s + l.principalCents, 0);
      if (lotTotal > balanceCents) {
        return setError(
          `Lot principals (${formatCents(lotTotal)}) exceed the card balance (${formatCents(balanceCents)})`,
        );
      }
    }

    setBusy(true);
    setError(null);
    const data = {
      name: draft.name.trim(),
      kind: draft.kind,
      owner: draft.owner.trim(),
      balanceCents,
      limitCents: draft.kind === "card" ? limitCents : 0,
      promoStartMonth:
        draft.kind === "card" && draft.promoStartMonth ? draft.promoStartMonth : null,
      promoEndMonth: draft.kind === "card" && draft.promoEndMonth ? draft.promoEndMonth : null,
      lots,
      startMonth: draft.kind === "loan" && draft.startMonth ? draft.startMonth : null,
      endMonth: draft.kind === "loan" && draft.endMonth ? draft.endMonth : null,
      apr: draft.kind === "loan" ? apr : (debt?.apr ?? null),
      deferredInterest: debt?.deferredInterest ?? false,
      paymentCents,
      paidFrom: draft.paidFrom.trim() ? draft.paidFrom.trim() : null,
      dueDay,
      payFromAccountId: draft.payFromAccountId || null,
      nextDue:
        draft.nextDueDate && nextDueAmountCents !== null
          ? { date: draft.nextDueDate, amountCents: nextDueAmountCents }
          : null,
      typicalStatementCents: draft.kind === "card" && !draft.active ? typicalStatementCents : null,
      active: draft.active,
    };
    try {
      if (debt) await updateItem(householdId, "debts", debt.id, data);
      else await addItem(householdId, "debts", data);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!debt) return;
    setBusy(true);
    try {
      await deleteItem(householdId, "debts", debt.id);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
        <SheetHeader>
          <SheetTitle>{debt ? `Edit ${debt.name}` : "Add debt"}</SheetTitle>
          <SheetDescription>
            {draft.kind === "card"
              ? "A credit card in the payoff waterfall."
              : "A fixed liability such as a mortgage or car loan. It counts as a monthly expense."}
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-1 flex-col gap-4 px-4 py-2">
          <div className="flex rounded-lg border p-0.5">
            {(
              [
                ["card", "Credit card"],
                ["loan", "Loan / fixed"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => set("kind", value)}
                className={`flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                  draft.kind === value ? "bg-secondary text-foreground" : "text-muted-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="debt-name">Name</Label>
            <Input
              id="debt-name"
              value={draft.name}
              onChange={(e) => set("name", e.target.value)}
              placeholder="Store card"
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="debt-owner">Owner</Label>
            <Input
              id="debt-owner"
              value={draft.owner}
              onChange={(e) => set("owner", e.target.value)}
              placeholder="Your name"
              list="debt-owners"
            />
            <datalist id="debt-owners">
              {owners.map((o) => (
                <option key={o} value={o} />
              ))}
            </datalist>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="debt-balance">Balance $</Label>
              <Input
                id="debt-balance"
                inputMode="decimal"
                value={draft.balance}
                onChange={(e) => set("balance", e.target.value)}
                placeholder="1500.00"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="debt-payment">Payment $/mo</Label>
              <Input
                id="debt-payment"
                inputMode="decimal"
                value={draft.payment}
                onChange={(e) => set("payment", e.target.value)}
                placeholder="125.00"
              />
            </div>
          </div>

          {draft.kind === "loan" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="debt-loan-start">First payment</Label>
                  <Input
                    id="debt-loan-start"
                    type="month"
                    value={draft.startMonth}
                    onChange={(e) => set("startMonth", e.target.value)}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="debt-loan-end">Last payment</Label>
                  <Input
                    id="debt-loan-end"
                    type="month"
                    value={draft.endMonth}
                    onChange={(e) => set("endMonth", e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">Blank = open-ended</p>
                </div>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="debt-apr">APR %</Label>
                <Input
                  id="debt-apr"
                  inputMode="decimal"
                  value={draft.apr}
                  onChange={(e) => set("apr", e.target.value)}
                  placeholder="11.9"
                />
                <p className="text-xs text-muted-foreground">
                  Kept for refinancing decisions. The forecast itself uses payments only.
                </p>
              </div>
            </>
          )}

          {draft.kind === "card" && (
            <>
              <div className="grid gap-1.5">
                <Label htmlFor="debt-limit">Credit limit $</Label>
                <Input
                  id="debt-limit"
                  inputMode="decimal"
                  value={draft.limit}
                  onChange={(e) => set("limit", e.target.value)}
                  placeholder="10000"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="debt-promo-start">0% started</Label>
                  <Input
                    id="debt-promo-start"
                    type="month"
                    value={draft.promoStartMonth}
                    onChange={(e) => set("promoStartMonth", e.target.value)}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="debt-promo">0% APR ends</Label>
                  <Input
                    id="debt-promo"
                    type="month"
                    value={draft.promoEndMonth}
                    onChange={(e) => set("promoEndMonth", e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-3 rounded-lg border p-3">
                <div>
                  <p className="text-sm font-medium">Purchase lots</p>
                  <p className="text-xs text-muted-foreground">
                    For store cards where each purchase has its own 0% window.
                  </p>
                </div>
                {draft.lots.map((lot) => (
                  <div key={lot.id} className="space-y-2 rounded-md border p-2.5">
                    <div className="flex items-center gap-2">
                      <Input
                        aria-label="Lot label"
                        value={lot.label}
                        onChange={(e) => setLot(lot.id, { label: e.target.value })}
                        placeholder="Fridge"
                        className="h-8 flex-1 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => removeLot(lot.id)}
                        aria-label={`Remove lot ${lot.label || "(unnamed)"}`}
                        className="rounded-md p-1.5 text-muted-foreground transition-colors hover:text-destructive"
                      >
                        <X className="size-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="grid gap-1">
                        <span className="text-[11px] text-muted-foreground">Amount $</span>
                        <Input
                          aria-label="Lot principal $"
                          inputMode="decimal"
                          value={lot.principal}
                          onChange={(e) => setLot(lot.id, { principal: e.target.value })}
                          placeholder="1200.00"
                          className="h-8 text-sm"
                        />
                      </div>
                      <div className="grid gap-1">
                        <span className="text-[11px] text-muted-foreground">0% started</span>
                        <Input
                          aria-label="Lot 0% started"
                          type="month"
                          value={lot.promoStartMonth}
                          onChange={(e) => setLot(lot.id, { promoStartMonth: e.target.value })}
                          className="h-8 text-sm"
                        />
                      </div>
                      <div className="grid gap-1">
                        <span className="text-[11px] text-muted-foreground">0% ends</span>
                        <Input
                          aria-label="Lot 0% ends"
                          type="month"
                          value={lot.promoEndMonth}
                          onChange={(e) => setLot(lot.id, { promoEndMonth: e.target.value })}
                          className="h-8 text-sm"
                        />
                      </div>
                    </div>
                    <TagPicker
                      householdId={householdId}
                      tags={tags}
                      selected={lot.tagIds}
                      onChange={(tagIds) => setLot(lot.id, { tagIds })}
                    />
                  </div>
                ))}
                <button
                  type="button"
                  onClick={addLot}
                  className="flex items-center gap-1 rounded-md border border-dashed px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
                >
                  <Plus className="size-3.5" /> Add lot
                </button>
                {draft.lots.length > 0 && <LotSplitSummary draft={draft} />}
              </div>
            </>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="debt-due">Due day</Label>
              <Input
                id="debt-due"
                inputMode="numeric"
                value={draft.dueDay}
                onChange={(e) => set("dueDay", e.target.value)}
                placeholder="18"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="debt-paidfrom">Paid from</Label>
              <Input
                id="debt-paidfrom"
                value={draft.paidFrom}
                onChange={(e) => set("paidFrom", e.target.value)}
                placeholder="my · joint · any account name"
                list="debt-paidfrom-options"
              />
              <datalist id="debt-paidfrom-options">
                {paidFromOptions.map((o) => (
                  <option key={o} value={o} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="debt-payfrom-account">Account it&apos;s paid from</Label>
            <select
              id="debt-payfrom-account"
              value={draft.payFromAccountId}
              onChange={(e) => set("payFromAccountId", e.target.value)}
              className={SELECT_CLASS}
            >
              <option value="">Not set</option>
              {payFromAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-1.5">
            <Label>Next payment (optional)</Label>
            <div className="grid grid-cols-2 gap-3">
              <Input
                aria-label="Next payment date"
                type="date"
                max="9999-12-31"
                value={draft.nextDueDate}
                onChange={(e) => set("nextDueDate", e.target.value)}
              />
              <Input
                aria-label="Next payment amount $"
                inputMode="decimal"
                value={draft.nextDueAmount}
                onChange={(e) => set("nextDueAmount", e.target.value)}
                placeholder="125.00"
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Only if the next payment differs from the usual amount or day.
            </p>
          </div>

          {draft.kind === "card" && !draft.active && (
            <div className="grid gap-1.5">
              <Label htmlFor="debt-statement">Typical monthly statement $</Label>
              <Input
                id="debt-statement"
                inputMode="decimal"
                value={draft.typicalStatement}
                onChange={(e) => set("typicalStatement", e.target.value)}
                placeholder="450.00"
              />
              <p className="text-xs text-muted-foreground">
                Used to estimate payments after the current balance is paid.
              </p>
            </div>
          )}

          <div className="flex items-center justify-between rounded-lg border px-3 py-2.5">
            <div>
              <Label htmlFor="debt-active">Active in plan</Label>
              <p className="text-xs text-muted-foreground">inactive debts are ignored</p>
            </div>
            <Switch
              id="debt-active"
              checked={draft.active}
              onCheckedChange={(v) => set("active", v)}
            />
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>

        <SheetFooter>
          {debt && (
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() => setConfirmDelete(true)}
            >
              Delete
            </Button>
          )}
          <Button disabled={busy} onClick={() => void submit()}>
            {busy ? "Saving…" : debt ? "Save changes" : "Add debt"}
          </Button>
        </SheetFooter>

        <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
          <DialogContent>
            <DialogTitle>Delete {debt?.name}?</DialogTitle>
            <DialogDescription>
              This removes the debt{debt ? ` (${formatCents(debt.balanceCents)})` : ""} from your
              plan. There is no undo.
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
