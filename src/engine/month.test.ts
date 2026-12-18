import { describe, expect, it } from "vitest";
import { ymAdd, ymFromIndex, ymIndex } from "./month";

describe("YearMonth helpers", () => {
  it("round-trips through the index representation", () => {
    expect(ymFromIndex(ymIndex("2026-07"))).toBe("2026-07");
    expect(ymFromIndex(ymIndex("2026-01"))).toBe("2026-01");
    expect(ymFromIndex(ymIndex("2026-12"))).toBe("2026-12");
  });

  it("orders months by index", () => {
    expect(ymIndex("2026-08")).toBe(ymIndex("2026-07") + 1);
    expect(ymIndex("2027-01")).toBe(ymIndex("2026-12") + 1);
  });

  it("adds months across year boundaries", () => {
    expect(ymAdd("2026-11", 3)).toBe("2027-02");
    expect(ymAdd("2026-01", -1)).toBe("2025-12");
    expect(ymAdd("2026-07", 0)).toBe("2026-07");
    expect(ymAdd("2026-07", 24)).toBe("2028-07");
  });
});
