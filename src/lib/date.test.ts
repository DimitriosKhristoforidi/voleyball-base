import { describe, expect, it } from "vitest";
import { formatDateHeadingRu } from "./date";

describe("formatDateHeadingRu", () => {
  it("formats weekday, day and month in Russian", () => {
    expect(formatDateHeadingRu("2026-12-03")).toBe("Чт, 3 декабря");
    expect(formatDateHeadingRu("2026-03-01")).toBe("Вс, 1 марта");
  });
  it("returns a dash for empty input", () => {
    expect(formatDateHeadingRu(null)).toBe("-");
  });
});

describe("todayInBishkek", () => {
  it("uses the Asia/Bishkek date (UTC+6)", async () => {
    const { todayInBishkek } = await import("./date");
    expect(todayInBishkek(new Date("2026-12-02T19:30:00Z"))).toBe("2026-12-03");
    expect(todayInBishkek(new Date("2026-12-02T17:00:00Z"))).toBe("2026-12-02");
  });
});
