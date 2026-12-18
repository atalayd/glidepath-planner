"use client";

import type { LucideIcon } from "lucide-react";
import { useState, type ReactElement } from "react";
import { cn } from "@/lib/utils";

export type ChartSwitcherOption = {
  id: string;
  label: string;
  icon: LucideIcon;
};

/** Compact icon segmented control for picking a panel's visualization. */
export function ChartSwitcher({
  options,
  value,
  onChange,
}: {
  options: readonly ChartSwitcherOption[];
  value: string;
  onChange: (id: string) => void;
}): ReactElement {
  return (
    <div role="group" aria-label="Chart type" className="flex shrink-0 rounded-lg border p-0.5">
      {options.map((option) => {
        const Icon = option.icon;
        const active = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            title={option.label}
            aria-label={option.label}
            aria-pressed={active}
            onClick={() => onChange(option.id)}
            className={cn(
              "rounded-md px-2 py-1 text-muted-foreground transition-colors hover:text-foreground",
              active && "bg-secondary text-foreground",
            )}
          >
            <Icon className="size-3.5" />
          </button>
        );
      })}
    </div>
  );
}

/**
 * Panel chart choice persisted to localStorage. Read lazily so the server
 * render (static export) never touches window.
 */
export function useChartChoice(
  storageKey: string,
  defaultId: string,
): [string, (id: string) => void] {
  const [value, setValue] = useState<string>(() => {
    if (typeof window === "undefined") return defaultId;
    return window.localStorage.getItem(storageKey) ?? defaultId;
  });
  const set = (id: string): void => {
    setValue(id);
    if (typeof window !== "undefined") window.localStorage.setItem(storageKey, id);
  };
  return [value, set];
}
