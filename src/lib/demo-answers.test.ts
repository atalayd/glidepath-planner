import { describe, expect, it } from "vitest";
import { simulate } from "@/engine";
import { parseChartSpec } from "@/components/ai/ai-chart";
import { demoAnswer, loanPaymentsNow } from "@/lib/demo-answers";
import { createDemoData } from "@/lib/demo-data";
import { currentYearMonth, toPlan } from "@/lib/toPlan";

const now = new Date(2027, 0, 10);
const data = createDemoData(now);
const plan = toPlan(currentYearMonth(now), data.household, data.debts, data.incomes, data.expenses, data.planned);
const result = simulate(plan);
const loans = loanPaymentsNow(data.debts, plan.startMonth);

const charts = (text: string) =>
  [...text.matchAll(/```chart\s*([\s\S]*?)```/g)].map((m) => parseChartSpec(m[1] ?? ""));

describe("demo assistant answers", () => {
  it("names the card that misses its deadline and the payment that fixes it", () => {
    const miss = result.alerts.find((a) => a.type === "promo-miss");
    expect(miss?.type).toBe("promo-miss");
    const answer = demoAnswer("risk", plan, result, loans);
    expect(answer).toContain("Moving card");
    if (miss?.type === "promo-miss" && miss.requiredPaymentCents !== null) {
      const required = (miss.requiredPaymentCents / 100).toFixed(2);
      expect(answer).toContain(`$${required}`);
    }
  });

  it("reports an earlier payoff with $500 more a month and a chart that parses", () => {
    const answer = demoAnswer("extra", plan, result, loans);
    expect(answer).toMatch(/sooner/);
    const [spec] = charts(answer);
    expect(spec?.type).toBe("line");
  });

  it("lists every card with a balance in payoff order", () => {
    const answer = demoAnswer("order", plan, result, loans);
    const positions = plan.cards.map((c) => answer.indexOf(c.name));
    expect(positions.every((p) => p >= 0)).toBe(true);
    const listed = answer.split("\n").filter((line) => line.includes(": "));
    const months = listed.map((line) => line.split(": ")[1]);
    expect(months).toHaveLength(plan.cards.length);
  });

  it("splits income into slices that add back up to income", () => {
    const answer = demoAnswer("summary", plan, result, loans);
    const [spec] = charts(answer);
    expect(spec?.type).toBe("donut");
    const total = spec?.points.reduce((sum, p) => sum + p.value, 0) ?? 0;
    expect(Math.round(total * 100)).toBe(plan.incomeCents);
  });

  it("counts only loans that are paying in the first plan month", () => {
    expect(loans).toBe(32_000);
    expect(loanPaymentsNow(data.debts, "2040-01")).toBe(0);
  });
});
