import Link from "next/link";
import type { ReactElement } from "react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";

export default function NotFound(): ReactElement {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-background px-6 text-center">
      <Logo className="size-12" />
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">There&apos;s no page here</h1>
        <p className="max-w-sm text-balance text-sm text-muted-foreground">
          The address may be mistyped, or the page has moved.
        </p>
      </div>
      <Button nativeButton={false} render={<Link href="/" />}>
        Back to the dashboard
      </Button>
    </main>
  );
}
