"use client";

import { Route, Table2 } from "lucide-react";
import type { ReactElement } from "react";
import { cn } from "@/lib/utils";

const TABS = [
  { id: "journey", label: "Journey", icon: Route },
  { id: "table", label: "Table", icon: Table2 },
] as const;

export type ForecastTab = (typeof TABS)[number]["id"];

/** Segmented pill control for the forecast's primary view, ChartSwitcher-styled. */
export function ForecastTabs({
  value,
  onChange,
}: {
  value: string;
  onChange: (id: ForecastTab) => void;
}): ReactElement {
  return (
    <div role="group" aria-label="Forecast view" className="flex shrink-0 rounded-lg border p-0.5">
      {TABS.map((tab) => {
        const Icon = tab.icon;
        const active = tab.id === value;
        return (
          <button
            key={tab.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(tab.id)}
            className={cn(
              "flex items-center gap-1.5 rounded-md px-3 py-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground",
              active && "bg-secondary text-foreground",
            )}
          >
            <Icon aria-hidden className="size-3.5" />
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
