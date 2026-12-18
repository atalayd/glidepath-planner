import { describe, expect, it } from "vitest";
import type { ScheduleDay, ScheduleEvent } from "@/engine";
import { eventsByDate, oldestAsOf, runwayScale } from "@/lib/runway";

const day = (date: string, balanceCents: number): ScheduleDay => ({
  date,
  inCents: 0,
  outCents: 0,
  balanceCents,
});

const event = (date: string, past: boolean): ScheduleEvent => ({
  key: `x:${date}`,
  date,
  itemId: "x",
  label: "Bill",
  kind: "expense",
  accountId: "a",
  cents: -10_00,
  past,
  estimated: false,
  balanceAfterCents: 0,
});

describe("eventsByDate", () => {
  it("groups future events by day and drops past ones", () => {
    const map = eventsByDate([event("2026-03-10", true), event("2026-03-11", false), event("2026-03-11", false)]);
    expect([...map.keys()]).toEqual(["2026-03-11"]);
    expect(map.get("2026-03-11")).toHaveLength(2);
  });
});

describe("oldestAsOf", () => {
  it("returns the earliest asOf", () => {
    const base = { name: "A", balanceCents: 0 };
    expect(
      oldestAsOf([
        { ...base, id: "a", asOf: "2026-03-05" },
        { ...base, id: "b", asOf: "2026-03-01" },
      ]),
    ).toBe("2026-03-01");
  });

  it("is null without accounts", () => {
    expect(oldestAsOf([])).toBeNull();
  });
});

describe("runwayScale", () => {
  it("rounds a mixed range onto 2,500 steps with zero as a tick", () => {
    const { domain, ticks } = runwayScale([day("2026-03-10", 8_067_00), day("2026-03-11", -2_271_00)]);
    expect(ticks).toEqual([-2_500, 0, 2_500, 5_000, 7_500, 10_000]);
    expect(domain).toEqual([-2_500, 10_000]);
  });

  it("starts at zero for an all-positive range", () => {
    const { domain, ticks } = runwayScale([day("2026-03-10", 1_200_00), day("2026-03-11", 6_300_00)]);
    expect(domain[0]).toBe(0);
    expect(ticks[0]).toBe(0);
    expect(domain[1]).toBeGreaterThan(6_300);
    expect(ticks.length).toBeGreaterThanOrEqual(4);
    expect(ticks.length).toBeLessThanOrEqual(7);
  });

  it("adds a step of headroom when the high sits just under the top tick", () => {
    const { domain } = runwayScale([day("2026-03-10", 0), day("2026-03-11", 5_000_00)]);
    expect(domain[1]).toBeGreaterThan(5_000);
  });

  const expectNiceAxis = (days: ScheduleDay[]): { domain: [number, number]; ticks: number[] } => {
    const axis = runwayScale(days);
    expect(axis.ticks.length).toBeGreaterThanOrEqual(4);
    expect(axis.ticks.length).toBeLessThanOrEqual(7);
    expect(axis.ticks).toContain(0);
    expect(axis.ticks.every((t) => Number.isInteger(t * 2))).toBe(true);
    expect(axis.domain).toEqual([axis.ticks[0], axis.ticks[axis.ticks.length - 1]]);
    return axis;
  };

  it("gives an all-zero series a normal axis, not 0 to 0.1", () => {
    const { domain } = expectNiceAxis([day("2026-03-10", 0), day("2026-03-11", 0)]);
    expect(domain[0]).toBe(0);
    expect(domain[1]).toBeGreaterThanOrEqual(100);
  });

  it("gives a single day a normal axis", () => {
    const { domain } = expectNiceAxis([day("2026-03-10", 40_00)]);
    expect(domain[1]).toBeGreaterThanOrEqual(100);
  });

  it("keeps zero in range when every balance is negative", () => {
    const { domain } = expectNiceAxis([day("2026-03-10", -1_200_00), day("2026-03-11", -300_00)]);
    expect(domain[0]).toBeLessThanOrEqual(-1_200);
    expect(domain[1]).toBeGreaterThan(0);
  });

  it("keeps zero in range for a tiny negative series", () => {
    const { domain } = expectNiceAxis([day("2026-03-10", -5_00)]);
    expect(domain[0]).toBeLessThanOrEqual(-5);
    expect(domain[1]).toBeGreaterThanOrEqual(95);
  });

  it("scales from a few dollars up to hundreds of thousands", () => {
    const { domain } = expectNiceAxis([day("2026-03-10", 3_00), day("2026-03-11", 312_000_00)]);
    expect(domain[1]).toBeGreaterThan(312_000);
  });

  it("handles an empty series", () => {
    expect(runwayScale([])).toEqual({ domain: [0, 100], ticks: [0, 25, 50, 75, 100] });
  });
});
