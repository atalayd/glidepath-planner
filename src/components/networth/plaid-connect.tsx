"use client";

import { Landmark, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  usePlaidLink,
  type PlaidLinkOnSuccess,
  type PlaidLinkOnSuccessMetadata,
} from "react-plaid-link";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { callable } from "@/lib/firebase";

const createLinkToken = callable<{ householdId: string }, { linkToken: string }>(
  "createLinkToken",
);
const exchangePublicToken = callable<
  { householdId: string; publicToken: string; metadata: { institution: { name: string | null } | null } },
  { itemId: string; accounts: number }
>("exchangePublicToken");
const syncItem = callable<
  { householdId: string },
  { items: number; accounts: number; debtsUpdated: number }
>("syncItem");

/**
 * Plaid Link entry point: fetches a link token from the backend, opens Link,
 * exchanges the public token server-side. Balances stream back through the
 * live accounts subscription — no refresh needed.
 */
export function PlaidConnect({
  householdId,
  hasLinkedAccounts,
}: {
  householdId: string;
  hasLinkedAccounts: boolean;
}) {
  const [linkToken, setLinkToken] = useState<string | null>(null);
  const [busy, setBusy] = useState<"link" | "sync" | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const onSuccess = useCallback<PlaidLinkOnSuccess>(
    (publicToken: string, metadata: PlaidLinkOnSuccessMetadata) => {
      setStatus("Importing accounts…");
      exchangePublicToken({
        householdId,
        publicToken,
        metadata: { institution: metadata.institution ? { name: metadata.institution.name } : null },
      })
        .then((res) => setStatus(`Connected. ${res.data.accounts} accounts synced.`))
        .catch((e: unknown) =>
          setStatus(e instanceof Error ? e.message : "Connection failed"),
        )
        .finally(() => {
          setBusy(null);
          setLinkToken(null);
        });
    },
    [householdId],
  );

  const { open, ready } = usePlaidLink({
    token: linkToken,
    onSuccess,
    onExit: () => {
      setBusy(null);
      setLinkToken(null);
    },
  });

  useEffect(() => {
    if (linkToken && ready) open();
  }, [linkToken, ready, open]);

  const connect = async () => {
    setBusy("link");
    setStatus(null);
    try {
      const res = await createLinkToken({ householdId });
      setLinkToken(res.data.linkToken);
    } catch (e) {
      setBusy(null);
      setStatus(e instanceof Error ? e.message : "Could not start Plaid Link");
    }
  };

  const sync = async () => {
    setBusy("sync");
    setStatus(null);
    try {
      const res = await syncItem({ householdId });
      setStatus(`Synced ${res.data.accounts} accounts across ${res.data.items} banks.`);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Sync failed");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {status && <span className="text-xs text-muted-foreground">{status}</span>}
      {hasLinkedAccounts && (
        <Button variant="outline" disabled={busy !== null} onClick={() => void sync()}>
          <RefreshCw data-icon="inline-start" className={busy === "sync" ? "animate-spin" : ""} />
          {busy === "sync" ? "Syncing…" : "Sync balances"}
        </Button>
      )}
      <Button variant="outline" disabled={busy !== null} onClick={() => void connect()}>
        <Landmark data-icon="inline-start" />
        {busy === "link" ? "Opening…" : "Connect bank"}
      </Button>
    </div>
  );
}

/** The demo has no Plaid keys. Explain what bank sync does instead of hiding it. */
export function DemoBankSync() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Landmark data-icon="inline-start" />
        Connect bank
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle>Bank sync is off in the demo</DialogTitle>
          <DialogDescription>
            With your own setup, Glidepath connects to your bank through Plaid and refreshes
            account and card balances. That needs a Firebase project with Cloud Functions and
            Plaid keys, which this demo does not have. To see how a balance moves your net
            worth here, tap an account and change its balance.
          </DialogDescription>
          <DialogFooter>
            <Button onClick={() => setOpen(false)}>Got it</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
