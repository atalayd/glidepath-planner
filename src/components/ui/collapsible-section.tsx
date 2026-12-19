"use client";

import { ChevronDown } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Open state, optionally remembered per panel in localStorage. */
export function useCollapse(storageKey?: string, defaultOpen = true) {
  const [open, setOpen] = useState(() => {
    if (!storageKey || typeof window === "undefined") return defaultOpen;
    try {
      const saved = window.localStorage.getItem(storageKey);
      return saved === null ? defaultOpen : saved === "1";
    } catch {
      return defaultOpen;
    }
  });
  const toggle = () => {
    setOpen(!open);
    if (!storageKey) return;
    try {
      window.localStorage.setItem(storageKey, open ? "0" : "1");
    } catch {
      // Panels still work when the browser blocks persistent storage.
    }
  };
  return { open, toggle };
}

/** Animated height container; instant when the user prefers reduced motion. */
export function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={
            reduced ? { duration: 0 } : { duration: 0.24, ease: [0.25, 0.1, 0.25, 1] }
          }
          className="overflow-hidden"
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Header row + chevron + animated body. `title`/`right` take arbitrary nodes so
 * group headers (owner chips, subtotals) keep their existing markup.
 */
export function CollapsibleSection({
  title,
  right,
  storageKey,
  defaultOpen = true,
  className,
  headerClassName,
  children,
}: {
  title: ReactNode;
  right?: ReactNode;
  storageKey?: string;
  defaultOpen?: boolean;
  className?: string;
  headerClassName?: string;
  children: ReactNode;
}) {
  const { open, toggle } = useCollapse(storageKey, defaultOpen);
  return (
    <section className={className}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className={cn(
          "flex w-full items-center gap-2 rounded-lg px-1 py-1 text-left transition-colors hover:bg-secondary/30",
          headerClassName,
        )}
      >
        <ChevronDown
          aria-hidden
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform duration-200",
            !open && "-rotate-90",
          )}
        />
        <div className="min-w-0 flex-1">{title}</div>
        {right !== undefined && <div className="shrink-0">{right}</div>}
      </button>
      <Collapse open={open}>{children}</Collapse>
    </section>
  );
}
