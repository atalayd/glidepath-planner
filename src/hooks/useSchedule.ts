"use client";

import { useMemo } from "react";
import { buildSchedule, type ScheduleInput, type ScheduleResult } from "@/engine/schedule";
import { useAppData } from "@/components/layout/app-shell";
import { useToday } from "@/hooks/useToday";
import { toSchedule } from "@/lib/toSchedule";

/** The upcoming-payments calendar over the live data; recomputed on any data change or new day. */
export function useSchedule(horizonDays: number): { input: ScheduleInput; result: ScheduleResult } {
  const { debts, incomes, expenses, accounts } = useAppData();
  const today = useToday();
  return useMemo(() => {
    const input = toSchedule(today, horizonDays, debts, incomes, expenses, accounts);
    return { input, result: buildSchedule(input) };
  }, [today, debts, incomes, expenses, accounts, horizonDays]);
}
