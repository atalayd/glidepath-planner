"use client";

import { animate, useMotionValue, useMotionValueEvent, useReducedMotion } from "motion/react";
import { useEffect, useState, type ReactElement } from "react";
import { ymFromIndex, ymIndex, type YearMonth } from "@/engine";
import { monthLabel } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Tweens between values (integer cents) when `value` changes. The first render
 * shows the final value immediately, so nothing counts up from zero on load.
 */
export function AnimatedNumber({
  value,
  format,
  className,
}: {
  value: number;
  format: (v: number) => string;
  className?: string;
}): ReactElement {
  const reduced = useReducedMotion();
  const motionValue = useMotionValue(value);
  const [shown, setShown] = useState(value);

  useMotionValueEvent(motionValue, "change", (latest) => setShown(Math.round(latest)));

  useEffect(() => {
    if (reduced) {
      motionValue.jump(value);
      return;
    }
    const controls = animate(motionValue, value, { duration: 0.6, ease: [0.16, 1, 0.3, 1] });
    return () => controls.stop();
  }, [value, reduced, motionValue]);

  return <span className={cn("tnum", className)}>{format(shown)}</span>;
}

/** A month label that steps through the months in between when the date moves. */
export function AnimatedMonth({ month }: { month: YearMonth }): ReactElement {
  return <AnimatedNumber value={ymIndex(month)} format={(v) => monthLabel(ymFromIndex(v))} />;
}
