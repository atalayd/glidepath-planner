import { describe, expect, it } from "vitest";
import { daysInMonth, isoAddDays, isoFromOrdinal, isoMonth, isoOnDay, isoToOrdinal, isValidIsoDate } from "./day";

describe("daysInMonth", () => {
  it("returns standard month lengths", () => {
    expect(daysInMonth("2026-01")).toBe(31);
    expect(daysInMonth("2026-04")).toBe(30);
    expect(daysInMonth("2026-12")).toBe(31);
  });

  it("handles February across leap rules", () => {
    expect(daysInMonth("2024-02")).toBe(29);
    expect(daysInMonth("2025-02")).toBe(28);
    expect(daysInMonth("2100-02")).toBe(28);
    expect(daysInMonth("2000-02")).toBe(29);
  });
});

describe("isoMonth / isoOnDay", () => {
  it("extracts the month", () => {
    expect(isoMonth("2026-12-07")).toBe("2026-12");
  });

  it("builds a date and clamps to the month length", () => {
    expect(isoOnDay("2026-03", 5)).toBe("2026-03-05");
    expect(isoOnDay("2026-04", 31)).toBe("2026-04-30");
    expect(isoOnDay("2026-02", 30)).toBe("2026-02-28");
    expect(isoOnDay("2024-02", 31)).toBe("2024-02-29");
  });
});

describe("isoAddDays", () => {
  it("crosses month and year ends", () => {
    expect(isoAddDays("2026-01-31", 1)).toBe("2026-02-01");
    expect(isoAddDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(isoAddDays("2024-02-28", 1)).toBe("2024-02-29");
    expect(isoAddDays("2025-02-28", 1)).toBe("2025-03-01");
  });

  it("accepts negative and zero offsets", () => {
    expect(isoAddDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(isoAddDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(isoAddDays("2026-01-10", 0)).toBe("2026-01-10");
  });

  it("adds a full year", () => {
    expect(isoAddDays("2026-01-10", 365)).toBe("2027-01-10");
    expect(isoAddDays("2024-01-10", 366)).toBe("2025-01-10");
  });

  it("round-trips through add and subtract", () => {
    for (const date of ["2000-02-29", "2024-12-31", "2026-06-15", "2100-03-01"]) {
      for (const n of [1, 30, 59, 400, 1000]) {
        expect(isoAddDays(isoAddDays(date, n), -n)).toBe(date);
      }
    }
  });
});

describe("ordinals", () => {
  it("anchors at the epoch and round-trips", () => {
    expect(isoToOrdinal("1970-01-01")).toBe(0);
    expect(isoToOrdinal("1970-01-02")).toBe(1);
    for (const date of ["1999-12-31", "2000-02-29", "2026-12-05", "2100-02-28"]) {
      expect(isoFromOrdinal(isoToOrdinal(date))).toBe(date);
    }
  });
});

describe("isValidIsoDate", () => {
  it("accepts real dates including leap day", () => {
    expect(isValidIsoDate("2026-03-10")).toBe(true);
    expect(isValidIsoDate("2024-02-29")).toBe(true);
    expect(isValidIsoDate("2000-02-29")).toBe(true);
    expect(isValidIsoDate("2026-12-31")).toBe(true);
  });

  it("rejects dates that do not exist", () => {
    expect(isValidIsoDate("2026-02-29")).toBe(false);
    expect(isValidIsoDate("2100-02-29")).toBe(false);
    expect(isValidIsoDate("2026-02-30")).toBe(false);
    expect(isValidIsoDate("2026-04-31")).toBe(false);
    expect(isValidIsoDate("2026-13-01")).toBe(false);
    expect(isValidIsoDate("2026-00-10")).toBe(false);
    expect(isValidIsoDate("2026-03-00")).toBe(false);
  });

  it("rejects malformed strings", () => {
    expect(isValidIsoDate("")).toBe(false);
    expect(isValidIsoDate("12026-03-10")).toBe(false);
    expect(isValidIsoDate("026-03-10")).toBe(false);
    expect(isValidIsoDate("2026-3-10")).toBe(false);
    expect(isValidIsoDate("2026-03-10 ")).toBe(false);
  });
});
