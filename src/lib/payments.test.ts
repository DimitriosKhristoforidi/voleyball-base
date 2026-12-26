import { describe, expect, it } from "vitest";
import { dueDebts, partialTimeOptions, playedTimeLabel } from "./payments";

describe("dueDebts", () => {
  it("keeps today and past games, drops future ones", () => {
    const rows = [
      { id: "past", game: { game_date: "2026-12-20" } },
      { id: "today", game: { game_date: "2026-12-23" } },
      { id: "future", game: { game_date: "2027-01-06" } },
    ];
    expect(dueDebts(rows, "2026-12-23").map((r) => r.id)).toEqual(["past", "today"]);
  });
});

describe("partialTimeOptions", () => {
  it("offers half-hour steps below the game, longest first", () => {
    expect(partialTimeOptions(180)).toEqual([150, 120, 90, 60, 30]);
  });
  it("keeps at most five options", () => {
    expect(partialTimeOptions(300)).toEqual([270, 240, 210, 180, 150]);
  });
  it("rounds an odd duration down to a half hour", () => {
    expect(partialTimeOptions(100)).toEqual([90, 60, 30]);
  });
  it("is empty without a duration", () => {
    expect(partialTimeOptions(null)).toEqual([]);
    expect(partialTimeOptions(30)).toEqual([]);
  });
});

describe("playedTimeLabel", () => {
  it("names played and full time when they differ", () => {
    expect(playedTimeLabel(120, 180)).toBe("2 ч из 3");
    expect(playedTimeLabel(90, 180)).toBe("1,5 ч из 3");
    expect(playedTimeLabel(45, 120)).toBe("0,75 ч из 2");
  });
  it("is null for the whole game or unknown time", () => {
    expect(playedTimeLabel(null, 180)).toBeNull();
    expect(playedTimeLabel(180, 180)).toBeNull();
    expect(playedTimeLabel(60, null)).toBeNull();
  });
});
