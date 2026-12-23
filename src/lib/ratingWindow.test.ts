import { describe, expect, it } from "vitest";
import { gameHasStarted, ratingWindow } from "./ratingWindow";

describe("ratingWindow", () => {
  const g = (game_date: string, status: "planned" | "completed" | "cancelled" = "completed") => ({ game_date, status });
  it("open from game day to game day + 2", () => {
    expect(ratingWindow(g("2026-12-03"), "2026-12-03")).toBe("open");
    expect(ratingWindow(g("2026-12-01"), "2026-12-03")).toBe("open");
  });
  it("closed after day + 2, not_yet before the game", () => {
    expect(ratingWindow(g("2026-11-30"), "2026-12-03")).toBe("closed");
    expect(ratingWindow(g("2026-12-04"), "2026-12-03")).toBe("not_yet");
  });
  it("crosses month boundaries", () => {
    expect(ratingWindow(g("2026-11-30"), "2026-12-02")).toBe("open");
  });
  it("cancelled games are never open", () => {
    expect(ratingWindow(g("2026-12-03", "cancelled"), "2026-12-03")).toBe("cancelled");
  });
});

describe("gameHasStarted", () => {
  // 13:25 UTC = 19:25 in Bishkek.
  const now = new Date("2026-12-23T13:25:00Z");
  it("waits for the start time on game day", () => {
    expect(gameHasStarted({ game_date: "2026-12-23", start_time: "20:00:00" }, now)).toBe(false);
    expect(gameHasStarted({ game_date: "2026-12-23", start_time: "19:00:00" }, now)).toBe(true);
  });
  it("counts a game without a time as begun on its day, and past days as begun", () => {
    expect(gameHasStarted({ game_date: "2026-12-23", start_time: null }, now)).toBe(true);
    expect(gameHasStarted({ game_date: "2026-12-22", start_time: "23:00:00" }, now)).toBe(true);
    expect(gameHasStarted({ game_date: "2026-12-24", start_time: null }, now)).toBe(false);
  });
});
