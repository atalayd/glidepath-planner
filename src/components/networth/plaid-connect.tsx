"use client";

import { httpsCallable } from "firebase/functions";
import { Landmark, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  usePlaidLink,
  type PlaidLinkOnSuccess,
  type PlaidLinkOnSuccessMetadata,
} from "react-plaid-link";
import { Button } from "@/components/ui/button";
import { functions } from "@/lib/firebase";

const createLinkToken = httpsCallable<{ householdId: string }, { linkToken: string }>(
  functions,
  "createLinkToken",
);
const exchangePublicToken = httpsCallable<
  { householdId: string; publicToken: string; metadata: { institution: { name: string | null } | null } },
  { itemId: string; accounts: number }
>(functions, "exchangePublicToken");
const syncItem = httpsCallable<
  { householdId: string },
  { items: number; accounts: number; debtsUpdated: number }
>(functions, "syncItem");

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
        .then((res) => setStatus(`Connected — ${res.data.accounts} accounts synced.`))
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
