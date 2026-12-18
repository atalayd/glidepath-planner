"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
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
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign-in failed");
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-10 bg-background px-6">
      <div className="flex flex-col items-center gap-4 text-center">
        <Logo className="size-14" />
        <h1 className="text-4xl font-semibold tracking-tight">Glidepath</h1>
        <p className="max-w-sm text-balance text-muted-foreground">
          Your glide path to debt-free. Track every 0% APR window, watch freed-up
          payments cascade, and know your debt-free date.
        </p>
      </div>
      <div className="flex w-full max-w-sm flex-col items-center gap-3 rounded-2xl border bg-card p-8 shadow-sm">
        <Button size="lg" className="w-full" onClick={handleSignIn} disabled={busy}>
          {busy ? "Signing in…" : "Continue with Google"}
        </Button>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <p className="text-xs text-muted-foreground">
          Private to your Google account. Your data lives in your own Firestore space.
        </p>
      </div>
    </main>
  );
}
