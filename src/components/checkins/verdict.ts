import type { Verdict } from "@/lib/checkin";

export const VERDICTS = ["need", "oneoff", "cut"] as const satisfies readonly Verdict[];

export const VERDICT_LABEL: Record<Verdict, string> = {
  need: "Needed",
  oneoff: "One-off",
  cut: "Could cut",
};

/** Fixed slots so a verdict keeps its color in every check-in view. */
export const VERDICT_COLOR: Record<Verdict, string> = {
  need: "var(--chart-1)",
  oneoff: "var(--chart-3)",
  cut: "var(--chart-5)",
};
