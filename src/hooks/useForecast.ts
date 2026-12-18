"use client";

import { useMemo } from "react";
import { simulate, type ForecastResult, type PlanInput } from "@/engine";
import { useAppData } from "@/components/layout/app-shell";
import { currentYearMonth, toPlan } from "@/lib/toPlan";

/** The live plan and its simulation; recomputed on any data change (µs-fast). */
export function useForecast(overrides?: Partial<PlanInput>): {
  plan: PlanInput;
  result: ForecastResult;
} {
  const { household, debts, incomes, expenses, planned } = useAppData();
  return useMemo(() => {
    const base = toPlan(currentYearMonth(), household, debts, incomes, expenses, planned);
    const plan = { ...base, ...overrides };
    return { plan, result: simulate(plan) };
  }, [household, debts, incomes, expenses, planned, overrides]);
}
