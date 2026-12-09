import { describe, expect, it } from "vitest";
import {
  bishkekToday,
  ratingWindow as edgeWindow,
  ratingWindowError,
} from "./rating-window";
import { ratingWindow } from "../../../../src/lib/ratingWindow";

describe("bot rating window", () => {
  it("matches the web app rule on every boundary", () => {
    const today = "2026-12-09";
    for (const [date, status] of [
      ["2026-12-10", "planned"],
      ["2026-12-09", "planned"],
      ["2026-12-07", "completed"],
      ["2026-12-06", "completed"],
      ["2026-12-08", "cancelled"],
    ] as const) {
      expect(edgeWindow(date, status, today)).toBe(ratingWindow({ game_date: date, status }, today));
    }
  });

  it("uses the Bishkek date (UTC+6)", () => {
    expect(bishkekToday(new Date("2026-12-09T17:59:00Z"))).toBe("2026-12-09");
    expect(bishkekToday(new Date("2026-12-09T18:00:00Z"))).toBe("2026-12-10");
  });

  it("explains why an invite is blocked", () => {
    expect(ratingWindowError("open")).toBeNull();
    expect(ratingWindowError("closed")).toMatch(/закрыта/);
  });
});
