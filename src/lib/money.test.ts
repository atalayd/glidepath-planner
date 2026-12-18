import { describe, expect, it } from "vitest";
import { formatSignedCents } from "@/lib/money";

describe("formatSignedCents", () => {
  it("prefixes positive amounts with a plus", () => {
    expect(formatSignedCents(1_234_56)).toBe("+$1,234.56");
  });

  it("prefixes negative amounts with the true minus sign", () => {
    expect(formatSignedCents(-5_00)).toBe("−$5.00");
  });

  it("shows zero without a sign", () => {
    expect(formatSignedCents(0)).toBe("$0.00");
  });
});
