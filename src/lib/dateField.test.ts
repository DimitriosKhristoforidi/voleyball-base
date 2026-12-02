import { describe, expect, it } from "vitest";
import { monthGrid, monthTitle, shiftMonth, stripDays } from "./dateField";

describe("monthGrid", () => {
  it("December 2026 starts on Monday Nov 30 and has 42 cells", () => {
    const g = monthGrid(2026, 11);
    expect(g).toHaveLength(42);
    expect(g[0].iso).toBe("2026-11-30");
    expect(g[0].inMonth).toBe(false);
    expect(g.find((c) => c.iso === "2026-12-31")?.inMonth).toBe(true);
  });
  it("leap February 2028 has 29 days", () => {
    expect(monthGrid(2028, 1).filter((c) => c.inMonth)).toHaveLength(29);
  });
});

describe("shiftMonth", () => {
  it("wraps forward into the next year", () =>
    expect(shiftMonth(2026, 11, 1)).toEqual({ year: 2027, month0: 0 }));
  it("wraps back into the previous year", () =>
    expect(shiftMonth(2027, 0, -1)).toEqual({ year: 2026, month0: 11 }));
});

describe("monthTitle", () => {
  it("is nominative month + year", () => expect(monthTitle(2026, 10)).toBe("Ноябрь 2026"));
});

describe("stripDays", () => {
  it("labels today, tomorrow, then weekday + day", () => {
    const s = stripDays("2026-12-02");
    expect(s).toHaveLength(14);
    expect(s[0]).toEqual({ iso: "2026-12-02", label: "Сегодня" });
    expect(s[1]).toEqual({ iso: "2026-12-03", label: "Завтра" });
    expect(s[2]).toEqual({ iso: "2026-12-04", label: "Пт 4" });
  });
  it("crosses month boundaries", () => {
    const s = stripDays("2026-12-30");
    expect(s[2].iso).toBe("2027-01-01");
  });
});
