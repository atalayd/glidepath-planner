"use client";

import { FileSpreadsheet, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useAppData } from "@/components/layout/app-shell";
import { OwnerChip } from "@/components/owner-chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { importSeed } from "@/lib/db";
import { formatCents, parseDollarsToCents } from "@/lib/money";
import { parseWorkbook, type ParsedWorkbook } from "@/lib/parse-workbook";
import { currentYearMonth } from "@/lib/toPlan";

export default function ImportPage() {
  const { household } = useAppData();
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<ParsedWorkbook | null>(null);
  const [fileName, setFileName] = useState("");
  const [income, setIncome] = useState("11000");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleFile = async (file: File) => {
    setError(null);
    try {
      const buffer = await file.arrayBuffer();
      setParsed(parseWorkbook(buffer, currentYearMonth()));
      setFileName(file.name);
    } catch (e) {
      setParsed(null);
      setError(e instanceof Error ? e.message : "Could not read that file");
    }
  };

  const runImport = async () => {
    if (!parsed) return;
    const incomeCents = parseDollarsToCents(income);
    if (incomeCents === null) return setError("Income must be an amount like 11000");
    setBusy(true);
    setError(null);
    try {
      await importSeed(household.id, {
        incomes: [{ name: "Household income", amountCents: incomeCents, dueDay: null }],
        expenses: parsed.expenses,
        debts: parsed.cards,
      });
      router.replace("/");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed");
      setBusy(false);
    }
  };

  const totalBalance = parsed?.cards.reduce((s, c) => s + c.balanceCents, 0) ?? 0;
  const totalPayment = parsed?.cards.reduce((s, c) => s + c.paymentCents, 0) ?? 0;
  const totalExpenses = parsed?.expenses.reduce((s, e) => s + e.amountCents, 0) ?? 0;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Import from Excel</h1>
        <p className="text-sm text-muted-foreground">
          Drop in your budgeting workbook — cards, promo windows, and expenses come in as
          they are; the forecasting is recomputed from scratch.
        </p>
      </header>

      <button
        type="button"
        onClick={() => fileInput.current?.click()}
        className="flex w-full flex-col items-center gap-3 rounded-2xl border-2 border-dashed bg-card p-10 text-center transition-colors hover:border-primary/50"
      >
        <FileSpreadsheet className="size-8 text-primary" />
        <span className="text-sm font-medium">
          {fileName || "Choose your .xlsx file"}
        </span>
        <span className="text-xs text-muted-foreground">
          Your file never leaves the browser — only the parsed numbers are saved to your
          private space.
        </span>
      </button>
      <input
        ref={fileInput}
        type="file"
        accept=".xlsx,.xls"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
        }}
      />

      {error && <p className="text-sm text-destructive">{error}</p>}

      {parsed && (
        <div className="space-y-5 rounded-2xl border bg-card p-6">
          <div className="grid grid-cols-3 gap-4 text-center">
            <div>
              <p className="tnum text-xl font-semibold">{parsed.cards.length}</p>
              <p className="text-xs text-muted-foreground">cards · {formatCents(totalBalance)}</p>
            </div>
            <div>
              <p className="tnum text-xl font-semibold">{formatCents(totalPayment)}</p>
              <p className="text-xs text-muted-foreground">card payments /mo</p>
            </div>
            <div>
              <p className="tnum text-xl font-semibold">{parsed.expenses.length}</p>
              <p className="text-xs text-muted-foreground">
                expenses · {formatCents(totalExpenses)}/mo
              </p>
            </div>
          </div>

          <ul className="max-h-64 space-y-1 overflow-y-auto pr-1">
            {parsed.cards.map((card) => (
              <li
                key={`${card.name}-${card.owner}-${card.balanceCents}`}
                className="flex items-center gap-3 rounded-lg border px-3 py-2 text-sm"
              >
                <span className="min-w-0 flex-1 truncate">{card.name}</span>
                <OwnerChip owner={card.owner} />
                {card.promoEndMonth && (
                  <span className="text-[11px] text-muted-foreground">
                    0% → {card.promoEndMonth}
                  </span>
                )}
                <span className="tnum w-20 text-right font-medium">
                  {formatCents(card.balanceCents)}
                </span>
              </li>
            ))}
          </ul>

          <div className="grid gap-1.5">
            <Label htmlFor="income">Household monthly income $</Label>
            <Input
              id="income"
              inputMode="decimal"
              value={income}
              onChange={(e) => setIncome(e.target.value)}
              className="tnum max-w-48"
            />
            <p className="text-xs text-muted-foreground">
              Your sheet doesn&apos;t track income — set it here, adjust any time in Cash Flow.
            </p>
          </div>

          <Button size="lg" className="w-full" disabled={busy} onClick={() => void runImport()}>
            <Upload data-icon="inline-start" />
            {busy ? "Importing…" : "Import everything"}
          </Button>
        </div>
      )}
    </div>
  );
}
