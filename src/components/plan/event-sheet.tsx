"use client";

import { useEffect, useState } from "react";
import { EVENT_KINDS, EVENT_KIND_ORDER, type EventKind } from "@/components/plan/event-kind";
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
import { loanPaymentCents } from "@/engine";
import { addItem, deleteItem, updateItem } from "@/lib/db";
import { formatCents, parseDollarsToCents } from "@/lib/money";
import { currentYearMonth } from "@/lib/toPlan";
import type { Debt, PlannedEvent, Tag } from "@/lib/schemas";
import { cn } from "@/lib/utils";

const KIND_HELP: Record<EventKind, string> = {
  purchase: "A future purchase on one of your cards — its own 0% window if financed.",
  "new-card": "A 0% card you plan to open, with the payment you'll commit to it.",
  "new-loan": "A fixed-term loan; the amortized payment joins your monthly expenses.",
  "extra-payment": "A one-time lump toward debt (bonus, tax refund…).",
  "income-change": "A lasting change to monthly income from a given month.",
  "expense-change": "A lasting change to monthly expenses from a given month.",
};

export function EventSheet({
  householdId,
  tags,
  debts,
  event,
  open,
  onClose,
}: {
  householdId: string;
  tags: Tag[];
  debts: Debt[];
  /** null = create */
  event: PlannedEvent | null;
  open: boolean;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<EventKind>("purchase");
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [month, setMonth] = useState("");
  const [targetDebtId, setTargetDebtId] = useState("");
  const [promoMonths, setPromoMonths] = useState("");
  const [payment, setPayment] = useState("");
  const [termMonths, setTermMonths] = useState("");
  const [aprPct, setAprPct] = useState("");
  const [decrease, setDecrease] = useState(false);
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const cards = debts.filter((d) => d.kind === "card" && d.active);

  useEffect(() => {
    if (!open) return;
    setKind(event?.kind ?? "purchase");
    setLabel(event?.label ?? "");
    setAmount(event ? (Math.abs(event.amountCents) / 100).toFixed(2) : "");
    setMonth(event?.startMonth ?? currentYearMonth());
    setTargetDebtId(event?.targetDebtId ?? "");
    setPromoMonths(event?.promoMonths?.toString() ?? "");
    setPayment(event?.paymentCents ? (event.paymentCents / 100).toFixed(2) : "");
    setTermMonths(event?.termMonths?.toString() ?? "");
    setAprPct(event?.aprBps !== null && event ? (event.aprBps / 100).toString() : "");
    setDecrease((event?.amountCents ?? 0) < 0);
    setTagIds(event?.tagIds ?? []);
    setError(null);
    setConfirmDelete(false);
  }, [open, event]);

  const isChange = kind === "income-change" || kind === "expense-change";
  const parsedAmount = parseDollarsToCents(amount || "");
  const parsedTerm = termMonths ? Number(termMonths) : null;
  const parsedAprBps = aprPct ? Math.round(Number(aprPct) * 100) : 0;
  const loanPreview =
    kind === "new-loan" &&
    parsedAmount !== null &&
    parsedTerm !== null &&
    Number.isInteger(parsedTerm) &&
    parsedTerm >= 1 &&
    Number.isFinite(parsedAprBps)
      ? loanPaymentCents(parsedAmount, parsedAprBps, parsedTerm)
      : null;

  const submit = async () => {
    if (!label.trim()) return setError("Give it a name");
    if (parsedAmount === null) return setError("Amount must look like 1234.56");
    if (!/^\d{4}-\d{2}$/.test(month)) return setError("Pick a month");
    if (kind === "purchase" && !targetDebtId) return setError("Pick the card it lands on");
    const promo = promoMonths ? Number(promoMonths) : null;
    if (promo !== null && (!Number.isInteger(promo) || promo < 1)) {
      return setError("Promo months must be a whole number");
    }
    if (kind === "new-loan") {
      if (parsedTerm === null || !Number.isInteger(parsedTerm) || parsedTerm < 1) {
        return setError("Term months must be a whole number");
      }
      if (!Number.isFinite(parsedAprBps) || parsedAprBps < 0) {
        return setError("APR must be a percentage like 7.99");
      }
    }
    const parsedPayment = payment ? parseDollarsToCents(payment) : null;
    if (kind === "new-card" && payment && parsedPayment === null) {
      return setError("Payment must look like 125.00");
    }

    setBusy(true);
    setError(null);
    const data = {
      label: label.trim(),
      kind,
      startMonth: month,
      amountCents: isChange && decrease ? -parsedAmount : parsedAmount,
      targetDebtId: kind === "purchase" ? targetDebtId : null,
      promoMonths: kind === "purchase" || kind === "new-card" ? promo : null,
      paymentCents: kind === "new-card" ? (parsedPayment ?? 0) : null,
      termMonths: kind === "new-loan" ? parsedTerm : null,
      aprBps: kind === "new-loan" ? parsedAprBps : null,
      enabled: event?.enabled ?? true,
      tagIds,
    };
    try {
      if (event) await updateItem(householdId, "planned", event.id, data);
      else await addItem(householdId, "planned", data);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!event) return;
    setBusy(true);
    try {
      await deleteItem(householdId, "planned", event.id);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent className="flex w-full flex-col gap-0 overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{event ? `Edit ${event.label}` : "Plan something"}</SheetTitle>
          <SheetDescription>{KIND_HELP[kind]}</SheetDescription>
        </SheetHeader>

        <div className="flex flex-1 flex-col gap-4 px-4 py-2">
          {!event && (
            <div className="grid grid-cols-3 gap-1 rounded-lg border p-0.5">
              {EVENT_KIND_ORDER.map((k) => {
                const { icon: Icon, label: kindLabel } = EVENT_KINDS[k];
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setKind(k)}
                    className={cn(
                      "flex flex-col items-center gap-1 rounded-md px-1 py-1.5 text-[11px] font-medium text-muted-foreground transition-colors",
                      kind === k && "bg-secondary text-foreground",
                    )}
                  >
                    <Icon className="size-3.5" />
                    {kindLabel}
                  </button>
                );
              })}
            </div>
          )}

          <div className="grid gap-1.5">
            <Label htmlFor="ev-label">Name</Label>
            <Input
              id="ev-label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={kind === "purchase" ? "AC unit installation" : "…"}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="ev-amount">
                {isChange ? "Monthly change $" : "Amount $"}
              </Label>
              <Input
                id="ev-amount"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="3500.00"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ev-month">{isChange ? "Starting" : "When"}</Label>
              <Input
                id="ev-month"
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
              />
            </div>
          </div>

          {isChange && (
            <div className="flex rounded-lg border p-0.5">
              {(
                [
                  [false, kind === "income-change" ? "Income up" : "Expenses up"],
                  [true, kind === "income-change" ? "Income down" : "Expenses down"],
                ] as const
              ).map(([value, text]) => (
                <button
                  key={text}
                  type="button"
                  onClick={() => setDecrease(value)}
                  className={cn(
                    "flex-1 rounded-md px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors",
                    decrease === value && "bg-secondary text-foreground",
                  )}
                >
                  {text}
                </button>
              ))}
            </div>
          )}

          {kind === "purchase" && (
            <div className="grid gap-1.5">
              <Label htmlFor="ev-target">On which card</Label>
              <select
                id="ev-target"
                value={targetDebtId}
                onChange={(e) => setTargetDebtId(e.target.value)}
                className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <option value="">Choose a card…</option>
                {cards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.owner})
                  </option>
                ))}
              </select>
            </div>
          )}

          {(kind === "purchase" || kind === "new-card") && (
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="ev-promo">0% months</Label>
                <Input
                  id="ev-promo"
                  inputMode="numeric"
                  value={promoMonths}
                  onChange={(e) => setPromoMonths(e.target.value)}
                  placeholder="12 (empty = none)"
                />
              </div>
              {kind === "new-card" && (
                <div className="grid gap-1.5">
                  <Label htmlFor="ev-payment">Payment $/mo</Label>
                  <Input
                    id="ev-payment"
                    inputMode="decimal"
                    value={payment}
                    onChange={(e) => setPayment(e.target.value)}
                    placeholder="100.00"
                  />
                </div>
              )}
            </div>
          )}

          {kind === "new-loan" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="ev-term">Term (months)</Label>
                  <Input
                    id="ev-term"
                    inputMode="numeric"
                    value={termMonths}
                    onChange={(e) => setTermMonths(e.target.value)}
                    placeholder="120"
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="ev-apr">APR %</Label>
                  <Input
                    id="ev-apr"
                    inputMode="decimal"
                    value={aprPct}
                    onChange={(e) => setAprPct(e.target.value)}
                    placeholder="7.99"
                  />
                </div>
              </div>
              {loanPreview !== null && (
                <p className="text-xs text-muted-foreground">
                  ≈ <span className="tnum font-medium text-foreground">{formatCents(loanPreview)}/mo</span>{" "}
                  for {parsedTerm} months
                </p>
              )}
            </>
          )}

          {kind !== "income-change" && kind !== "expense-change" && (
            <div className="grid gap-1.5">
              <Label>Tags</Label>
              <TagPicker
                householdId={householdId}
                tags={tags}
                selected={tagIds}
                onChange={setTagIds}
              />
            </div>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>

        <SheetFooter>
          {event && (
            <Button variant="destructive" disabled={busy} onClick={() => setConfirmDelete(true)}>
              Delete
            </Button>
          )}
          <Button disabled={busy} onClick={() => void submit()}>
            {busy ? "Saving…" : event ? "Save changes" : "Add to plan"}
          </Button>
        </SheetFooter>

        <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
          <DialogContent>
            <DialogTitle>Delete {event?.label}?</DialogTitle>
            <DialogDescription>The forecast will no longer include it.</DialogDescription>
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
