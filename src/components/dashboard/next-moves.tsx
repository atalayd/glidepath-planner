"use client";

import { AlertTriangle, ArrowRightLeft, Check, Info, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactElement } from "react";
import type { IsoDate } from "@/engine";
import { Button } from "@/components/ui/button";
import { Reveal } from "@/components/ui/reveal";
import { dayLabelLong } from "@/lib/format";
import type { NextMove } from "@/lib/next-moves";
import { cn } from "@/lib/utils";

const TONE: Record<NextMove["tone"], { icon: LucideIcon; classes: string }> = {
  crit: { icon: AlertTriangle, classes: "bg-status-crit/10 text-status-crit" },
  warn: { icon: AlertTriangle, classes: "bg-status-warn/10 text-status-warn" },
  action: { icon: ArrowRightLeft, classes: "bg-primary/10 text-primary" },
  info: { icon: Info, classes: "bg-muted text-muted-foreground" },
};

function MoveRow({ move, today }: { move: NextMove; today: IsoDate }): ReactElement {
  const { icon: Icon, classes } = TONE[move.tone];
  const { href, hrefLabel } = move;
  return (
    <div className="flex items-start gap-3">
      <span
        aria-hidden
        className={cn("mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg", classes)}
      >
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {move.date !== null && (
            <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
              {move.date === today ? "Today" : dayLabelLong(move.date)}
            </span>
          )}
          <p className="text-sm font-medium">{move.title}</p>
        </div>
        {move.detail !== null && <p className="mt-0.5 text-sm text-muted-foreground">{move.detail}</p>}
        {href !== null && hrefLabel !== null && (
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={<Link href={href} />}
            className="mt-2"
          >
            {hrefLabel}
          </Button>
        )}
      </div>
    </div>
  );
}

/** Rendered inside the runway card, so it draws no surface of its own. */
export function NextMoves({ moves, today }: { moves: NextMove[]; today: IsoDate }): ReactElement {
  return (
    <section>
      <h2 className="mb-3 font-medium">Do next</h2>
      {moves.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Check aria-hidden className="size-4 text-primary" />
          Nothing needs you right now.
        </p>
      ) : (
        <div className="divide-y">
          {moves.map((move, index) => (
            <Reveal key={move.id} delay={index * 0.05} className="py-3 first:pt-0 last:pb-0">
              <MoveRow move={move} today={today} />
            </Reveal>
          ))}
        </div>
      )}
    </section>
  );
}
