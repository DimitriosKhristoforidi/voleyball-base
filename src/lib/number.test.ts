import { describe, expect, it } from "vitest";
import { formatDecimal } from "./number";

describe("formatDecimal", () => {
  it("uses a comma and one digit by default", () => {
    expect(formatDecimal(7)).toBe("7,0");
    expect(formatDecimal(7.46)).toBe("7,5");
  });
  it("respects digits", () => {
    expect(formatDecimal(42.857, 2)).toBe("42,86");
  });
});
