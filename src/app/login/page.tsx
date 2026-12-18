"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { demoMode, firebaseConfigured } from "@/lib/firebase";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { signInWithGoogle, useAuth } from "@/hooks/useAuth";

export default function LoginPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && user) router.replace("/");
  }, [loading, user, router]);

  const handleSignIn = async () => {
    setBusy(true);
    setError(null);
    try {
      await signInWithGoogle();
      router.replace("/");
    } catch {
      setError("Sign-in failed. Allow pop-ups and try again.");
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-10 bg-background px-6">
      <div className="flex flex-col items-center gap-4 text-center">
        <Logo className="size-14" />
        <h1 className="text-4xl font-semibold tracking-tight">Glidepath</h1>
        <p className="max-w-sm text-balance text-muted-foreground">
          Track your cash flow, check 0% APR deadlines and see when you could pay off your cards.
        </p>
      </div>
      <div className="flex w-full max-w-sm flex-col items-center gap-3 rounded-2xl border bg-card p-8 shadow-sm">
        {demoMode ? <p>Opening the demo...</p> : !firebaseConfigured ? (
          <div className="space-y-2 text-sm">
            <h2 className="font-semibold">Glidepath needs a configuration</h2>
            <p>To try the sample household, set <code>NEXT_PUBLIC_DEMO=true</code> in <code>.env.local</code> and restart the app.</p>
            <p>For Google sign-in, follow the Firebase setup in the README.</p>
          </div>
        ) : (
          <>
            <Button size="lg" className="w-full" onClick={handleSignIn} disabled={busy}>
              {busy ? "Signing in…" : "Continue with Google"}
            </Button>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <p className="text-xs text-muted-foreground">
              Only members of your household can access your records.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
