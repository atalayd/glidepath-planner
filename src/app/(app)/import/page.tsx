"use client";

import { FileSpreadsheet, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useAppData } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { importSeed } from "@/lib/db";
import { demoMode } from "@/lib/firebase";
import { monthLabel } from "@/lib/format";
import { formatCents, parseDollarsToCents } from "@/lib/money";
import { parseWorkbook, type ParsedWorkbook } from "@/lib/parse-workbook";
import { currentYearMonth } from "@/lib/toPlan";

export default function ImportPage() {
  const { household } = useAppData();
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<ParsedWorkbook | null>(null);
  const [fileName, setFileName] = useState("");
  const [income, setIncome] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleFile = async (file: File) => {
    setError(null);
    setBusy(true);
    setParsed(null);
    setFileName("");
    try {
      const buffer = await file.arrayBuffer();
      setParsed(parseWorkbook(buffer, currentYearMonth()));
      setFileName(file.name);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read that file.");
    } finally {
      setBusy(false);
    }
  };

  const runImport = async () => {
    if (!parsed) return;
    const incomeCents = parseDollarsToCents(income);
    if (income.trim() && (!incomeCents || !Number.isSafeInteger(incomeCents))) {
      return setError("Enter a positive monthly income in dollars or leave the field blank.");
    }
    setBusy(true);
    setError(null);
    try {
      await importSeed(household.id, {
        incomes: incomeCents ? [{ name: "Household income", amountCents: incomeCents, dueDay: null }] : [],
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
          Review the first sheet, then add its cards and expenses to your household.
        </p>
      </header>

      <button
        type="button"
        disabled={busy}
        onClick={() => fileInput.current?.click()}
        className="flex w-full flex-col items-center gap-3 rounded-2xl border-2 border-dashed bg-card p-5 sm:p-8 text-center transition-colors hover:border-primary/50"
      >
        <FileSpreadsheet className="size-8 text-primary" />
        <span className="max-w-full text-sm font-medium [overflow-wrap:anywhere]">
          {fileName || "Choose an .xlsx or .xls file"}
        </span>
        <span className="text-xs text-muted-foreground">
          Your browser reads the file locally.{" "}
          {demoMode
            ? "Imported entries reset when you reload."
            : "After confirmation, the entries are saved to your household."}
        </span>
      </button>
      <input
        ref={fileInput}
        type="file"
        accept=".xlsx,.xls"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void handleFile(file);
        }}
      />

      <details open={!parsed} className="rounded-xl border bg-card px-4 py-3 text-sm">
        <summary className="cursor-pointer font-medium">How to arrange your columns</summary>
        <div className="mt-3 space-y-2 text-muted-foreground">
          <p>Use row 1 for headings. Start in row 2 with at least one card. Enter amounts as numbers in dollars.</p>
          <p>Cards require A (name), B (balance) and H (monthly payment).</p>
          <p>Optional columns are C (0% months left including this month), D (limit), E (owner),
            F (payment source) and G (due day, 1 to 31).</p>
          <p>For expenses, use J (name) and M (monthly amount). K (source) and L (due day) are optional.
            Use “card” in K for expenses paid by credit card.</p>
          <p>A row labeled “Total” in A or J ends that table.</p>
          <p>
            <a
              href="/sample-budget.xlsx"
              download
              className="font-medium text-primary underline-offset-2 hover:underline"
            >
              Download a sample workbook
            </a>{" "}
            with made-up cards and bills laid out this way.
          </p>
        </div>
      </details>

      {!parsed && error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      {parsed && (
        <div className="space-y-5 rounded-2xl border bg-card p-4 sm:p-6">
          <dl className="grid gap-2 text-sm sm:grid-cols-3">
            {[
              [`Cards (${parsed.cards.length})`, formatCents(totalBalance)],
              ["Monthly payments", formatCents(totalPayment)],
              [`Expenses (${parsed.expenses.length})`, formatCents(totalExpenses)],
            ].map(([label, amount]) => (
              <div key={label} className="flex flex-wrap justify-between gap-x-2 sm:block">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="tnum font-semibold [overflow-wrap:anywhere] sm:text-lg">{amount}</dd>
              </div>
            ))}
          </dl>

          <ul className="max-h-64 space-y-1 overflow-y-auto pr-1">
            {parsed.cards.map((card, i) => (
              <li key={i} className="rounded-lg border px-3 py-2 text-sm [overflow-wrap:anywhere]">
                <p className="flex flex-wrap justify-between gap-x-2 font-medium">
                  <span>{card.name}</span>
                  <span className="tnum">{formatCents(card.balanceCents)}</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {card.owner} · {formatCents(card.paymentCents)}/mo
                  {card.promoEndMonth && ` · 0% through ${monthLabel(card.promoEndMonth)}`}
                </p>
              </li>
            ))}
            {parsed.expenses.map((expense, i) => (
              <li key={`expense-${i}`} className="flex flex-wrap justify-between gap-x-2 rounded-lg border px-3 py-2 text-sm [overflow-wrap:anywhere]">
                <span>{expense.name}</span>
                <span className="tnum">{formatCents(expense.amountCents)}/mo</span>
              </li>
            ))}
          </ul>

          <div className="grid gap-1.5">
            <Label htmlFor="income">Monthly income in dollars (optional)</Label>
            <Input
              id="income"
              inputMode="decimal"
              value={income}
              onChange={(e) => setIncome(e.target.value)}
              className="tnum max-w-48"
            />
            <p className="text-xs text-muted-foreground">
              Leave blank to keep your current income. Entering an amount adds a new income source.
            </p>
          </div>
          <p className="text-sm">Existing entries stay in place. Importing the same sheet twice creates duplicates.</p>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button size="lg" className="w-full" disabled={busy} onClick={() => void runImport()}>
            <Upload data-icon="inline-start" />
            {busy ? "Importing…" : "Import entries"}
          </Button>
        </div>
      )}
    </div>
  );
}
