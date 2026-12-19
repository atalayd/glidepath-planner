"use client";

import { Upload } from "lucide-react";
import { useRef, useState, type ReactElement } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { writeCheckin } from "@/lib/db";
import { demoMode } from "@/lib/firebase";
import { monthLabel } from "@/lib/format";
import { checkinSchema, type Checkin } from "@/lib/schemas";

const fileSchema = checkinSchema.omit({ createdAt: true });
type Report = Omit<Checkin, "id" | "createdAt">;

export function ImportCheckin({
  householdId,
  onImported,
}: {
  householdId: string;
  onImported: (month: string) => void;
}): ReactElement {
  const input = useRef<HTMLInputElement>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleFile = async (file: File) => {
    setBusy(true);
    setReport(null);
    setError(null);
    try {
      const parsed = fileSchema.safeParse(JSON.parse(await file.text()));
      if (!parsed.success) {
        const field = parsed.error.issues[0]?.path.join(".");
        setError(field
          ? `Check the “${field}” field in the report and try again.`
          : "Choose a monthly check-in report in JSON format.");
        return;
      }
      setReport(parsed.data);
    } catch {
      setError("Choose a readable JSON file containing a monthly check-in report.");
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!report) return;
    setBusy(true);
    setError(null);
    try {
      await writeCheckin(householdId, report);
      onImported(report.month);
      setReport(null);
    } catch {
      setError("Could not save this check-in. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        className="hidden"
        data-testid="checkin-file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void handleFile(file);
        }}
      />
      <Button size="sm" variant="outline" disabled={busy} onClick={() => input.current?.click()}>
        <Upload data-icon="inline-start" /> Import JSON
      </Button>
      <Dialog
        open={!!report || !!error}
        onOpenChange={(open) => {
          if (!open && !busy) {
            setReport(null);
            setError(null);
          }
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{report ? `Import ${monthLabel(report.month)}?` : "Could not read this check-in"}</DialogTitle>
            <DialogDescription>
              {report
                ? "This replaces any existing report for the same month."
                : "Your check-ins are unchanged."}
            </DialogDescription>
          </DialogHeader>
          {report && (
            <div className="space-y-1 [overflow-wrap:anywhere]">
              <p className="font-medium">{report.title}</p>
              <p>{report.transactions.length} transactions</p>
              {demoMode && <p className="text-muted-foreground">Demo entries reset on reload.</p>}
            </div>
          )}
          {error && <p role="alert" className="text-destructive [overflow-wrap:anywhere]">{error}</p>}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => { setReport(null); setError(null); }}
            >
              {report ? "Cancel" : "Close"}
            </Button>
            {report && (
              <Button disabled={busy} onClick={() => void save()}>
                {busy ? "Importing…" : "Import report"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
