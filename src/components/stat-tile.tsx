"use client";

import type { ReactNode } from "react";
import { Area, AreaChart, ResponsiveContainer } from "recharts";
import { cn } from "@/lib/utils";
import { useDrawIn } from "@/components/charts/use-draw-in";

type StatTileProps = {
  label: string;
  value: ReactNode;
  /** Small line under the value, e.g. "in 34 months". */
  hint?: string | undefined;
  /** Monthly values to sparkline behind the figure; omit for none. */
  spark?: number[] | undefined;
  /** Emphasize the hero metric. */
  hero?: boolean | undefined;
};

export function StatTile({ label, value, hint, spark, hero }: StatTileProps) {
  const drawIn = useDrawIn();
  const points = spark?.map((v, i) => ({ i, v }));
  const hasSpark = points !== undefined && points.length > 1;
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-2xl border bg-card p-5",
        hasSpark && "pb-12",
        hero && "border-primary/30 bg-primary/[0.06]",
      )}
    >
      <p className="text-[13px] font-medium text-muted-foreground">{label}</p>
      <p className={cn("tnum mt-1.5 text-3xl font-semibold tracking-tight", hero && "text-primary")}>
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      {points && hasSpark && (
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-10 opacity-60">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={points} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.25} />
                  <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <Area
                dataKey="v"
                type="monotone"
                stroke="var(--primary)"
                strokeWidth={2}
                fill="url(#sparkFill)"
                {...drawIn}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
