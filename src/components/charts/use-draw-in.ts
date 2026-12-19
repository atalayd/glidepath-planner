import { useReducedMotion } from "motion/react";

/** Recharts props for a short draw-in on mount and a smooth morph when data changes. */
export function useDrawIn(): {
  isAnimationActive: boolean;
  animationDuration: number;
  animationEasing: "ease-out";
} {
  const reduced = useReducedMotion();
  return { isAnimationActive: !reduced, animationDuration: 700, animationEasing: "ease-out" };
}
