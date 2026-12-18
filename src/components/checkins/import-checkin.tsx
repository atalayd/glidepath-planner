"use client";

import { Upload } from "lucide-react";
import { useRef, useState, type ReactElement } from "react";
import { Button } from "@/components/ui/button";
import { writeCheckin } from "@/lib/db";
import { checkinSchema } from "@/lib/schemas";

const fileSchema = checkinSchema.omit({ createdAt: true });

/** Reads a generated check-in .json, validates it, and replaces that month's report. */
export function ImportCheckin({
  householdId,
  onImported,
}: {
  householdId: string;
  onImported: (month: string) => void;
}): ReactElement {
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleFile = async (file: File): Promise<void> => {
    setBusy(true);
    setStatus(null);
    try {
      const parsed = fileSchema.safeParse(JSON.parse(await file.text()));
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        setStatus(`Not a valid check-in file (${issue?.path.join(".") ?? "?"}: ${issue?.message ?? "invalid"}).`);
        return;
      }
      await writeCheckin(householdId, parsed.data);
      setStatus(`Imported ${parsed.data.title}.`);
      onImported(parsed.data.month);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Could not read that file.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        className="hidden"
        data-testid="checkin-file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
        }}
      />
      <Button size="sm" variant="outline" disabled={busy} onClick={() => input.current?.click()}>
        <Upload data-icon="inline-start" /> {busy ? "Importing…" : "Import"}
      </Button>
      {status && <p className="max-w-60 text-right text-xs text-muted-foreground">{status}</p>}
    </div>
  );
}
