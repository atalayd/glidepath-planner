"use client";

import { useMemo, useState } from "react";
import { simulate } from "@/engine";
import { useChartChoice } from "@/components/charts/chart-switcher";
import { ForecastGrid } from "@/components/forecast/forecast-grid";
import { ForecastTabs } from "@/components/forecast/forecast-tabs";
import { JourneyView } from "@/components/forecast/journey-view";
import { ScenarioPanel, type Scenario } from "@/components/forecast/scenario-panel";
import { useAppData } from "@/components/layout/app-shell";
import { useForecast } from "@/hooks/useForecast";
import { updateHousehold } from "@/lib/db";

export default function ForecastPage() {
  const { household } = useAppData();
  const { plan: basePlan, result: baseline } = useForecast();
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useChartChoice("forecast-tab", "journey");
  const [scenario, setScenario] = useState<Scenario>({
    extraMonthlyCents: household.extraMonthlyCents,
    strategy: household.strategy,
    manualPriority: household.manualPriority,
  });

  const { plan, result } = useMemo(() => {
    const next = {
      ...basePlan,
      extraMonthlyCents: scenario.extraMonthlyCents,
      strategy: scenario.strategy,
      ...(scenario.strategy === "manual" ? { manualPriority: scenario.manualPriority } : {}),
    };
    return { plan: next, result: simulate(next) };
  }, [basePlan, scenario]);

  const dirty =
    scenario.extraMonthlyCents !== household.extraMonthlyCents ||
    scenario.strategy !== household.strategy ||
    (scenario.strategy === "manual" &&
      scenario.manualPriority.join() !== household.manualPriority.join());

  const save = async () => {
    setSaving(true);
    try {
      await updateHousehold(household.id, {
        extraMonthlyCents: scenario.extraMonthlyCents,
        strategy: scenario.strategy,
        manualPriority: scenario.manualPriority,
      });
    } finally {
      setSaving(false);
    }
  };

  const scenarioPanel = (
    <ScenarioPanel
      plan={plan}
      scenario={scenario}
      onChange={setScenario}
      baseline={baseline}
      current={result}
      dirty={dirty}
      saving={saving}
      onSave={() => void save()}
      onReset={() =>
        setScenario({
          extraMonthlyCents: household.extraMonthlyCents,
          strategy: household.strategy,
          manualPriority: household.manualPriority,
        })
      }
    />
  );

  // With no card balance there is nothing to try; a scenario panel would show a payoff date for nothing.
  const hasCardDebt = basePlan.cards.some((c) => c.balanceCents > 0);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Forecast</h1>
          <p className="text-sm text-muted-foreground">
            Try a different monthly payment or payoff order to see how the dates change.
          </p>
        </div>
        {hasCardDebt && <ForecastTabs value={tab} onChange={setTab} />}
      </header>
      {!hasCardDebt ? (
        <JourneyView plan={plan} result={result} />
      ) : tab === "table" ? (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
          <ForecastGrid plan={plan} result={result} />
          <div className="order-first xl:order-none">{scenarioPanel}</div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
          <JourneyView plan={plan} result={result} />
          <div className="order-first min-w-0 xl:sticky xl:top-4 xl:order-none xl:self-start">{scenarioPanel}</div>
        </div>
      )}
    </div>
  );
}
