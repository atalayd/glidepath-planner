"use client";

import { useMemo, useState, type ReactElement } from "react";
import type { IsoDate } from "@/engine";
import { useAppData } from "@/components/layout/app-shell";
import { useForecast } from "@/hooks/useForecast";
import { useSchedule } from "@/hooks/useSchedule";
import { buildNextMoves } from "@/lib/next-moves";
import { CashRunway, type Horizon } from "./cash-runway";
import { NextMoves } from "./next-moves";
import { UpcomingPayments } from "./upcoming-payments";

/**
 * Runway chart, "do next" list and payments agenda share the horizon and the
 * hovered day. The state lives here so scrubbing the chart re-renders only
 * this subtree, not the long-range charts further down the dashboard.
 */
export function CashSection({
  onEditDebt,
}: {
  onEditDebt: (debtId: string) => void;
}): ReactElement {
  const { debts } = useAppData();
  const { plan, result: forecast } = useForecast();
  // 60 days by default: 30 would hide the squeeze that follows the next statement cycle.
  const [horizon, setHorizon] = useState<Horizon>(60);
  const [hoverDate, setHoverDate] = useState<IsoDate | null>(null);
  const { input, result } = useSchedule(horizon);

  const moves = useMemo(
    () =>
      buildNextMoves({
        today: input.today,
        input,
        result,
        forecast,
        plan,
        cardNames: new Map(plan.cards.map((c) => [c.id, c.name])),
      }),
    [input, result, forecast, plan],
  );

  return (
    <div className="space-y-6">
      <CashRunway
        input={input}
        result={result}
        horizon={horizon}
        onHorizonChange={setHorizon}
        hoverDate={hoverDate}
        onHoverDate={setHoverDate}
        aside={<NextMoves moves={moves} today={input.today} />}
      />
      <UpcomingPayments
        input={input}
        result={result}
        today={input.today}
        horizon={horizon}
        debts={debts}
        hoverDate={hoverDate}
        onHoverDate={setHoverDate}
        onEditDebt={onEditDebt}
      />
    </div>
  );
}
