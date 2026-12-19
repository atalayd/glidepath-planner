"use client";

import {
  CalendarRange,
  ClipboardCheck,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Moon,
  PiggyBank,
  Settings,
  Sparkles,
  Sun,
  Target,
  Wallet,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { createContext, useContext, useEffect, useState } from "react";
import type { AppUser as User } from "@/hooks/useAuth";
import { demoMode } from "@/lib/firebase";
import { AskSheet } from "@/components/ai/ask-sheet";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { signOutUser, useAuth } from "@/hooks/useAuth";
import { useCollection } from "@/hooks/useCollection";
import { useHousehold } from "@/hooks/useHousehold";
import {
  accountConverter,
  debtConverter,
  expenseConverter,
  incomeConverter,
  plannedEventConverter,
  tagConverter,
  type Account,
  type Debt,
  type Expense,
  type Household,
  type Income,
  type PlannedEvent,
  type Tag,
} from "@/lib/schemas";
import { cn } from "@/lib/utils";

type AppData = {
  user: User;
  household: Household;
  debts: Debt[];
  incomes: Income[];
  expenses: Expense[];
  tags: Tag[];
  planned: PlannedEvent[];
  accounts: Account[];
};

const AppDataContext = createContext<AppData | null>(null);

export function useAppData(): AppData {
  const data = useContext(AppDataContext);
  if (!data) throw new Error("useAppData must be used inside AppShell");
  return data;
}

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/forecast", label: "Forecast", icon: CalendarRange },
  { href: "/plan", label: "Plan", icon: Target },
  { href: "/debts", label: "Debts", icon: CreditCard },
  { href: "/cashflow", label: "Cash Flow", icon: Wallet },
  { href: "/checkins", label: "Check-ins", icon: ClipboardCheck },
  { href: "/networth", label: "Net Worth", icon: PiggyBank },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Toggle theme"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <Sun className="hidden size-4 dark:block" />
      <Moon className="size-4 dark:hidden" />
    </Button>
  );
}

function Sidebar({ user }: { user: User }) {
  const pathname = usePathname();
  const reduced = useReducedMotion();
  const [askOpen, setAskOpen] = useState(false);
  return (
    <aside className="sticky top-0 flex h-dvh w-14 shrink-0 flex-col items-center gap-2 overflow-y-auto border-r bg-sidebar py-4 sm:w-16 lg:w-56 lg:items-stretch lg:px-3">
      <Link href="/" aria-label="Glidepath home" className="flex items-center gap-2.5 px-1 pb-4 lg:px-2">
        <Logo />
        <span className="hidden text-lg font-semibold tracking-tight lg:block">
          Glidepath
        </span>
      </Link>
      <nav className="flex flex-1 flex-col gap-1">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              aria-label={label}
              title={label}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground",
                active && "text-foreground",
              )}
            >
              {active && (
                <motion.span
                  layoutId="nav-active"
                  aria-hidden
                  className="absolute inset-0 rounded-lg bg-sidebar-accent"
                  transition={reduced ? { duration: 0 } : { type: "spring", duration: 0.35, bounce: 0.15 }}
                />
              )}
              <Icon className={cn("relative size-4.5 shrink-0", active && "text-primary")} />
              <span className="relative hidden lg:block">{label}</span>
            </Link>
          );
        })}
      </nav>
      <button
        aria-label="Ask Glidepath"
        type="button"
        onClick={() => setAskOpen(true)}
        className="mb-2 flex items-center gap-3 rounded-lg border border-primary/25 bg-primary/[0.06] px-3 py-2 text-sm font-medium text-primary transition-[background-color,transform] duration-150 hover:bg-primary/10 active:scale-[0.97]"
      >
        <Sparkles className="size-4.5 shrink-0" />
        <span className="hidden lg:block">Ask Glidepath</span>
      </button>
      <AskSheet open={askOpen} onClose={() => setAskOpen(false)} />
      <div className="flex flex-col items-center gap-1 lg:flex-row lg:justify-between lg:px-1">
        <div className="hidden min-w-0 items-center gap-2 lg:flex">
          {user.photoURL ? (
            // eslint-disable-next-line @next/next/no-img-element -- avatar from Google, static export has no image optimizer
            <img src={user.photoURL} alt="" className="size-7 rounded-full" />
          ) : (
            <div className="size-7 rounded-full bg-secondary" />
          )}
          <span className="truncate text-xs text-muted-foreground">
            {user.displayName ?? user.email}
          </span>
        </div>
        <div className="flex flex-col items-center lg:flex-row">
          <ThemeToggle />
          {!demoMode && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Sign out"
              onClick={() => void signOutUser()}
            >
              <LogOut className="size-4" />
            </Button>
          )}
        </div>
      </div>
    </aside>
  );
}

function Loading() {
  return (
    <div role="status" className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-background">
      <Logo className="logo-draw size-10" />
      <span className="text-xs text-muted-foreground">Loading your numbers…</span>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const { household, loading: householdLoading, error: householdError } = useHousehold(user);
  const router = useRouter();

  useEffect(() => {
    if (!authLoading && !user) router.replace("/login");
  }, [authLoading, user, router]);

  const householdId = household?.id ?? null;
  const debts = useCollection(householdId, "debts", debtConverter);
  const incomes = useCollection(householdId, "incomes", incomeConverter);
  const expenses = useCollection(householdId, "expenses", expenseConverter);
  const tags = useCollection(householdId, "tags", tagConverter);
  const planned = useCollection(householdId, "planned", plannedEventConverter);
  const accounts = useCollection(householdId, "accounts", accountConverter);

  const error = householdError ?? debts.error ?? incomes.error ?? expenses.error ??
    tags.error ?? planned.error ?? accounts.error;
  if (error) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
        <Logo />
        <p role="alert">{error}</p>
        <p className="text-sm text-muted-foreground">Check your connection and household permissions.</p>
        <Button onClick={() => window.location.reload()}>Try again</Button>
        {!demoMode && <Button variant="ghost" onClick={() => void signOutUser()}>Sign out</Button>}
      </main>
    );
  }
  if (authLoading || householdLoading || !user || !household) return <Loading />;
  if (debts.loading || incomes.loading || expenses.loading) return <Loading />;
  if (tags.loading || planned.loading || accounts.loading) return <Loading />;

  return (
    <AppDataContext.Provider
      value={{
        user,
        household,
        debts: debts.data,
        incomes: incomes.data,
        expenses: expenses.data,
        tags: tags.data,
        planned: planned.data,
        accounts: accounts.data,
      }}
    >
      <div className="flex min-h-dvh bg-background">
        <Sidebar user={user} />
        <main className="min-w-0 flex-1 px-3 py-4 sm:px-4 md:px-8 md:py-6">
          {demoMode && (
            <div className="mb-4 flex flex-wrap items-center justify-center gap-x-2 text-xs text-muted-foreground">
              <span className="font-medium text-primary">Demo household</span>
              <span>Sample data resets on reload.</span>
            </div>
          )}
          {children}
        </main>
      </div>
    </AppDataContext.Provider>
  );
}
