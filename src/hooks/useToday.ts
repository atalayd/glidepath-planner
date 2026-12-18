"use client";

import { useEffect, useState } from "react";
import type { IsoDate } from "@/engine/schedule";
import { currentIsoDate } from "@/lib/toSchedule";

function msUntilNextMidnight(now: Date): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return next.getTime() - now.getTime();
}

/** Today's local date; rolls over at midnight and when a backgrounded tab becomes visible. */
export function useToday(): IsoDate {
  const [today, setToday] = useState<IsoDate>(() => currentIsoDate());

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const refresh = (): void => setToday(currentIsoDate());
    const arm = (): void => {
      // +1s so a timer that fires a hair early still lands on the new day.
      timer = setTimeout(() => {
        refresh();
        arm();
      }, msUntilNextMidnight(new Date()) + 1000);
    };
    const onVisible = (): void => {
      if (document.visibilityState !== "visible") return;
      refresh();
      clearTimeout(timer);
      arm();
    };
    arm();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return today;
}
